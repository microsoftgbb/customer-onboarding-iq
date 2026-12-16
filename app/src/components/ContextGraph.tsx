import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { attachGraphCamera } from '../walkthrough/camera.ts'
import { createGraphRenderer, curvePath, highlighted, type GraphData, type GraphRenderer } from '../walkthrough/graph.ts'

interface Props {
  data: GraphData
  label: string
  paused: boolean
  selected?: string
  replay?: number
  className?: string
  children: ReactNode
}

export default function ContextGraph({ data, label, paused, selected, replay = 0, className = '', children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const renderer = useRef<GraphRenderer | null>(null)
  const [state, setState] = useState<'starting' | 'webgl' | 'fallback'>('starting')
  const options = useEffectEvent(() => ({ paused, selected }))

  useEffect(() => {
    const surface = canvas.current
    if (!surface) return
    let active = true
    const report = (next: 'webgl' | 'fallback') => queueMicrotask(() => { if (active) setState(next) })
    try {
      renderer.current = createGraphRenderer(surface, data, options(), report)
    } catch (error) {
      console.warn('Animated graph unavailable. The same relationships remain accessible in SVG.', error)
      report('fallback')
    }
    return () => {
      active = false
      renderer.current?.dispose()
      renderer.current = null
    }
  }, [data])

  useEffect(() => {
    renderer.current?.update({ paused, selected })
  }, [paused, selected])

  useEffect(() => { if (replay) renderer.current?.replay() }, [replay])

  useEffect(() => {
    if (!paused && frame.current && host.current) return attachGraphCamera(frame.current, host.current)
  }, [paused])

  return (
    <div className="graph-frame" ref={frame}>
      <div className={`context-graph ${className}`} data-renderer={state} ref={host} role="group" aria-label={label}>
        <canvas ref={canvas} aria-hidden="true" />
        <svg className="graph-routes" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          <g className="graph-grid">
            {Array.from({ length: 17 }, (_, index) => {
              const column = index - 8
              return <line key={`column-${index}`} x1={(.5 + column * .023) * 1000} y1={60} x2={(.5 + column * .14) * 1000} y2={1000} />
            })}
            {Array.from({ length: 14 }, (_, index) => {
              const y = (.06 + .94 * (index / 13) ** 1.5) * 1000
              return <line key={`row-${index}`} x1={0} y1={y} x2={1000} y2={y} />
            })}
          </g>
          {data.edges.map(edge => {
            const from = data.nodes.find(node => node.id === edge.from)
            const to = data.nodes.find(node => node.id === edge.to)
            return from && to ? (
              <path key={`${edge.from}-${edge.to}`} d={curvePath(from, to)}
                className={`${highlighted(edge, selected) ? 'highlighted' : ''} ${edge.group === 'own' ? 'excluded' : ''}`} />
            ) : null
          })}
        </svg>
        {children}
        <span className="graph-status" role="status">
          {state === 'fallback' ? 'Static relationship view · WebGL unavailable' : state === 'starting' ? 'Relationship view' : paused ? 'WebGL · motion paused' : 'WebGL · animated relationships'}
        </span>
      </div>
    </div>
  )
}
