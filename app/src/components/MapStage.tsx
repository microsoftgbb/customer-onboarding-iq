import { useState } from 'react'
import { AMOUNT_DUE, AMOUNT_RECEIVED, DEFINITIONS, FINANCIALS, MAP_NODES, millions, type EvidenceId } from '../walkthrough/content.ts'
import type { GraphData } from '../walkthrough/graph.ts'
import type { MapNode } from '../walkthrough/navigation.ts'
import { agentStageIndex } from '../walkthrough/stages.ts'
import Badge from './Badge.tsx'
import { PaymentTable, Rich } from './Blocks.tsx'
import Icon, { type IconName } from './Icon.tsx'
import ContextGraph from './ContextGraph.tsx'
import StageHeader from './StageHeader.tsx'

interface Props {
  index: number
  node: MapNode
  showOwn: boolean
  onGo: (stage: number) => void
  onNode: (node: MapNode) => void
  onShowOwn: (show: boolean) => void
  onEvidence: (id: EvidenceId) => void
  onSetup: (stage: number) => void
  paused: boolean
  onInspect: () => void
}

interface AccountNode {
  id: MapNode
  x: number
  y: number
  title: string
  sub: string
  icon: IconName
}

const ACCOUNT_NODES: AccountNode[] = [
  { id: 'buyer', x: .09, y: .51, title: 'Contoso Industrial', sub: 'Group · buyer', icon: 'bank' },
  { id: 'payment25', x: .3, y: .32, title: `CHF ${millions(FINANCIALS.personal)}m`, sub: '28 Mar 2026', icon: 'account' },
  { id: 'payment62', x: .3, y: .74, title: `CHF ${millions(FINANCIALS.joint)}m`, sub: '28 Mar 2026', icon: 'account' },
  { id: 'personal', x: .54, y: .32, title: 'Personal account', sub: '100-4471', icon: 'account' },
  { id: 'joint', x: .54, y: .74, title: 'Joint account', sub: '100-5820', icon: 'account' },
  { id: 'elena', x: .85, y: .32, title: 'Elena Fischer', sub: 'Main + joint holder', icon: 'user' },
  { id: 'thomas', x: .85, y: .8, title: 'Thomas Fischer', sub: 'Main holder · joint', icon: 'user' },
  { id: 'own', x: .7, y: .1, title: `CHF ${millions(FINANCIALS.own)}m`, sub: 'Own transfer · excluded', icon: 'replay' },
]

const ACCOUNT_GRAPH: GraphData = {
  nodes: ACCOUNT_NODES,
  edges: [
    { from: 'buyer', to: 'payment25', group: 'personal' },
    { from: 'payment25', to: 'personal', group: 'personal' },
    { from: 'personal', to: 'elena', group: 'personal' },
    { from: 'buyer', to: 'payment62', group: 'joint' },
    { from: 'payment62', to: 'joint', group: 'joint' },
    { from: 'joint', to: 'elena', group: 'joint' },
    { from: 'joint', to: 'thomas', group: 'joint' },
    { from: 'personal', to: 'own', group: 'own' },
    { from: 'own', to: 'joint', group: 'own' },
  ],
}

export default function MapStage({ index, node, showOwn, onGo, onNode, onShowOwn, onEvidence, onSetup, paused, onInspect }: Props) {
  const selected = MAP_NODES[node]
  const [replay, setReplay] = useState(0)
  function select(id: MapNode) { onNode(id); onInspect() }
  return (
    <>
      <StageHeader stage={index} onGo={onGo} />
      <section className="app-window">
        <div className="app-body">
          <div className="knowledge-top">
            <div className="knowledge-title">
              <h3>The account relationship that changed the answer</h3>
              <p>GwmData / GWM Client Map · Select a client, account or payment to follow its relationships.</p>
            </div>
            <Badge kind="fabric">The demo data · read-only</Badge>
          </div>
          <div className="map-area">
            <ContextGraph data={ACCOUNT_GRAPH} label="Interactive map of Elena's accounts and payments"
              className="account-graph" paused={paused} selected={node} replay={replay}>
              {ACCOUNT_NODES.map(point => (
                <button type="button" key={point.id} data-node={point.id}
                  className={`account-node ${point.id === 'own' ? 'excluded' : ''}`}
                  style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
                  aria-label={MAP_NODES[point.id].title} aria-pressed={node === point.id} onClick={() => select(point.id)}>
                  <Icon name={point.icon} /><span><strong>{point.title}</strong><small>{point.sub}</small></span>
                </button>
              ))}
            </ContextGraph>
          </div>
          <div className="graph-controls"><span>Main and joint holdings count. Own transfers do not.</span>
            <button type="button" className="btn" onClick={() => { select('joint'); setReplay(value => value + 1) }}>
              <Icon name="play" />Replay the joint-account link
            </button>
          </div>
          <div className="map-inspector">
            <div className="inspect-card" aria-live="polite">
              <div className="eyebrow fabric">Selected entity</div>
              <h3>{selected.title}</h3>
              <p>{selected.body}</p>
              <button type="button" className="source-link" onClick={() => onEvidence(selected.evidence)}>
                <Icon name="doc" />Open supporting evidence
              </button>
            </div>
            <div className="white-card definitions">
              {DEFINITIONS.map((definition) => (
                <div key={definition.rule} className="definition"><b>{definition.name}</b><Rich text={definition.text} /></div>
              ))}
            </div>
          </div>
          <div className="metric-row">
            <div className="metric"><span>Due under the agreement</span><b>CHF {millions(AMOUNT_DUE)}m</b></div>
            <div className="metric green"><span>Money from outside received</span><b>CHF {millions(AMOUNT_RECEIVED)}m</b></div>
            <div className="metric"><span>Held back to March 2027</span><b>CHF {millions(FINANCIALS.holdback)}m</b></div>
          </div>
          <label className="check-line">
            <input type="checkbox" checked={showOwn} onChange={(event) => onShowOwn(event.target.checked)} />
            Show the excluded CHF 2.0m own transfer in the payment table
          </label>
          <PaymentTable includeOwn={showOwn} />
          <div className="answer-actions">
            <button type="button" className="btn" onClick={() => onEvidence('spa')}><Icon name="doc" />How CHF 31.2m is calculated</button>
            <button type="button" className="btn" onClick={() => onSetup(agentStageIndex('c4.fabric'))}><Icon name="settings" />Data bindings</button>
          </div>
        </div>
      </section>
      <div className="lesson-box teal">Nothing was missing from the bank. The agent was missing the relationship and its meaning.</div>
    </>
  )
}
