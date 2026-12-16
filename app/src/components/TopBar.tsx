import { MOCK_LABEL } from '../config.ts'
import type { Session } from '../walkthrough/ui.ts'
import Icon from './Icon.tsx'

interface Props {
  mock: boolean
  session: Session
  notes: boolean
  menu: boolean
  fullscreen: boolean
  onMenu: () => void
  onNotes: () => void
  onLibrary: () => void
  onHelp: () => void
  onFullscreen: () => void
  paused: boolean
  dark: boolean
  sound: boolean
  presenting: boolean
  onMotion: () => void
  onTheme: () => void
  onSound: () => void
  onPresent: () => void
}

function liveState(mock: boolean, session: Session): { label: string; tone: string; title: string } {
  if (mock) return { label: 'Offline mode', tone: '', title: MOCK_LABEL }
  switch (session.status) {
    case 'connecting':
      return { label: 'Signing in…', tone: '', title: 'Signing in with Microsoft Entra ID.' }
    case 'connected':
      return { label: 'Live · Foundry', tone: 'live', title: 'Answers come live from the Foundry agents.' }
    case 'error':
      return { label: 'Not connected', tone: 'error', title: session.message }
  }
}

export default function TopBar({
  mock, session, notes, menu, fullscreen, onMenu, onNotes, onLibrary, onHelp, onFullscreen,
  paused, dark, sound, presenting, onMotion, onTheme, onSound, onPresent,
}: Props) {
  const state = liveState(mock, session)
  const overflow = useRef<HTMLDetailsElement>(null)
  function moreAction(action: () => void) {
    if (overflow.current) {
      overflow.current.open = false
      overflow.current.querySelector('summary')?.focus()
    }
    action()
  }
  return (
    <header className="topbar">
      <div className="brand">
        <button
          type="button" className="btn square quiet mobile-menu" aria-label="Toggle chapter menu" aria-expanded={menu}
          aria-controls="sidebar" onClick={onMenu}
        >
          <Icon name="menu" />
        </button>
        <svg className="woodgrove-mark" viewBox="0 0 32 36" fill="none" aria-hidden="true"><path d="M3 8 10 28 16 13 22 28 29 8M10 28 16 33 22 28M9 5 16 1 23 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span className="brand-name">woodgrove</span>
        <span className="brand-divider" />
        <span className="brand-sub">Global Wealth Management · Microsoft IQ</span>
      </div>
      <div className="top-actions">
        <span className={`simulation ${state.tone}`} title={state.title} role="status">{state.label}</span>
        <button type="button" className="btn quiet" aria-pressed={notes} title="Presenter notes (N)" onClick={onNotes}>
          <Icon name="notes" /><span className="button-label">Presenter notes</span>
        </button>
        <button type="button" className="btn quiet" title="Evidence library" onClick={onLibrary}>
          <Icon name="doc" /><span className="button-label">Evidence</span>
        </button>
        <button type="button" className="btn square quiet" title="Help and keyboard shortcuts" aria-label="Help and keyboard shortcuts" onClick={onHelp}>
          <Icon name="help" />
        </button>
        <button type="button" className="btn square quiet experience-control" aria-label={sound ? 'Mute sound' : 'Enable optional sound'} title={sound ? 'Sound on' : 'Sound off'} aria-pressed={sound} onClick={onSound}><Icon name={sound ? 'sound' : 'muted'} /></button>
        <button type="button" className="btn square quiet experience-control" aria-label={paused ? 'Resume animations' : 'Pause animations'} title={paused ? 'Motion paused' : 'Pause animations'} aria-pressed={paused} onClick={onMotion}><Icon name={paused ? 'play' : 'pause'} /></button>
        <button type="button" className="btn square quiet experience-control" aria-label={dark ? 'Use light theme' : 'Use dark theme'} onClick={onTheme}><Icon name={dark ? 'sun' : 'moon'} /></button>
        <button type="button" className="btn presentation-control" aria-label={presenting ? 'Exit presentation mode' : 'Enter presentation mode'} aria-pressed={presenting} onClick={onPresent}><Icon name={presenting ? 'layout' : 'present'} /><span className="button-label">{presenting ? 'Workspace' : 'Present'}</span></button>
        <details className="tools-overflow" ref={overflow} onKeyDown={(event) => {
          if (event.key === 'Escape' && overflow.current?.open) {
            event.stopPropagation()
            overflow.current.open = false
            overflow.current.querySelector('summary')?.focus()
          }
        }}>
          <summary aria-label="More presentation controls"><Icon name="menu" /></summary>
          <div className="overflow-actions">
            <button type="button" className="btn quiet" onClick={() => moreAction(onNotes)}><Icon name="notes" />Presenter notes</button>
            <button type="button" className="btn quiet" onClick={() => moreAction(onLibrary)}><Icon name="doc" />Evidence library</button>
            <button type="button" className="btn quiet" onClick={() => moreAction(onHelp)}><Icon name="help" />Help and shortcuts</button>
            <button type="button" className="btn quiet" onClick={() => moreAction(onFullscreen)}><Icon name="full" />{fullscreen ? 'Exit full screen' : 'Full screen'}</button>
          </div>
        </details>
        <button
          type="button" className="btn square quiet fullscreen-control" title="Full screen (F)"
          aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'} onClick={onFullscreen}
        >
          <Icon name="full" />
        </button>
      </div>
    </header>
  )
}
import { useRef } from 'react'
