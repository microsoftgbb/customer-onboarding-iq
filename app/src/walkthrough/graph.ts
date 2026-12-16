export interface GraphPoint {
  id: string
  x: number
  y: number
}

export interface GraphEdge {
  from: string
  to: string
  group?: 'personal' | 'joint' | 'own'
}

export interface GraphData {
  nodes: readonly GraphPoint[]
  edges: readonly GraphEdge[]
}

export interface GraphOptions {
  paused: boolean
  selected?: string
}

export interface GraphRenderer {
  update: (options: GraphOptions) => void
  replay: () => void
  dispose: () => void
}

export function curvePoint(from: GraphPoint, to: GraphPoint, t: number): [number, number] {
  const bend = (to.x - from.x) * .6
  const u = 1 - t
  return [
    u ** 3 * from.x + 3 * u ** 2 * t * (from.x + bend) + 3 * u * t ** 2 * (to.x - bend) + t ** 3 * to.x,
    u ** 3 * from.y + 3 * u ** 2 * t * from.y + 3 * u * t ** 2 * to.y + t ** 3 * to.y,
  ]
}

export function curvePath(from: GraphPoint, to: GraphPoint): string {
  const bend = (to.x - from.x) * .6
  return `M${from.x * 1000} ${from.y * 1000} C${(from.x + bend) * 1000} ${from.y * 1000},${(to.x - bend) * 1000} ${to.y * 1000},${to.x * 1000} ${to.y * 1000}`
}

export function highlighted(edge: GraphEdge, selected?: string): boolean {
  if (!selected || selected === 'elena' || selected === 'buyer') return edge.group !== 'own'
  if (!edge.group) return edge.from === selected || edge.to === selected
  if (selected === 'own') return edge.group === 'own'
  const group = ['personal', 'payment25'].includes(selected) ? 'personal' : 'joint'
  return edge.group === group
}

