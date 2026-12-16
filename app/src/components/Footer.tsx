import type { Primary } from '../walkthrough/navigation.ts'
import { CHAPTERS, STAGE_COUNT, stageAt } from '../walkthrough/stages.ts'
import Icon from './Icon.tsx'

interface Props {
  stage: number
  notes: boolean
  mock: boolean
  primary: Primary
  onPrevious: () => void
  onAdvance: () => void
}

export default function Footer({ stage, notes, mock, primary, onPrevious, onAdvance }: Props) {
  const current = stageAt(stage)
  const chapter = CHAPTERS[current.chapter]
  const icon = primary.kind === 'restart' ? 'replay' : primary.kind === 'ask' ? 'spark' : 'arrow'
  return (
    <footer className="footer">
      <section className={`notes ${notes ? 'visible' : ''}`} id="notes" aria-label="Presenter notes" hidden={!notes}>
        <div className="notes-header"><span>Presenter notes · {chapter.time}</span><span>Press N to hide</span></div>
        <div className="notes-grid">
          <div className="note-item"><b>Say</b>{chapter.say}</div>
          <div className="note-item"><b>Do</b>{chapter.do}</div>
          <div className="note-item"><b>Land</b>{chapter.land}</div>
        </div>
      </section>
      <div className="footer-main">
        <div className="footer-caption">
          <div className="main-caption">{chapter.short} / {current.label}</div>
          <div className="sub-caption">
            {mock ? 'Offline mode · Scripted answers from the demo guide' : 'Live Foundry agents'} · Fictional data · Reference date 11 Nov 2026
          </div>
        </div>
        <div
          className="progress" role="progressbar" aria-label="Demo progress" aria-valuemin={1} aria-valuemax={STAGE_COUNT}
          aria-valuenow={stage + 1}
        >
          <span style={{ transform: `scaleX(${(stage + 1) / STAGE_COUNT})` }} />
        </div>
        <div className="footer-controls">
          <button type="button" className="btn" disabled={stage === 0} onClick={onPrevious}><Icon name="back" />Previous</button>
          <span className="step-count">{stage + 1} / {STAGE_COUNT}</span>
          <button type="button" className="btn primary" disabled={primary.kind === 'wait'} onClick={onAdvance}>
            {primary.label}<Icon name={icon} />
          </button>
        </div>
      </div>
    </footer>
  )
}
