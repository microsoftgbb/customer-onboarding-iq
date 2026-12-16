import { useEffect, useEffectEvent, useState } from 'react'
import { IQ_NAMES, usedContext } from '../walkthrough/connections.ts'
import type { Shown } from '../walkthrough/display.ts'
import Icon from './Icon.tsx'

interface Props {
  shown: Shown
  paused: boolean
  onCue: () => void
}

export default function ContextReveal({ shown, paused, onCue }: Props) {
  const names = usedContext(shown.reply).iqs.map(key => IQ_NAMES[key]).join(' + ')
  const [visible, setVisible] = useState(true)
  const cue = useEffectEvent(onCue)

  useEffect(() => {
    if (!visible || !names) return
    const timer = setTimeout(() => setVisible(false), 1900)
    if (!paused) cue()
    return () => clearTimeout(timer)
  }, [visible, names, paused])

  if (!visible || paused || !names) return null
  return (
    <div className="context-reveal" aria-hidden="true" onAnimationEnd={(event) => {
      if (event.target === event.currentTarget && event.animationName === 'context-reveal') setVisible(false)
    }}>
      <span className="reveal-symbol"><Icon name="spark" /></span>
      <div><strong>{names}</strong><small>{shown.scripted ? 'Context cited by the scripted answer' : 'Context cited by the live answer'}</small></div>
      <span className="reveal-plus">+</span>
    </div>
  )
}
