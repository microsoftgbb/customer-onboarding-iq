import { Fragment } from 'react'
import { AGENT_STEPS } from '../live/steps.ts'
import { connectedIqs, toolName } from '../walkthrough/connections.ts'
import {
  BINDINGS, COUNTRY_GUIDES, DEFINITIONS, DISCLAIMER, EVIDENCE, EVIDENCE_ORDER, FOUNDRY_PORTAL_URL, INSTRUCTIONS_SUMMARY,
  KNOWLEDGE_BASE, KNOWLEDGE_RULES, LESSONS, POLICY_COPIES, QA, SHORTCUTS, SOURCE_KIND_NAMES, TOOL_MARKS, TOOL_ROWS, badgeFor, relatedEvidence,
  type EvidenceId,
} from '../walkthrough/content.ts'
import { AGENT_NAMES, CHAPTERS, STAGES, VARIANT_LABELS, isAgentStage } from '../walkthrough/stages.ts'
import { safeUrl, type DialogEntry } from '../walkthrough/ui.ts'
import type { Variant } from '../live/types.ts'
import Badge from './Badge.tsx'
import Blocks, { RecordText } from './Blocks.tsx'
import Icon from './Icon.tsx'
import { formatElapsed } from '../walkthrough/turns.ts'

export interface PanelHandlers {
  onOpen: (entry: DialogEntry) => void
  onClose: () => void
  onAttached: () => void
  onReset: () => void
}

const VARIANTS: Variant[] = ['with_iq', 'no_fabric', 'without_iq']

function EvidenceButton({ id, onOpen }: { id: EvidenceId; onOpen: PanelHandlers['onOpen'] }) {
  const evidence = EVIDENCE[id]
  return (
    <button type="button" className="library-item" onClick={() => onOpen({ kind: 'evidence', id })}>
      <Icon name="doc" />
      <span><b>{evidence.title}</b><small>{evidence.system}<br />{evidence.meta}</small></span>
    </button>
  )
}

function EvidencePanel({ id }: { id: EvidenceId }) {
  const evidence = EVIDENCE[id]
  return (
    <>
      <div className="dialog-tag">Demo copy · {evidence.system}</div>
      <div className="doc-meta"><Badge kind={badgeFor(evidence.kind)}>{evidence.meta}</Badge></div>
      <article className="doc">
        <Blocks blocks={evidence.body} />
        <div className="doc-path">{evidence.path}</div>
      </article>
      <p className="source-disclaimer">
        {DISCLAIMER} A readable copy for the presenter: live answers cite the indexed document, the mailbox or the client map.
      </p>
    </>
  )
}

function LibraryPanel({ onOpen }: Pick<PanelHandlers, 'onOpen'>) {
  return (
    <>
      <p className="small muted panel-intro">Open any fictional source used in the walkthrough. These demo copies work offline.</p>
      <div className="library-grid">{EVIDENCE_ORDER.map((id) => <EvidenceButton key={id} id={id} onOpen={onOpen} />)}</div>
    </>
  )
}

function MarkerPanel({ entry, onOpen }: { entry: Extract<DialogEntry, { kind: 'marker' }>; onOpen: PanelHandlers['onOpen'] }) {
  const { line, marker, section } = entry
  const related = line ? relatedEvidence(line, AGENT_STEPS[entry.step].record) : undefined
  const url = safeUrl(line?.url)
  return (
    <>
      <div className="dialog-tag">
        Cited in this answer{line ? ` · ${SOURCE_KIND_NAMES[line.kind]}` : ''}{entry.scripted ? ' · scripted answer' : ''}
      </div>
      <div className="doc-meta">
        <Badge kind={line ? badgeFor(line.kind) : 'neutral'}>{marker}{section ? ` §${section}` : ''}</Badge>
      </div>
      {line ? (
        <article className="doc source-line">
          <p>{line.text}</p>
          {url && <p><a href={url} target="_blank" rel="noopener noreferrer"><Icon name="link" />{url}</a></p>}
        </article>
      ) : (
        <p className="form-error">The answer cites {marker}, but its Sources list has no line for it.</p>
      )}
      {related && (
        <>
          <h4 className="panel-heading">Demo copy of this source</h4>
          <div className="library-grid single"><EvidenceButton id={related} onOpen={onOpen} /></div>
        </>
      )}
      <p className="source-disclaimer">The source line is the agent's own description of what it used, from the Sources list of its reply.</p>
    </>
  )
}

