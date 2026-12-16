import { IQ_NAMES } from '../walkthrough/connections.ts'
import { DEPLOYMENT_NOTE, PILOT, SUMMARY_CARDS } from '../walkthrough/content.ts'
import Badge from './Badge.tsx'
import Icon from './Icon.tsx'

export default function Summary({ onQA }: { onQA: () => void }) {
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Five moments · One operating principle</div>
          <h1 id="page-title">Better context.<br />More defensible answers.</h1>
          <p className="lead">The same model and instructions. Shared knowledge, clear definitions and evidence people can check.</p>
        </div>
        <button type="button" className="btn" onClick={onQA}><Icon name="help" />Questions and answers</button>
      </div>
      <div className="summary-grid">
        {SUMMARY_CARDS.map((card, index) => (
          <section key={card.title} className="summary-card">
            <div className="summary-head"><h3>{index + 1}. {card.title}</h3><Badge kind={card.iq}>{IQ_NAMES[card.iq]}</Badge></div>
            <div className="summary-stat">{card.result}</div>
            <p>{card.text}</p>
          </section>
        ))}
      </div>
      <div className="pilot">
        <h3>A focused pilot<br /><span className="pilot-sub">One desk. One analyst team.</span></h3>
        <p><strong>Scope:</strong> {PILOT.scope}<br /><br /><strong>Measure:</strong> {PILOT.measure}</p>
      </div>
      <div className="intro-note">
        <Icon name="lock" />
        <span><strong>Keep the deployment discussion precise.</strong> {DEPLOYMENT_NOTE}</span>
      </div>
    </>
  )
}
