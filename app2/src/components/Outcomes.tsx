import { PILOT, SUMMARY_CARDS } from '../walkthrough/content.ts'

export default function Outcomes({ onQA, onRestart }: { onQA: () => void; onRestart: () => void }) {
  return (
    <article className="page">
      <h1 className="title">Better context, more defensible answers</h1>
      <p className="lead">The same model and instructions throughout. What changed was the context the agent could use.</p>

      <ol className="outcomes">
        {SUMMARY_CARDS.map((card) => (
          <li key={card.title}>
            <span className="outcome-topic">{card.title}</span>
            <span className="outcome-result">{card.result}</span>
            <span className="outcome-text">{card.text}</span>
          </li>
        ))}
      </ol>

      <h2 className="section-title">A focused pilot</h2>
      <p>{PILOT.scope}</p>
      <p className="muted">{PILOT.measure}</p>

      <p className="footnote answer-tools">
        <button type="button" className="link-button" onClick={onQA}>Questions and answers</button>
        <button type="button" className="link-button" onClick={onRestart}>Restart the demo</button>
      </p>
    </article>
  )
}
