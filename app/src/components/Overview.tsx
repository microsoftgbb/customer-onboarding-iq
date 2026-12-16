import { useMemo } from 'react'
import { IQ_TILES, TIMELINE, type EvidenceId } from '../walkthrough/content.ts'
import { useCompactGraph } from '../walkthrough/experience.ts'
import { CHAPTERS } from '../walkthrough/stages.ts'
import ContextGraph from './ContextGraph.tsx'
import Icon, { type IconName } from './Icon.tsx'

interface Props {
  mock: boolean
  notes: boolean
  onStart: () => void
  onHelp: () => void
  onNotes: () => void
  paused: boolean
  onGo: (stage: number) => void
  onEvidence: (id: EvidenceId) => void
}

const POSITIONS = [
  [.14, .3, .25, .12], [.43, .12, .74, .3], [.8, .27, .25, .48],
  [.82, .7, .74, .66], [.39, .83, .25, .84],
] as const
const CHAPTER_ICONS: IconName[] = ['mail', 'book', 'globe', 'graph', 'shield']
const TOOL_ICONS: Record<string, IconName> = { work: 'mail', foundry: 'book', fabric: 'graph', web: 'globe' }
const TOOL_EVIDENCE: Record<string, EvidenceId> = {
  work: 'mail-agreement', foundry: 'cdg-v40', fabric: 'receipts', web: 'public-context',
}

export default function Overview({ mock, notes, onStart, onHelp, onNotes, paused, onGo, onEvidence }: Props) {
  const compact = useCompactGraph()
  const data = useMemo(() => {
    const nodes = CHAPTERS.slice(1, 6).map((chapter, index) => ({
      id: String(chapter.start),
      x: POSITIONS[index][compact ? 2 : 0],
      y: POSITIONS[index][compact ? 3 : 1],
    }))
    return { nodes, edges: nodes.slice(0, -1).map((node, index) => ({ from: node.id, to: nodes[index + 1].id })) }
  }, [compact])
  return (
    <>
      <div className="client-banner">
        <div className="profile"><span className="avatar">EF</span><div><strong>Elena Fischer</strong><p>Annual review · Zurich → Singapore</p></div></div>
        <span>Demo date · 11 Nov 2026</span>
      </div>
      <section className="play-hero">
        <div className="play-intro">
          <h1 id="page-title">See the whole <span>client story.</span></h1>
          <p>Five chapters. Four kinds of intelligence. Step into Elena&apos;s review and discover what changes when the context comes together.</p>
          <div className="hero-action">
            <button type="button" className="btn primary large" onClick={onStart}>Begin the review <Icon name="arrow" /></button>
            <button type="button" className="btn quiet" onClick={onHelp}>How to present <Icon name="help" /></button>
          </div>
          <div className="play-hint"><Icon name="shield" />Explore the story. People make every decision.</div>
        </div>
        <section className="world-shell" aria-label="The five-chapter review journey">
          <div className="world-hud"><span>The review journey</span><span>Choose any chapter</span></div>
          <ContextGraph data={data} label="Interactive chapter journey" paused={paused} className="journey-graph">
            {data.nodes.map((node, index) => (
              <button type="button" key={node.id} className="mission-node"
                data-iq={CHAPTERS[index + 1].kind === 'wealth' ? 'fabric' : CHAPTERS[index + 1].iq[0]}
                style={{ left: `${node.x * 100}%`, top: `${node.y * 100}%` }}
                onClick={() => onGo(Number(node.id))} aria-label={`Explore chapter ${index + 1}: ${CHAPTERS[index + 1].short}`}>
                <span className="mission-platform"><Icon name={CHAPTER_ICONS[index]} /><span>{String(index + 1).padStart(2, '0')}</span></span>
                <strong>{CHAPTERS[index + 1].short}</strong><small>{CHAPTERS[index + 1].sub}</small>
              </button>
            ))}
            <button type="button" className="client-core" style={{ left: compact ? '73%' : '46%', top: compact ? '87%' : '49%' }}
              onClick={() => onEvidence('case-basic')}>
              <span>EF</span><strong>Elena Fischer</strong><small>The client at the centre</small>
            </button>
          </ContextGraph>
        </section>
      </section>
      <div className="inventory-heading"><h2>Your context toolkit</h2><span>Inspect a source. See what each IQ brings.</span></div>
      <div className="context-inventory">
        {IQ_TILES.map(tile => (
          <button type="button" key={tile.key} className="inventory-tool" data-iq={tile.key} onClick={() => onEvidence(TOOL_EVIDENCE[tile.key])}>
            <Icon name={TOOL_ICONS[tile.key]} /><span><strong>{tile.title}</strong><small>{tile.text}</small></span><Icon name="arrow" />
          </button>
        ))}
      </div>
      <div className="intro-note">
        <Icon name="shield" />
        {mock
          ? <span><strong>Offline mode.</strong> Scripted answers from the demo guide, not live agents. All clients, documents and bank policies are fictional.</span>
          : <span><strong>Live agents, fictional data.</strong> Answers come from Foundry agents, with your own access. Scripted answers are always explicitly labelled.</span>}
      </div>
      <details className="client-story">
        <summary>Elena&apos;s story and timeline</summary>
        <div className="timeline">{TIMELINE.map(entry => (
          <div key={entry.date} className="timeline-row"><time className={entry.now ? 'now' : undefined}>{entry.date}</time><div>{entry.text}</div></div>
        ))}</div>
      </details>
      <div className="intro-actions"><button type="button" className="btn quiet" aria-pressed={notes} onClick={onNotes}><Icon name="notes" />Presenter notes</button></div>
    </>
  )
}
