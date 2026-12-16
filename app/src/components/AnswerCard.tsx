import type { MouseEvent } from 'react'
import { renderMarkdown } from '../live/reply.ts'
import { badgeFor } from '../walkthrough/content.ts'
import type { Shown } from '../walkthrough/display.ts'
import type { AgentStage } from '../walkthrough/stages.ts'
import { formatElapsed } from '../walkthrough/turns.ts'
import { chipSection } from '../walkthrough/ui.ts'
import Badge from './Badge.tsx'
import Icon from './Icon.tsx'

interface Props {
  stage: AgentStage
  shown: Shown
  onMarker: (marker: string, section?: string) => void
}

const TONE_BADGES = {
  good: { kind: 'good', label: 'Grounded' },
  mid: { kind: 'warn', label: 'Intermediate' },
  bad: { kind: 'bad', label: 'Baseline' },
} as const

export default function AnswerCard({ stage, shown, onMarker }: Props) {
  const { reply, scripted } = shown
  const tone = TONE_BADGES[stage.tone]
  const usage = shown.usage
  const usageDetails = usage && [
    `${usage.total.toLocaleString()} total tokens`,
    ...(usage.reasoning === undefined ? [] : [`${usage.reasoning.toLocaleString()} reasoning tokens`]),
    ...(usage.cached === undefined ? [] : [`${usage.cached.toLocaleString()} cached input tokens`]),
  ].join('; ')
  // The live layer's renderer escapes everything and emits only an allow-listed subset (contract §12).
  const html = renderMarkdown(reply.answer)

  // Citation chips arrive as HTML, so one listener handles them all.
  function onAnswerClick(event: MouseEvent<HTMLDivElement>) {
    const chip = event.target instanceof Element ? event.target.closest('button.cite[data-marker]') : null
    if (!chip || !event.currentTarget.contains(chip)) return
    const marker = chip.getAttribute('data-marker')
    if (marker) onMarker(marker, chipSection(chip.textContent ?? ''))
  }

  return (
    <article className="answer" data-answer={stage.step}>
      <div className="answer-head">
        <span><Icon name="spark" /> {stage.label}</span>
        <span className="answer-meta">
          {scripted
            ? <Badge kind="warn">Scripted answer from the demo guide</Badge>
            : <span className="small muted">Live{shown.elapsedMs !== undefined ? ` · ${formatElapsed(shown.elapsedMs, true)}` : ''}</span>}
          {usage && (
            <span
              className="badge neutral"
              title={`Foundry-reported usage, not billing. ${usageDetails}`}
              aria-label={`Foundry reports ${usage.input.toLocaleString()} input and ${usage.output.toLocaleString()} output tokens. ${usageDetails}`}
            >
              {usage.input.toLocaleString()} in · {usage.output.toLocaleString()} out
            </span>
          )}
          <Badge kind={tone.kind}>{tone.label}</Badge>
        </span>
      </div>
      <div className="answer-text">
        {reply.answer.trim()
          ? <div className="answer-markdown" onClick={onAnswerClick} dangerouslySetInnerHTML={{ __html: html }} />
          : <p className="muted">{scripted ? 'No scripted answer is available for this step.' : 'The agent returned an empty answer.'}</p>}
        {stage.outcome && (
          <div className={`outcome-band ${stage.tone}`}>
            <div className="big">{stage.outcome.value}</div>
            <div className="caption">{stage.outcome.caption[0]}<br />{stage.outcome.caption[1]}</div>
          </div>
        )}
        {reply.sources.length > 0 && (
          <div className="citation-row" aria-label="Sources">
            <span className="citation-label">Sources</span>
            {reply.sources.map((source) => (
              <button type="button" key={source.id} className={`source-link ${badgeFor(source.kind)}`} onClick={() => onMarker(source.id)}>
                <Icon name="doc" /><b>{source.id}</b> {source.text}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={`verdict ${stage.tone}`}>{stage.verdict}</div>
    </article>
  )
}
