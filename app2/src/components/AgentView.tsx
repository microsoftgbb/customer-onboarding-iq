import type { CSSProperties, MouseEvent } from 'react'
import { SERVER_IQ } from '../live/protocol.ts'
import { renderMarkdown } from '../live/reply.ts'
import { AGENT_STEPS } from '../live/steps.ts'
import type { StepId, Variant } from '../live/types.ts'
import { IQ_NAMES, connectedIqs, toolName } from '../walkthrough/connections.ts'
import { shownAnswer, type Shown } from '../walkthrough/display.ts'
import { ATTACHED_STAGE } from '../walkthrough/navigation.ts'
import { KNOWLEDGE_STAGE, MAP_STAGE, PERSONAS, STAGES, isAgentStage, type AgentStage } from '../walkthrough/stages.ts'
import type { StepTurn, Turns } from '../walkthrough/turns.ts'
import { chipSection, safeUrl } from '../walkthrough/ui.ts'

export interface AgentHandlers {
  onGo: (stage: number) => void
  onAsk: (step: StepId) => void
  onStop: (step: StepId) => void
  onFallback: (step: StepId, show: boolean) => void
  onMarker: (step: StepId, shown: Shown, marker: string, section?: string) => void
  onTrace: (step: StepId) => void
  onSetup: (stage: number) => void
}

interface Props extends AgentHandlers {
  index: number
  stage: AgentStage
  turns: Turns
  countryAdded: boolean
}

interface Lane {
  stage: AgentStage
  position: number
  // Challenge 3's last version needs Country guides attached first.
  locked: boolean
}

function laneLabel(stage: AgentStage): string {
  return stage.label.replace(/^\d+\.\s*/, '')
}

function contextOf(variant: Variant): string {
  const iqs = connectedIqs(variant).map((iq) => IQ_NAMES[iq])
  return iqs.length ? iqs.join(', ') : 'No connected context'
}

