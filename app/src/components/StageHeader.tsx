import { IQ_NAMES } from '../walkthrough/connections.ts'
import { CHAPTERS, STAGES, chapterPersona, stageAt } from '../walkthrough/stages.ts'
import Badge from './Badge.tsx'

export default function StageHeader({ stage, onGo }: { stage: number; onGo: (stage: number) => void }) {
  const current = stageAt(stage)
  const chapter = CHAPTERS[current.chapter]
  const persona = chapterPersona(current.chapter)
  return (
    <>
      <div className="page-head">
        <span className="chapter-token" aria-label={`Challenge ${current.chapter} of 5`}>{String(current.chapter).padStart(2, '0')}</span>
        <div>
          <h1 id="page-title">{chapter.title}</h1>
          <p className="lead">{chapter.sub}. Same model, same instructions, same question.</p>
          {persona && <span className="stage-persona">{persona.name} · {persona.role}</span>}
        </div>
        <div className="chapter-badges">{chapter.iq.map((key) => <Badge key={key} kind={key}>{IQ_NAMES[key]}</Badge>)}</div>
      </div>
      <div className="stepper" aria-label="Challenge steps">
        {STAGES.map((item, index) => item.chapter === current.chapter && (
          <button
            type="button" key={index} className={`step ${index === stage ? 'current' : ''}`}
            aria-current={index === stage ? 'step' : undefined} onClick={() => onGo(index)}
          >
            <span className="step-number">{index - chapter.start + 1}</span>{item.label}
          </button>
        ))}
      </div>
    </>
  )
}