export function validateGraph(data: GraphData): void {
  const ids = new Set<string>()
  for (const node of data.nodes) {
    if (ids.has(node.id)) throw new Error(`Duplicate graph node: ${node.id}`)
    if (![node.x, node.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
      throw new Error(`Graph node is outside the view: ${node.id}`)
    }
    ids.add(node.id)
  }
  for (const edge of data.edges) {
    if (!ids.has(edge.from) || !ids.has(edge.to)) throw new Error(`Unknown graph endpoint: ${edge.from} → ${edge.to}`)
  }
}

export function particleVertices(data: GraphData, selected?: string): Float32Array {
  validateGraph(data)
  const nodes = new Map(data.nodes.map(node => [node.id, node]))
  const values: number[] = []
  data.edges.forEach((edge, index) => {
    if (edge.group === 'own' || !highlighted(edge, selected)) return
    const from = nodes.get(edge.from)
    const to = nodes.get(edge.to)
    if (!from || !to) throw new Error('Graph endpoints must be validated before rendering.')
    for (let trail = 2; trail >= 0; trail--) {
      for (let particle = 0; particle < 4; particle++) {
        values.push(from.x, from.y, to.x, to.y, particle / 4 + index * .11, trail)
      }
    }
  })
  return new Float32Array(values)
}

type Color = [number, number, number]

function themeColor(canvas: HTMLCanvasElement): Color {
  const value = getComputedStyle(canvas).getPropertyValue('--cp-accent').trim()
  if (!/^#[\da-f]{6}$/i.test(value)) throw new Error('Invalid graph theme color: --cp-accent')
  return [parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255]
}

// SVG owns the stationary routes. The GPU moves one immutable batch of particles;
// ordinary animation frames never allocate or upload a vertex buffer.
export function createGraphRenderer(
  canvas: HTMLCanvasElement,
  data: GraphData,
  initial: GraphOptions,
  onState: (state: 'webgl' | 'fallback') => void,
): GraphRenderer {
  validateGraph(data)
  const context = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
  if (!context) throw new Error('WebGL is unavailable; the accessible relationship view remains available.')
  const gl = context
  let options = initial
  let frame = 0
  let sizeFrame = 0
  let disposed = false
  let visible = false
  let ready = false
  let contextLost = false
  let elapsed = 0
  let previousTime: number | null = null
  let cssWidth = 0
  let cssHeight = 0
  let dpr = 1
  let accent: Color = [0, 0, 0]
  let program: WebGLProgram | null = null
  let buffer: WebGLBuffer | null = null
  let shaders: WebGLShader[] = []
  let color: WebGLUniformLocation | null = null
  let time: WebGLUniformLocation | null = null
  let scale: WebGLUniformLocation | null = null
  let vertices = 0

  function release() {
    if (buffer) gl.deleteBuffer(buffer)
    if (program) gl.deleteProgram(program)
    shaders.forEach(shader => gl.deleteShader(shader))
    buffer = null
    program = null
    shaders = []
  }

  function upload() {
    const values = particleVertices(data, options.selected)
    vertices = values.length / 6
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW)
  }

  function initialize() {
    const sources: [number, string][] = [
      [gl.VERTEX_SHADER, `
        attribute vec2 a_from;
        attribute vec2 a_to;
        attribute float a_phase;
        attribute float a_trail;
        uniform float u_time;
        uniform float u_scale;
        varying float v_alpha;
        void main() {
          float t = fract(u_time * 0.21 + a_phase - a_trail * 0.017);
          float u = 1.0 - t;
          vec2 bend = vec2((a_to.x - a_from.x) * 0.6, 0.0);
          vec2 p = u*u*u*a_from + 3.0*u*u*t*(a_from+bend)
            + 3.0*u*t*t*(a_to-bend) + t*t*t*a_to;
          gl_Position = vec4(p.x*2.0-1.0, 1.0-p.y*2.0, 0.0, 1.0);
          gl_PointSize = (6.0-a_trail*1.5)*u_scale;
          v_alpha = 0.9-a_trail*0.25;
        }`],
      [gl.FRAGMENT_SHADER, `
        precision mediump float;
        uniform vec3 u_color;
        varying float v_alpha;
        void main() {
          float a = 1.0-smoothstep(0.28,0.5,length(gl_PointCoord-vec2(0.5)));
          gl_FragColor = vec4(u_color, v_alpha*a);
        }`],
    ]
    for (const [type, source] of sources) {
      const shader = gl.createShader(type)
      if (!shader) throw new Error('The graphics processor could not allocate a shader.')
      shaders.push(shader)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
    }
    const linked = gl.createProgram()
    if (!linked) throw new Error('The graphics processor could not allocate a program.')
    program = linked
    shaders.forEach(shader => gl.attachShader(linked, shader))
    for (const [index, name] of ['a_from', 'a_to', 'a_phase', 'a_trail'].entries()) gl.bindAttribLocation(linked, index, name)
    gl.linkProgram(linked)
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
      const details = [gl.getProgramInfoLog(linked), ...shaders.map(shader => gl.getShaderInfoLog(shader))].filter(Boolean).join('\n')
      throw new Error(details || 'Graph program linking failed.')
    }
    buffer = gl.createBuffer()
    if (!buffer) throw new Error('The graphics processor could not allocate a buffer.')
    gl.useProgram(linked)
    upload()
    for (const [index, length, offset] of [[0, 2, 0], [1, 2, 8], [2, 1, 16], [3, 1, 20]]) {
      gl.enableVertexAttribArray(index)
      gl.vertexAttribPointer(index, length, gl.FLOAT, false, 24, offset)
    }
    color = gl.getUniformLocation(linked, 'u_color')
    time = gl.getUniformLocation(linked, 'u_time')
    scale = gl.getUniformLocation(linked, 'u_scale')
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  function requestFrame() {
    if (!frame && !disposed && ready && visible && !document.hidden && !contextLost) frame = requestAnimationFrame(draw)
  }

  function stopFrames() {
    cancelAnimationFrame(frame)
    frame = 0
    previousTime = null
  }

  function draw(now: number) {
    frame = 0
    if (disposed || !ready || !visible || document.hidden || contextLost || !program) return
    if (!options.paused && previousTime !== null) elapsed += Math.max(0, Math.min(now - previousTime, 100)) / 1000
    previousTime = options.paused ? null : now
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(program)
    gl.uniform3f(color, ...accent)
    gl.uniform1f(time, elapsed)
    gl.uniform1f(scale, dpr)
    if (vertices) gl.drawArrays(gl.POINTS, 0, vertices)
    if (!options.paused && vertices) requestFrame()
  }

  function fail(error: unknown) {
    ready = false
    stopFrames()
    console.warn('Animated graph unavailable. The SVG relationships remain available.', error)
    onState('fallback')
  }

  function resize(width: number, height: number) {
    if (disposed || contextLost || width <= 0 || height <= 0) return
    try {
      // Read before writing; assigning an unchanged canvas size still resets its backing store.
      const nextDpr = Math.min(devicePixelRatio || 1, 1.5)
      const pixelWidth = Math.max(1, Math.round(width * nextDpr))
      const pixelHeight = Math.max(1, Math.round(height * nextDpr))
      const nextAccent = themeColor(canvas)
      cssWidth = width
      cssHeight = height
      dpr = nextDpr
      accent = nextAccent
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight
      gl.viewport(0, 0, pixelWidth, pixelHeight)
      ready = true
      onState('webgl')
      requestFrame()
    } catch (error) { fail(error) }
  }

  function themeChanged() {
    if (disposed || contextLost) return
    try {
      accent = themeColor(canvas)
      requestFrame()
    } catch (error) { fail(error) }
  }

  function windowResized() {
    if (sizeFrame) return
    sizeFrame = requestAnimationFrame(() => { sizeFrame = 0; resize(cssWidth, cssHeight) })
  }

  function visibilityChanged() {
    if (document.hidden) stopFrames()
    else requestFrame()
  }

  function lost(event: Event) {
    event.preventDefault()
    contextLost = true
    ready = false
    stopFrames()
    onState('fallback')
  }

  function restored() {
    try {
      contextLost = false
      program = null
      buffer = null
      shaders = []
      initialize()
      resize(cssWidth, cssHeight)
    } catch (error) { release(); fail(error) }
  }

  try { initialize() } catch (error) { release(); throw error }
  const observer = new ResizeObserver(([entry]) => resize(entry.contentRect.width, entry.contentRect.height))
  observer.observe(canvas)
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    canvas.parentElement?.classList.toggle('graph-offscreen', !visible)
    if (visible) requestFrame()
    else stopFrames()
  })
  intersection.observe(canvas)
  const theme = new MutationObserver(themeChanged)
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  window.addEventListener('resize', windowResized, { passive: true })
  document.addEventListener('visibilitychange', visibilityChanged)
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)
  return {
    update(next) {
      const selectionChanged = options.selected !== next.selected
      if (options.paused !== next.paused) previousTime = null
      options = next
      if (selectionChanged && !contextLost) upload()
      requestFrame()
    },
    replay() { elapsed = 0; previousTime = null; requestFrame() },
    dispose() {
      disposed = true
      stopFrames()
      cancelAnimationFrame(sizeFrame)
      observer.disconnect()
      intersection.disconnect()
      theme.disconnect()
      window.removeEventListener('resize', windowResized)
      document.removeEventListener('visibilitychange', visibilityChanged)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      release()
      // Strict Mode reuses a connected canvas; a genuinely removed canvas can release its context.
      if (!canvas.isConnected && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