function TracePanel({ entry }: { entry: Extract<DialogEntry, { kind: 'trace' }> }) {
  const stage = STAGES.find((item) => isAgentStage(item) && item.step === entry.step)
  const variant = AGENT_STEPS[entry.step].variant
  const tools = entry.tools ?? []
  return (
    <>
      {!entry.scripted && (
        <>
          <div className="dialog-tag">Tool calls Foundry reported · {stage?.label} · {AGENT_NAMES[variant]}</div>
          {tools.length ? (
            <ol className="trace-list">
              {tools.map((call, index) => (
                <li key={call.id}>
                  <span className="trace-num">{index + 1}</span>
                  <div>
                    <strong>{toolName(call)}</strong> · {call.tool} · {call.state === 'failed' ? 'failed' : call.ms === undefined ? call.state : formatElapsed(call.ms, true)}
                    {call.arguments && <div className="codepath">{call.arguments}</div>}
                    {call.error && <div className="muted small">{call.error}</div>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">The agent answered without calling a tool.</p>
          )}
        </>
      )}
      <div className="dialog-tag">Agent-reported steps · {stage?.label} · {AGENT_NAMES[variant]}</div>
      {entry.steps.length ? (
        <ol className="trace-list">
          {entry.steps.map((text, index) => (
            <li key={index}><span className="trace-num">{index + 1}</span><div>{text}</div></li>
          ))}
        </ol>
      ) : (
        <p className="muted">The agent didn't report its steps for this answer.</p>
      )}
      <p className="source-disclaimer">
        {entry.scripted
          ? 'Steps from the scripted answer in the demo guide, not a live run.'
          : "Foundry reported the tool calls while the agent ran; the steps are the agent's own account, from its reply. The Foundry portal's traces show the same run."}
      </p>
      {entry.responseId && <div className="codepath">Foundry response {entry.responseId}</div>}
    </>
  )
}

function SetupPanel({ index, onOpen }: { index: number; onOpen: PanelHandlers['onOpen'] }) {
  const stage = STAGES[index]
  if (!isAgentStage(stage)) return null
  const step = AGENT_STEPS[stage.step]
  const kind = CHAPTERS[stage.chapter].kind
  const connected = connectedIqs(step.variant)
  return (
    <>
      <div className="dialog-tag">Foundry agent · {AGENT_NAMES[step.variant]}</div>
      <div className="doc-meta">
        <Badge kind={stage.tone === 'good' ? 'good' : 'neutral'}>{stage.label}</Badge>
        <Badge>Same model and instructions</Badge>
        <Badge>As {step.persona}</Badge>
      </div>
      <h4>Instructions <span className="muted small">· identical in all three versions</span></h4>
      <div className="instructions">{INSTRUCTIONS_SUMMARY.join('\n')}</div>
      <div className="tool-list">
        {TOOL_ROWS.map((tool) => {
          const on = tool.variants.includes(step.variant)
          if (!on && (tool.key === 'upload' || tool.key === 'model')) return null
          return (
            <div key={tool.key} className={`tool-row ${on ? '' : 'off'}`}>
              <span className="connection-mark">{TOOL_MARKS[tool.key]}</span>
              <div><strong>{tool.name}</strong><p>{tool.detail}</p></div>
              <Badge kind={on ? 'good' : 'neutral'}>{on ? 'Connected' : 'Not connected'}</Badge>
            </div>
          )
        })}
      </div>
      <h4 className="panel-heading">Tools per version</h4>
      <div className="table-wrap">
        <table className="table matrix">
          <thead>
            <tr><th>Context</th>{VARIANTS.map((variant) => <th key={variant} className={variant === step.variant ? 'current' : undefined}>{VARIANT_LABELS[variant]}</th>)}</tr>
          </thead>
          <tbody>
            {TOOL_ROWS.map((tool) => (
              <tr key={tool.key}>
                <td>{tool.name}</td>
                {VARIANTS.map((variant) => (
                  <td key={variant} className={variant === step.variant ? 'current' : undefined}>{tool.variants.includes(variant) ? '✓' : '–'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {connected.includes('work') && (kind === 'context' || kind === 'policy' || kind === 'border') && (
        <div className="intro-note">
          <span><strong>Work IQ is mail only in this demo:</strong> the agent searches Outlook by the client's full name and reads each match, as the signed-in user.</span>
        </div>
      )}
      {kind === 'policy' && (
        <>
          <h4 className="panel-heading">Why uploaded copies disagree</h4>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Agent with its own copy</th><th>Copy</th><th>Answer</th></tr></thead>
              <tbody>
                {POLICY_COPIES.map((row) => (
                  <tr key={row.agent}>
                    <td>{row.agent}</td><td>{row.copy}</td>
                    <td><Badge kind={row.right ? 'good' : 'bad'}>{row.answer} {row.right ? '✓' : '✗'}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted panel-note">
            The guide's illustration of three agents with uploaded copies. Here the version without IQ gets the v3.2 copy as an
            uploaded file; the versions with IQ read v4.0 from {KNOWLEDGE_BASE}, which leaves out the archive folder.
          </p>
        </>
      )}
      {kind === 'wealth' && (
        <>
          <h4 className="panel-heading">Ontology bindings · GWM Client Map</h4>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Business concept</th><th>Table in the GwmData lakehouse</th></tr></thead>
              <tbody>{BINDINGS.map((row) => <tr key={row.table}><td>{row.concept}</td><td className="folder">{row.table}</td></tr>)}</tbody>
            </table>
          </div>
          <h4 className="panel-heading">Definitions, written once as ontology rules</h4>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Definition</th><th>Rule</th></tr></thead>
              <tbody>{DEFINITIONS.map((row) => <tr key={row.rule}><td>{row.name}</td><td className="folder">{row.rule}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="small muted panel-note">
            The agent asks the map one question about the client's ClientReceipt rows; it only reads. The version without Fabric
            IQ has no client-map tool, so it sees only the receipt in the case record.
          </p>
        </>
      )}
      {kind === 'lessons' && (
        <>
          <h4 className="panel-heading">Published lessons only</h4>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Lesson</th><th>Published</th></tr></thead>
              <tbody>
                {LESSONS.map(({ id, title, published, evidence }) => (
                  <tr key={id}>
                    <td>
                      {evidence
                        ? <button type="button" className="source-link" onClick={() => onOpen({ kind: 'evidence', id: evidence })}><Icon name="doc" />{id} · {title}</button>
                        : <>{id} · {title}</>}
                    </td>
                    <td>{published}</td>
                  </tr>
                ))}
                <tr className="excluded"><td>Drafts: 4 lessons, not connected</td><td>Not approved</td></tr>
              </tbody>
            </table>
          </div>
          <p className="small muted panel-note">
            The agent was published before L-2025-014 was added, so its instructions predate the lesson. The lesson arrives
            through the Approved review lessons source, refreshed every hour.
          </p>
        </>
      )}
      {step.variant !== 'without_iq' && (
        <>
          <h4 className="panel-heading">Shared knowledge source rules</h4>
          <p className="small muted">{KNOWLEDGE_RULES}</p>
        </>
      )}
      <h4 className="panel-heading">What the app sends with the question</h4>
      <RecordText record={step.record} />
      {step.variant === 'without_iq' && <RecordText record="uploaded" />}
    </>
  )
}

function AttachPanel({ onClose, onAttached }: Pick<PanelHandlers, 'onClose' | 'onAttached'>) {
  return (
    <>
      <div className="dialog-tag">Microsoft Foundry · {KNOWLEDGE_BASE} · done by the presenter</div>
      <p className="panel-intro">
        In the Foundry portal, open the knowledge base <strong>{KNOWLEDGE_BASE}</strong> and add the existing knowledge source
        <strong> {COUNTRY_GUIDES.source}</strong>. It is already indexed, so there is no wait.
      </p>
      <div className="field"><span className="field-label">Knowledge source</span><div className="codepath">{COUNTRY_GUIDES.source} · {COUNTRY_GUIDES.name}</div></div>
      <div className="field"><span className="field-label">OneLake folder</span><div className="codepath">GwmData › Files › {COUNTRY_GUIDES.folder}</div></div>
      <div className="field"><span className="field-label">Left out</span><div className="codepath">Drafts and Archive folders</div></div>
      <div className="field"><span className="field-label">Refresh</span><div className="codepath">Every hour</div></div>
      <p className="small muted">
        This confirmation only updates the walkthrough; the app can't read {KNOWLEDGE_BASE}'s sources. Asking the question again
        shows whether the agent finds the guide.
      </p>
      <div className="dialog-actions">
        <a className="btn" href={FOUNDRY_PORTAL_URL} target="_blank" rel="noopener noreferrer"><Icon name="link" />Open the Foundry portal</a>
        <button type="button" className="btn" onClick={onClose}>Not yet</button>
        <button type="button" className="btn primary" onClick={onAttached}>Country guides attached <Icon name="arrow" /></button>
      </div>
    </>
  )
}

function QAPanel() {
  return (
    <div className="qa">
      {QA.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
    </div>
  )
}

function HelpPanel({ onOpen, onClose }: Pick<PanelHandlers, 'onOpen' | 'onClose'>) {
  return (
    <>
      <p className="panel-intro">
        Each step sends its preset question, with the case records, to a Foundry agent as you. In offline mode the app serves the
        scripted answers from the demo guide instead.
      </p>
      <h4 className="panel-heading">Presentation controls</h4>
      <div className="shortcut-grid">
        {SHORTCUTS.map((shortcut) => (
          <Fragment key={shortcut.action}>
            <span>{shortcut.keys.map((key, index) => <Fragment key={key}>{index > 0 && ' or '}<kbd>{key}</kbd></Fragment>)}</span>
            <span>{shortcut.action}</span>
          </Fragment>
        ))}
      </div>
      <p className="small muted panel-note">Space always moves the walkthrough on and never presses the focused button; use Enter or a click to press a button.</p>
      <h4 className="panel-heading">Things to click</h4>
      <p className="small muted">
        Citation chips open the agent's source line and the demo copy of the document. Chapter steps allow direct navigation.
        Challenge 3 records that Country guides is attached. Challenge 4 has an interactive account map. Compare answers puts two
        answers side by side, and every step offers the scripted answer as a fallback.
      </p>
      <h4 className="panel-heading">Reset and limitations</h4>
      <p className="small muted">
        Restart clears the answers and the Country guides confirmation. It doesn't change {KNOWLEDGE_BASE}: remove Country guides in the
        Foundry portal before the next run. The reference date is fixed at 11 November 2026. Live answers vary between runs, so
        rehearse each step.
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={() => onOpen({ kind: 'qa' })}>Product and demo Q&amp;A</button>
        <button type="button" className="btn primary" onClick={onClose}>Start presenting</button>
      </div>
    </>
  )
}

function ResetPanel({ onClose, onReset }: Pick<PanelHandlers, 'onClose' | 'onReset'>) {
  return (
    <>
      <p className="panel-intro">Clear the answers and the Country guides confirmation, and return to the overview.</p>
      <p className="small muted">
        This doesn't change {KNOWLEDGE_BASE}. Before the next run, remove Country guides from {KNOWLEDGE_BASE} in the Foundry portal, or
        re-apply the knowledge plan.
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>Keep my place</button>
        <button type="button" className="btn primary" onClick={onReset}>Restart demo</button>
      </div>
    </>
  )
}

export default function Panel({ entry, ...handlers }: PanelHandlers & { entry: DialogEntry }) {
  switch (entry.kind) {
    case 'evidence':
      return <EvidencePanel id={entry.id} />
    case 'library':
      return <LibraryPanel onOpen={handlers.onOpen} />
    case 'marker':
      return <MarkerPanel entry={entry} onOpen={handlers.onOpen} />
    case 'trace':
      return <TracePanel entry={entry} />
    case 'setup':
      return <SetupPanel index={entry.stage} onOpen={handlers.onOpen} />
    case 'qa':
      return <QAPanel />
    case 'help':
      return <HelpPanel onOpen={handlers.onOpen} onClose={handlers.onClose} />
    case 'reset':
      return <ResetPanel onClose={handlers.onClose} onReset={handlers.onReset} />
    case 'attach':
      return <AttachPanel onClose={handlers.onClose} onAttached={handlers.onAttached} />
  }
}
