import { SERVER_IQ } from '../live/protocol.ts'
import { AGENT_STEPS } from '../live/steps.ts'
import type { StepId } from '../live/types.ts'
import { connectedIqs, IQ_NAMES } from '../walkthrough/connections.ts'
import { shownAnswer, type Shown } from '../walkthrough/display.ts'
import {
  AGENT_NAMES, CHAPTERS, MAP_STAGE, PERSONAS, VARIANT_LABELS, comparisonStages, type AgentStage as Stage,
} from '../walkthrough/stages.ts'
import { formatElapsed, type StepTurn, type Turns } from '../walkthrough/turns.ts'
import { safeUrl, type Session } from '../walkthrough/ui.ts'
import AnswerCard from './AnswerCard.tsx'
import ContextAside from './ContextAside.tsx'
import Icon from './Icon.tsx'
import StageHeader from './StageHeader.tsx'
import ToolCalls from './ToolCalls.tsx'

export interface AgentHandlers {
  onGo: (stage: number) => void
  onAsk: (step: StepId) => void
  onStop: (step: StepId) => void
  onFallback: (step: StepId, show: boolean) => void
  onCompare: () => void
  onMarker: (step: StepId, shown: Shown, marker: string, section?: string) => void
  onTrace: (step: StepId) => void
  onSetup: (stage: number) => void
}

interface Props extends AgentHandlers {
  index: number
  stage: Stage
  turns: Turns
  now: number
  session: Session
  mock: boolean
  compare: boolean
  countryAdded: boolean
}

interface TurnViewProps {
  stage: Stage
  turn: StepTurn | undefined
  now: number
  mock: boolean
  handlers: AgentHandlers
}

// The answer area for one step: not asked, waiting, blocked or answered.
function TurnView({ stage, turn, now, mock, handlers }: TurnViewProps) {
  const { step } = stage
  const variant = AGENT_STEPS[step].variant
  const shown = shownAnswer(step, turn)
  const live = turn?.live
  if (shown) return <AnswerCard stage={stage} shown={shown} onMarker={(marker, section) => handlers.onMarker(step, shown, marker, section)} />
  const fallback = (
    <button type="button" className="btn quiet" onClick={() => handlers.onFallback(step, true)}>Show scripted answer</button>
  )
  if (live?.status === 'running') {
    return (
      <div className="empty-answer running">
        <div className="empty-symbol"><span className="spinner" aria-hidden="true" /></div>
        <h3 role="status">Asking {AGENT_NAMES[variant]}…</h3>
        <p className="elapsed" aria-hidden="true">{formatElapsed(now - live.startedAt)}</p>
        <ToolCalls calls={live.tools} label="Tool calls so far" />
        <div className="empty-actions">
          <button type="button" className="btn" onClick={() => handlers.onStop(step)}>Stop waiting</button>
          {fallback}
        </div>
      </div>
    )
  }
  if (live?.status === 'needs-connection') {
    const url = safeUrl(live.connectionUrl)
    const iq = live.server ? SERVER_IQ[live.server] : undefined
    const tool = iq ? IQ_NAMES[iq] : 'one of its tools'
    return (
      <div className="turn-alert warn" role="alert">
        <h3>Authorize your access first</h3>
        <p>The agent needs your permission to use {tool} as you. Sign in and accept in the window that opens, then ask again.</p>
        {url
          ? <a className="btn primary" href={url} target="_blank" rel="noopener noreferrer"><Icon name="lock" />Authorize access, then ask again</a>
          : <p><strong>Authorize access, then ask again.</strong></p>}
        <div className="empty-actions">
          <button type="button" className="btn" onClick={() => handlers.onAsk(step)}><Icon name="replay" />Ask again</button>
          {fallback}
        </div>
      </div>
    )
  }
  if (live?.status === 'failed') {
    return (
      <div className="turn-alert bad" role="alert">
        <h3>The agent didn't answer</h3>
        <p>{live.message}</p>
        {live.detail && <details><summary>Details</summary><pre className="codepath">{live.detail}</pre></details>}
        <div className="empty-actions">
          <button type="button" className="btn primary" onClick={() => handlers.onAsk(step)}><Icon name="replay" />Retry</button>
          <button type="button" className="btn" onClick={() => handlers.onFallback(step, true)}>Show scripted answer</button>
        </div>
      </div>
    )
  }
  return (
    <div className="empty-answer">
      <div className="empty-symbol"><Icon name="spark" /></div>
      <h3>Same question. {variant === 'without_iq' ? 'Limited context.' : 'Different context.'}</h3>
      <p>
        {mock
          ? 'Ask the preset question to see the scripted answer for this version.'
          : 'Ask the preset question. The app sends it, with the case records, to this Foundry agent as you.'}
      </p>
      <div className="empty-actions">
        <button type="button" className="btn primary" onClick={() => handlers.onAsk(step)}><Icon name="spark" />Ask agent</button>
        {fallback}
      </div>
      <span className="hint">Nothing is written to client systems. Reference date: 11 Nov 2026.</span>
    </div>
  )
}

