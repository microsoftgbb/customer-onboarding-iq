import { useEffect, useState } from 'react'
import { CHAPTERS, stageAt } from '../walkthrough/stages.ts'
import Icon from './Icon.tsx'

export default function SceneMotion({ stage, paused }: { stage: number; paused: boolean }) {
  const current = stageAt(stage)
  const chapter = CHAPTERS[current.chapter]
  const eligible = current.chapter > 0 && current.chapter < 6 && stage === chapter.start
  const [dismissed, setDismissed] = useState(false)
  useEffect(() => {
    if (!eligible || dismissed) return
    const timer = window.setTimeout(() => setDismissed(true), 800)
    return () => window.clearTimeout(timer)
  }, [eligible, dismissed])

  if (!eligible || paused || dismissed) return null
  return (
    <div className="scene-transition" onAnimationEnd={(event) => {
      if (event.target === event.currentTarget && event.animationName === 'chapter-reveal') setDismissed(true)
    }}>
      <span className="transition-number" aria-hidden="true">{String(current.chapter).padStart(2, '0')}</span>
      <div><h2>{chapter.short}</h2><p>{chapter.sub}. Same question. A different perspective.</p></div>
      <button type="button" className="btn quiet skip-transition" onClick={() => setDismissed(true)}>Skip animation <Icon name="arrow" /></button>
    </div>
  )
}
