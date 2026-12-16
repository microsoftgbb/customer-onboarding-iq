export interface CameraPosition { yaw: number; pitch: number }
export interface CameraBounds { left: number; top: number; width: number; height: number }

export function cameraTarget(x: number, y: number, bounds: CameraBounds): CameraPosition {
  if (![x, y, bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0) {
    throw new RangeError('Camera coordinates require a finite, non-empty frame.')
  }
  const clamp = (value: number) => Math.max(-1, Math.min(1, value))
  return {
    yaw: clamp((x - bounds.left) / bounds.width * 2 - 1) * 3.5,
    pitch: -clamp((y - bounds.top) / bounds.height * 2 - 1) * 3,
  }
}

export function easeCamera(current: CameraPosition, target: CameraPosition, deltaMs: number): CameraPosition {
  const weight = 1 - Math.exp(-Math.max(0, Math.min(deltaMs, 100)) / 65)
  return {
    yaw: current.yaw + (target.yaw - current.yaw) * weight,
    pitch: current.pitch + (target.pitch - current.pitch) * weight,
  }
}

export function attachGraphCamera(frame: HTMLElement, graph: HTMLElement): () => void {
  let bounds: CameraBounds | null = null
  let inside = false
  let animation = 0
  let previous: number | null = null
  let current: CameraPosition = { yaw: 0, pitch: 0 }
  let target: CameraPosition = { yaw: 0, pitch: 0 }

  function measure() {
    const rect = frame.getBoundingClientRect()
    const width = graph.clientWidth
    const height = graph.clientHeight
    bounds = width > 0 && height > 0
      ? { left: rect.left + graph.offsetLeft, top: rect.top + graph.offsetTop, width, height }
      : null
  }

  function tick(now: number) {
    animation = 0
    current = easeCamera(current, target, previous === null ? 16.7 : now - previous)
    previous = now
    const settled = Math.abs(current.yaw - target.yaw) + Math.abs(current.pitch - target.pitch) < .002
    if (settled) current = { ...target }
    graph.style.setProperty('--graph-yaw', `${current.yaw.toFixed(3)}deg`)
    graph.style.setProperty('--graph-pitch', `${current.pitch.toFixed(3)}deg`)
    if (!settled) animation = requestAnimationFrame(tick)
    else previous = null
  }

  function schedule() {
    if (!animation) animation = requestAnimationFrame(tick)
  }

  function enter(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return
    inside = true
    measure()
  }

  function move(event: PointerEvent) {
    if (!inside || !bounds || event.pointerType !== 'mouse') return
    target = cameraTarget(event.clientX, event.clientY, bounds)
    schedule()
  }

  function leave() {
    inside = false
    bounds = null
    target = { yaw: 0, pitch: 0 }
    schedule()
  }

  function layoutChanged() { if (inside) measure() }
  function visibilityChanged() {
    if (!document.hidden) return
    cancelAnimationFrame(animation)
    animation = 0
    previous = null
    current = target = { yaw: 0, pitch: 0 }
    graph.style.removeProperty('--graph-yaw')
    graph.style.removeProperty('--graph-pitch')
  }

  frame.addEventListener('pointerenter', enter, { passive: true })
  frame.addEventListener('pointermove', move, { passive: true })
  frame.addEventListener('pointerleave', leave, { passive: true })
  document.addEventListener('scroll', layoutChanged, { capture: true, passive: true })
  document.addEventListener('visibilitychange', visibilityChanged)
  const observer = new ResizeObserver(layoutChanged)
  observer.observe(frame)
  return () => {
    cancelAnimationFrame(animation)
    observer.disconnect()
    frame.removeEventListener('pointerenter', enter)
    frame.removeEventListener('pointermove', move)
    frame.removeEventListener('pointerleave', leave)
    document.removeEventListener('scroll', layoutChanged, true)
    document.removeEventListener('visibilitychange', visibilityChanged)
    graph.style.removeProperty('--graph-yaw')
    graph.style.removeProperty('--graph-pitch')
  }
}
