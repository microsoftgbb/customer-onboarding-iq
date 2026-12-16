import { COUNTRY_GUIDES, FOUNDRY_PORTAL_URL, KNOWLEDGE_BASE, KNOWLEDGE_SOURCES } from '../walkthrough/content.ts'

export default function Knowledge({ countryAdded, onAttach, onAskAgain }: { countryAdded: boolean; onAttach: () => void; onAskAgain: () => void }) {
  const sources = [...KNOWLEDGE_SOURCES, COUNTRY_GUIDES]
  return (
    <article className="page">
      <h1 className="title">Attach the Singapore guide</h1>
      <p className="lead">
        The agent said the approved source was missing instead of guessing. Add Country guides to the shared knowledge base
        {' '}<strong>{KNOWLEDGE_BASE}</strong> in the Foundry portal. The agent itself doesn't change.
      </p>

      <ul className="source-table">
        {sources.map((source) => {
          const pending = source === COUNTRY_GUIDES && !countryAdded
          return (
            <li key={source.source} className={source === COUNTRY_GUIDES ? 'added' : undefined}>
              <span className="source-name">{source.name}</span>
              <span className="source-rule">{source.rule}</span>
              <span className={`source-state ${pending ? 'pending' : 'on'}`}>{pending ? 'Not attached' : 'Attached'}</span>
            </li>
          )
        })}
      </ul>

      <div className="page-actions">
        {countryAdded
          ? <button type="button" className="btn primary" onClick={onAskAgain}>Ask the question again</button>
          : <button type="button" className="btn primary" onClick={onAttach}>Confirm Country guides is attached</button>}
      </div>

      <p className="footnote">
        <a href={FOUNDRY_PORTAL_URL} target="_blank" rel="noopener noreferrer">Open the Foundry portal</a>.
        {' '}{countryAdded
          ? 'Country guides is attached.'
          : 'Attach it there first, then confirm it here.'}
      </p>
    </article>
  )
}