interface AnswerActionsProps {
  stage: Stage
  turn: StepTurn | undefined
  shown: Shown
  now: number
  handlers: AgentHandlers
}

function AnswerActions({ stage, turn, shown, now, handlers }: AnswerActionsProps) {
  const live = turn?.live
  return (
    <div className="answer-actions">
      <button type="button" className="btn" onClick={() => handlers.onTrace(stage.step)}><Icon name="trace" />View trace</button>
      {stage.step === 'c4.fabric' && (
        <button type="button" className="btn" onClick={() => handlers.onGo(MAP_STAGE)}><Icon name="graph" />Explore account map</button>
      )}
      <button type="button" className="btn quiet" onClick={() => handlers.onAsk(stage.step)}>
        <Icon name="replay" />{live ? 'Replay' : 'Ask agent live'}
      </button>
      {shown.fallback
        ? live && (
          <button type="button" className="btn quiet" onClick={() => handlers.onFallback(stage.step, false)}>
            {live.status === 'running' ? `Live answer running · ${formatElapsed(now - live.startedAt)}` : 'Show live answer'}
          </button>
        )
        : !shown.scripted && (
          <button type="button" className="btn quiet" onClick={() => handlers.onFallback(stage.step, true)}>Show scripted answer</button>
        )}
    </div>
  )
}

export default function AgentStage(props: Props) {
  const { index, stage, turns, now, session, mock, compare, countryAdded, ...handlers } = props
  const step = AGENT_STEPS[stage.step]
  const persona = PERSONAS[step.persona]
  const chapter = CHAPTERS[stage.chapter]
  const turn = turns[stage.step]
  const shown = shownAnswer(stage.step, turn)
  const variants = comparisonStages(index)
  const canCompare = variants.length > 1
  const showCompare = canCompare && compare

  return (
    <>
      <StageHeader stage={index} onGo={handlers.onGo} />
      <div className="demo-grid">
        <div>
          <section className="app-window">
            <div className="agent-question">
              <div className="question-person">
                <span className="avatar" aria-hidden="true">{persona?.initials ?? '?'}</span>
                <strong>{step.persona}</strong><span>asks the same question</span>
                <span className="question-mode">{mock ? 'Offline mode' : 'Microsoft Foundry'}</span>
              </div>
              <p>{step.question}</p>
              {canCompare && (
                <div className="comparison-toggle">
                  <button type="button" className={`btn ${showCompare ? 'on' : ''}`} aria-pressed={showCompare} onClick={handlers.onCompare}>
                    <Icon name="compare" />{showCompare ? 'Show this version' : 'Compare all versions'}
                  </button>
                  {showCompare && <span>Ask each version individually.</span>}
                </div>
              )}
            </div>
            <div className="app-body agent-response">
              <div id="response-area">
                {showCompare ? (
                  <div className="comparison-grid">
                    {variants.map(({ index: variantIndex, stage: variantStage }) => {
                      const variantTurn = turns[variantStage.step]
                      const variantShown = shownAnswer(variantStage.step, variantTurn)
                      const variant = AGENT_STEPS[variantStage.step].variant
                      const available = connectedIqs(variant).map((iq) => IQ_NAMES[iq]).join(' · ') || 'No IQ connections'
                      return (
                        <section className={`comparison-lane tone-${variantStage.tone}`} key={variantStage.step} aria-label={`${VARIANT_LABELS[variant]} answer`}>
                          <header className="comparison-lane-head">
                            <h2>{variantStage.label}</h2>
                            <p>{VARIANT_LABELS[variant]} · {available}</p>
                          </header>
                          <TurnView stage={variantStage} turn={variantTurn} now={now} mock={mock} handlers={handlers} />
                          {variantShown && (
                            <AnswerActions stage={variantStage} turn={variantTurn} shown={variantShown} now={now} handlers={handlers} />
                          )}
                          <button type="button" className="comparison-lane-open" onClick={() => handlers.onGo(variantIndex)}>Open this stage</button>
                        </section>
                      )
                    })}
                  </div>
                ) : (
                  <>
                    <TurnView stage={stage} turn={turn} now={now} mock={mock} handlers={handlers} />
                    {shown && <AnswerActions stage={stage} turn={turn} shown={shown} now={now} handlers={handlers} />}
                  </>
                )}
              </div>
            </div>
          </section>
          <div className={`lesson-box ${chapter.kind === 'wealth' ? 'teal' : ''}`}>{chapter.land}</div>
        </div>
        <ContextAside
          index={index} reply={shown?.reply} session={session} mock={mock} countryAdded={countryAdded}
          onSetup={() => handlers.onSetup(index)}
        />
      </div>
    </>
  )
}
