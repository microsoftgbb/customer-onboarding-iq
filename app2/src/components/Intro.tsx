import { IQ_TILES } from '../walkthrough/content.ts'
import { CHAPTERS } from '../walkthrough/stages.ts'

export default function Intro({ mock, onGo }: { mock: boolean; onGo: (stage: number) => void }) {
  const chapters = CHAPTERS.slice(1, 6)
  return (
    <article className="intro">
      <h1 className="title">Elena Fischer's annual review</h1>
      <p className="lead">
        Elena sold Fabrikam Robotics in March and moves to Singapore on 1 December. Follow her advisors through five
        moments, and see how the same agent answers once it has the right context.
      </p>

      <ol className="chapter-list">
        {chapters.map((chapter) => (
          <li key={chapter.title}>
            <button type="button" onClick={() => onGo(chapter.start)}>
              <span className="chapter-name">{chapter.short}</span>
              <span className="chapter-sub">{chapter.sub}</span>
            </button>
          </li>
        ))}
      </ol>

      <h2 className="section-title">Where the context comes from</h2>
      <dl className="iq-list">
        {IQ_TILES.map((tile) => (
          <div key={tile.key} className={`iq iq-${tile.key}`}>
            <dt>{tile.title}</dt>
            <dd>{tile.text}</dd>
          </div>
        ))}
      </dl>

      <p className="footnote">
        {mock
          ? 'Offline mode: answers are the scripted ones from the demo guide.'
          : 'Every answer comes live from one Foundry agent in three versions, with the same model, instructions and question. Only the context differs.'}
      </p>

      <div className="page-actions">
        <button type="button" className="btn primary" onClick={() => onGo(chapters[0].start)}>Start with {chapters[0].short.toLowerCase()}</button>
      </div>
    </article>
  )
}