function Answer({ stage, shown, handlers }: { stage: AgentStage; shown: Shown; handlers: AgentHandlers }) {
  const { reply, scripted } = shown
  const html = renderMarkdown(reply.answer)

  function onClick(event: MouseEvent<HTMLDivElement>) {
    const chip = event.target instanceof Element ? event.target.closest('button.cite[data-marker]') : null
    if (!chip || !event.currentTarget.contains(chip)) return
    const marker = chip.getAttribute('data-marker')
    if (marker) handlers.onMarker(stage.step, shown, marker, chipSection(chip.textContent ?? ''))
  }

  return (
    <>
      {scripted && <p className="answer-kind">Scripted answer from the demo guide</p>}
      {reply.answer.trim()
        ? <div className="prose" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
        : <p className="muted">{scripted ? 'No scripted answer is available for this step.' : 'The agent returned an empty answer.'}</p>}
      {stage.outcome && (
        <p className="outcome"><strong>{stage.outcome.value}</strong> {stage.outcome.caption[0]}.</p>
      )}
      {reply.sources.length > 0 && (
        <div className="sources">
          <h3 className="sources-title">Sources</h3>
          <ul>
            {reply.sources.map((source) => (
              <li key={source.id}>
                <button type="button" className={`source source-${source.kind}`} onClick={() => handlers.onMarker(stage.step, shown, source.id)}>
                  <span className="source-id">{source.id}</span>{source.text}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function Pending({ lane, turn, current, handlers }: { lane: Lane; turn: StepTurn | undefined; current: boolean; handlers: AgentHandlers }) {
  const { step } = lane.stage
  const live = turn?.live
  const scripted = <button type="button" className="link-button" onClick={() => handlers.onFallback(step, true)}>Show the scripted answer</button>

  if (lane.locked) {
    return (
      <div className="state">
        <p className="muted">Attach Country guides to the shared knowledge base first, then ask this version.</p>
        <div className="state-actions">
          <button type="button" className="btn" onClick={() => handlers.onGo(KNOWLEDGE_STAGE)}>Attach the guide</button>
          {scripted}
        </div>
      </div>
    )
  }
  if (live?.status === 'running') {
    return (
      <div className="state" role="status">
        <p className="state-title"><span className="pulse" aria-hidden="true" />Asking the agent</p>
        {live.tools.length > 0 && (
          <ul className="tool-steps">
            {live.tools.map((call) => (
              <li key={call.id} className={call.state}>
                {toolName(call)}
                <span>{call.state === 'running' ? 'working' : call.state === 'failed' ? 'failed' : 'done'}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="state-actions">
          <button type="button" className="btn ghost" onClick={() => handlers.onStop(step)}>Stop waiting</button>
          {scripted}
        </div>
      </div>
    )
  }
  if (live?.status === 'needs-connection') {
    const url = safeUrl(live.connectionUrl)
    const iq = live.server ? SERVER_IQ[live.server] : undefined
    return (
      <div className="state notice" role="alert">
        <p className="state-title">Authorize your access first</p>
        <p>The agent needs your permission to use {iq ? IQ_NAMES[iq] : 'one of its tools'} as you. Accept in the window that opens, then ask again.</p>
        <div className="state-actions">
          {url && <a className="btn primary" href={url} target="_blank" rel="noopener noreferrer">Authorize access</a>}
          <button type="button" className="btn ghost" onClick={() => handlers.onAsk(step)}>Ask again</button>
        </div>
      </div>
    )
  }
  if (live?.status === 'failed') {
    return (
      <div className="state notice" role="alert">
        <p className="state-title">The agent didn't answer</p>
        <p>{live.message}</p>
        {live.detail && <details><summary>Details</summary><pre className="codepath">{live.detail}</pre></details>}
        <div className="state-actions">
          <button type="button" className="btn primary" onClick={() => handlers.onAsk(step)}>Try again</button>
          {scripted}
        </div>
      </div>
    )
  }
  return (
    <div className="state">
      <div className="state-actions">
        <button type="button" className={`btn ${current ? 'primary' : ''}`} onClick={() => handlers.onAsk(step)}>Ask this version</button>
        {scripted}
      </div>
    </div>
  )
}

function LaneView({ lane, current, turns, handlers }: { lane: Lane; current: boolean; turns: Turns; handlers: AgentHandlers }) {
  const { stage, position } = lane
  const turn = turns[stage.step]
  const shown = shownAnswer(stage.step, turn)
  const live = turn?.live
  const variant = AGENT_STEPS[stage.step].variant
  return (
    <section className={`lane tone-${stage.tone}`} aria-current={current ? 'step' : undefined} aria-label={laneLabel(stage)}>
      <header className="lane-head">
        <button type="button" className="lane-title" onClick={() => handlers.onGo(position)}>{laneLabel(stage)}</button>
        <p className="lane-context">{contextOf(variant)}</p>
      </header>
      <div className="lane-body" aria-live="polite">
        {shown ? <Answer stage={stage} shown={shown} handlers={handlers} /> : <Pending lane={lane} turn={turn} current={current} handlers={handlers} />}
      </div>
      {shown && (
        <footer className="lane-foot">
          <p className={`verdict tone-${stage.tone}`}>{stage.verdict}</p>
          <div className="answer-tools">
            <button type="button" className="link-button" onClick={() => handlers.onTrace(stage.step)}>How it answered</button>
            <button type="button" className="link-button" onClick={() => handlers.onSetup(position)}>Agent setup</button>
            {stage.step === 'c4.fabric' && <button type="button" className="link-button" onClick={() => handlers.onGo(MAP_STAGE)}>See the accounts</button>}
            <button type="button" className="link-button" onClick={() => handlers.onAsk(stage.step)}>{live ? 'Ask again' : 'Ask live'}</button>
            {shown.fallback
              ? live && <button type="button" className="link-button" onClick={() => handlers.onFallback(stage.step, false)}>Show the live answer</button>
              : !shown.scripted && <button type="button" className="link-button" onClick={() => handlers.onFallback(stage.step, true)}>Scripted answer</button>}
          </div>
        </footer>
      )}
    </section>
  )
}

export default function AgentView({ index, stage, turns, countryAdded, ...handlers }: Props) {
  const step = AGENT_STEPS[stage.step]
  const persona = PERSONAS[step.persona]
  const lanes: Lane[] = STAGES.flatMap((item, position) => (
    isAgentStage(item) && item.chapter === stage.chapter ? [{ stage: item, position, locked: position === ATTACHED_STAGE && !countryAdded }] : []
  ))
  const askable = lanes.filter((lane) => !lane.locked && !turns[lane.stage.step]?.live && !turns[lane.stage.step]?.fallback)

  return (
    <article className="agent">
      <div className="agent-head">
        <div>
          <p className="asker">{persona ? `${persona.name}, ${persona.role}` : step.persona}</p>
          <h1 className="question">{step.question}</h1>
        </div>
        {askable.length > 1 && (
          <button type="button" className="btn" onClick={() => askable.forEach((lane) => handlers.onAsk(lane.stage.step))}>
            Ask all {askable.length} versions
          </button>
        )}
      </div>

      <div className="lanes" style={{ '--lanes': lanes.length } as CSSProperties}>
        {lanes.map((lane) => (
          <LaneView key={lane.position} lane={lane} current={lane.position === index} turns={turns} handlers={handlers} />
        ))}
      </div>
    </article>
  )
}
