import { MOCK_LABEL } from '../config.ts'
import { AGENT_STEPS } from '../live/steps.ts'
import type { ParsedReply } from '../live/types.ts'
import {
  EXTRA_MARKS, EXTRA_NAMES, IQ_NAMES, RECORD_LABELS, UPLOAD_DETAIL, connectionRows, contextExtras, usedContext,
} from '../walkthrough/connections.ts'
import { contextNote } from '../walkthrough/content.ts'
import { PERSONAS, REFERENCE_DATE, STAGES, initialsOf, isAgentStage } from '../walkthrough/stages.ts'
import type { Session } from '../walkthrough/ui.ts'
import Badge from './Badge.tsx'
import Icon from './Icon.tsx'

interface Props {
  // The agent stage whose version and persona the aside describes.
  index: number
  reply?: ParsedReply
  session: Session
  mock: boolean
  countryAdded: boolean
  onSetup: () => void
}

function signedIn(session: Session): string {
  switch (session.status) {
    case 'connecting':
      return 'Signing in…'
    case 'connected':
      return session.identity.fullName || 'Signed-in user'
    case 'error':
      return 'Not signed in'
  }
}

export default function ContextAside({ index, reply, session, mock, countryAdded, onSetup }: Props) {
  const stage = STAGES[index]
  if (!isAgentStage(stage)) return null
  const step = AGENT_STEPS[stage.step]
  const persona = PERSONAS[step.persona]
  const used = reply ? usedContext(reply) : undefined
  const name = signedIn(session)
  const border = stage.chapter === 3 && step.variant !== 'without_iq'
  return (
    <aside className="context-aside">
      <section className="context-card">
        <div className="eyebrow">Connected context</div>
        {connectionRows(step.variant).map((row) => (
          <div key={row.key} className={`connection ${row.on ? '' : 'off'}`}>
            <span className="connection-mark" style={row.on ? { color: `var(--${row.key})` } : undefined}>{row.mark}</span>
            <div><div className="name">{row.name}</div><div className="detail">{row.detail}</div></div>
            <span className="state">{row.on ? 'On' : 'Off'}</span>
          </div>
        ))}
        {contextExtras(step.variant).map((extra) => (
          <div key={extra} className="connection extra">
            <span className="connection-mark">{EXTRA_MARKS[extra]}</span>
            <div>
              <div className="name">{EXTRA_NAMES[extra]}</div>
              <div className="detail">{extra === 'case' ? RECORD_LABELS[step.record] : UPLOAD_DETAIL}</div>
            </div>
            <span className="state">On</span>
          </div>
        ))}
        <div className="used">
          <div className="used-label">Used in this answer</div>
          {!used && <span className="small muted">Ask the agent to see what it used.</span>}
          {used && used.iqs.length + used.extras.length === 0 && <span className="small muted">No sources cited.</span>}
          {used && used.iqs.length + used.extras.length > 0 && (
            <div className="used-badges">
              {used.iqs.map((key) => <Badge key={key} kind={key}>{IQ_NAMES[key]}</Badge>)}
              {used.extras.map((extra) => <Badge key={extra}>{EXTRA_NAMES[extra]}</Badge>)}
            </div>
          )}
        </div>
        <div className="identity">
          <span className="avatar" aria-hidden="true">{session.status === 'connected' ? initialsOf(name) : '?'}</span>
          <div><div className="name">{name}</div><div className="detail">acting as {persona?.name ?? step.persona}</div></div>
        </div>
        <div className="mini-meta">
          <span>Case records</span><span>Read-only</span>
          <span>Reference date</span><span>{REFERENCE_DATE}</span>
        </div>
        <button type="button" className="btn context-link" onClick={onSetup}><Icon name="settings" />Configuration</button>
      </section>
      <section className="context-card">
        <div className="eyebrow">What stays the same</div>
        <h3>It is not a different model.</h3>
        {contextNote(index).map((note) => <p key={note}>{note}</p>)}
        <p>{mock ? MOCK_LABEL : 'Answers come live from Microsoft Foundry and can vary between runs.'}</p>
        {border && (
          <div className="aside-badge">
            <Badge kind={countryAdded ? 'good' : 'warn'}>{countryAdded ? 'Country guides attached' : 'Country guides not attached'}</Badge>
          </div>
        )}
      </section>
    </aside>
  )
}
