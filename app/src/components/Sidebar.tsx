import { CHAPTERS, REFERENCE_DATE_LONG } from '../walkthrough/stages.ts'
import Icon from './Icon.tsx'

interface Props {
  chapter: number
  open: boolean
  mock: boolean
  onGo: (stage: number) => void
  onRestart: () => void
}

export default function Sidebar({ chapter, open, mock, onGo, onRestart }: Props) {
  const last = CHAPTERS.length - 1
  return (
    <nav className={`sidebar ${open ? 'open' : ''}`} id="sidebar" aria-label="Demo chapters">
      <div className="nav-label">Guided walkthrough</div>
      {CHAPTERS.map((item, index) => {
        const active = index === chapter
        return (
          <button
            type="button" key={item.short} className={`nav-item ${active ? 'active' : ''}`}
            aria-current={active ? 'step' : undefined} onClick={() => onGo(item.start)}
          >
            <span className="num">{index === 0 ? <Icon name="play" /> : index === last ? <Icon name="check" /> : index}</span>
            <span><span className="label">{item.short}</span><span className="sub">{item.sub}</span></span>
          </button>
        )
      })}
      <div className="sidebar-bottom">
        <b>Woodgrove GWM</b>
        A fictional bank, for demonstration only
        <br /><br />
        Demo date<br /><strong>{REFERENCE_DATE_LONG}</strong>
        <div className="version">
          Based on demo guide v6<br />
          {mock ? 'Offline mode · scripted answers' : 'Live Foundry agents'} · Fictional data
        </div>
        <button type="button" className="btn quiet restart" onClick={onRestart}><Icon name="replay" />Restart demo</button>
      </div>
    </nav>
  )
}
