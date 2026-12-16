import { COUNTRY_GUIDES, FOUNDRY_PORTAL_URL, KNOWLEDGE_BASE, KNOWLEDGE_SOURCES, type EvidenceId, type KnowledgeSource } from '../walkthrough/content.ts'
import { ATTACHED_STAGE } from '../walkthrough/navigation.ts'
import type { Session } from '../walkthrough/ui.ts'
import Badge from './Badge.tsx'
import ContextAside from './ContextAside.tsx'
import Icon from './Icon.tsx'
import StageHeader from './StageHeader.tsx'

interface Props {
  index: number
  countryAdded: boolean
  session: Session
  mock: boolean
  onGo: (stage: number) => void
  onAttach: () => void
  onEvidence: (id: EvidenceId) => void
  onSetup: (stage: number) => void
  paused: boolean
}

function SourceRow({ source, added }: { source: KnowledgeSource; added?: boolean }) {
  return (
    <tr className={added ? 'highlight' : undefined}>
      <td><strong>{source.name}</strong><br /><span className="small muted">{source.rule}</span></td>
      <td className="folder">{source.folder}</td>
      <td>Hourly</td>
      <td><Badge kind="good">Attached</Badge></td>
    </tr>
  )
}

export default function KnowledgeStage({ index, countryAdded, session, mock, onGo, onAttach, onEvidence, onSetup, paused }: Props) {
  const host = useRef<HTMLElement>(null)
  const previous = useRef(countryAdded)
  useEffect(() => {
    const addedNow = countryAdded && !previous.current
    previous.current = countryAdded
    if (!addedNow || paused) return
    const from = host.current?.querySelector('.source-status')?.getBoundingClientRect()
    const to = host.current?.querySelector('.knowledge-title')?.getBoundingClientRect()
    if (!from || !to) return
    const packet = document.createElement('span')
    packet.className = 'source-transfer'
    packet.textContent = 'Country guides · presenter confirmed'
    packet.setAttribute('aria-hidden', 'true')
    packet.style.left = `${from.left + 12}px`
    packet.style.top = `${from.top}px`
    document.body.append(packet)
    const dx = to.left - from.left, dy = to.top - from.top
    const animation = packet.animate([
      { transform: 'translate(0,0)', opacity: 1 },
      { transform: `translate(${dx * .45}px,${dy * .6 - 40}px) rotate(-5deg)`, opacity: 1, offset: .5 },
      { transform: `translate(${dx}px,${dy}px) scale(.6)`, opacity: 0 },
    ], { duration: 800, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' })
    const timer = window.setTimeout(() => packet.remove(), 820)
    return () => { animation.cancel(); window.clearTimeout(timer); packet.remove() }
  }, [countryAdded, paused])
  return (
    <>
      <StageHeader stage={index} onGo={onGo} />
      <div className="demo-grid">
        <div>
          <section className="app-window" ref={host}>
            <div className="app-body">
              <div className="knowledge-top">
                <div className="knowledge-title">
                  <h3>{KNOWLEDGE_BASE}</h3>
                  <p>One shared knowledge base · used by the versions with IQ and without Fabric IQ</p>
                </div>
                <a className="btn primary" href={FOUNDRY_PORTAL_URL} target="_blank" rel="noopener noreferrer">
                  <Icon name="link" />Open the Foundry portal
                </a>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Knowledge source</th><th>OneLake folder</th><th>Refresh</th><th>Status</th></tr></thead>
                  <tbody>
                    {KNOWLEDGE_SOURCES.map((source) => <SourceRow key={source.source} source={source} />)}
                    {countryAdded && <SourceRow source={COUNTRY_GUIDES} added />}
                  </tbody>
                </table>
              </div>
              {countryAdded ? (
                <>
                  <div className="source-status ready" role="status">
                    <span>
                      <Icon name="check" /> <strong>Country guides is attached.</strong><br />
                      <span className="small">Confirmed by the presenter · the agent's instructions didn't change.</span>
                    </span>
                    <button type="button" className="btn" onClick={() => onEvidence('cg-sg')}>Open Singapore v2.3</button>
                  </div>
                  <div className="knowledge-agents">
                    <Badge kind="foundry">GWM assistant – with IQ</Badge> <Badge kind="foundry">GWM assistant – no Fabric IQ</Badge>
                  </div>
                </>
              ) : (
                <div className="source-status">
                  <span>
                    <strong>Singapore guidance is not attached yet.</strong><br />
                    <span className="small">
                      In the Foundry portal, add the existing source {COUNTRY_GUIDES.source} to {KNOWLEDGE_BASE}: the Published
                      folder only, already indexed.
                    </span>
                  </span>
                  <button type="button" className="btn" onClick={onAttach}>Country guides attached <Icon name="arrow" /></button>
                </div>
              )}
              <p className="small muted knowledge-note">
                This page records your confirmation; it doesn't read or change {KNOWLEDGE_BASE}. Plan B: show the scripted answer on the next step.
              </p>
            </div>
          </section>
          <div className="lesson-box">The knowledge source changes. The model, the question and the agent instructions do not.</div>
        </div>
        <ContextAside
          index={ATTACHED_STAGE} session={session} mock={mock} countryAdded={countryAdded} onSetup={() => onSetup(ATTACHED_STAGE)}
        />
      </div>
    </>
  )
}
import { useEffect, useRef } from 'react'
