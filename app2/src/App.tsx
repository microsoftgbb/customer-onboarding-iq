import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react'
import Accounts from './components/Accounts.tsx'
import AgentView, { type AgentHandlers } from './components/AgentView.tsx'
import Dialog from './components/Dialog.tsx'
import Intro from './components/Intro.tsx'
import Knowledge from './components/Knowledge.tsx'
import Outcomes from './components/Outcomes.tsx'
import Panel from './components/Panels.tsx'
import { APP_CONFIG } from './config.ts'
import { AGENT_STEPS } from './live/steps.ts'
import type { StepId } from './live/types.ts'
import { connect } from './walkthrough/connection.ts'
import { shownAnswer, type Shown } from './walkthrough/display.ts'
import { INITIAL_NAV, isTextEntry, keyCommand, navigate, primaryAction } from './walkthrough/navigation.ts'
import { CHAPTERS, STAGE_COUNT, chapterAt, isAgentStage, stageAt } from './walkthrough/stages.ts'
import { runningToken, turnPhase, turnsReducer } from './walkthrough/turns.ts'
import { messageOf, type DialogEntry, type Session } from './walkthrough/ui.ts'
import './app.css'

const MOCK = APP_CONFIG.mock
const clock = () => Date.now()

function sessionLabel(session: Session): string {
  if (MOCK) return 'Offline, scripted answers'
  switch (session.status) {
    case 'connecting':
      return 'Signing in'
    case 'connected':
      return session.identity.fullName || 'Signed in'
    case 'error':
      return 'Not signed in'
  }
}

export default function App() {
  const [nav, dispatch] = useReducer(navigate, INITIAL_NAV)
  const [turns, dispatchTurn] = useReducer(turnsReducer, {})
  const [dialogs, setDialogs] = useState<DialogEntry[]>([])
  const [session, setSession] = useState<Session>({ status: 'connecting' })
  const controllers = useRef(new Map<StepId, AbortController>())
  const tokens = useRef(0)
  const mainRef = useRef<HTMLElement>(null)

  const stage = stageAt(nav.stage)
  const chapter = chapterAt(nav.stage)
  const phase = turnPhase(isAgentStage(stage) ? turns[stage.step] : undefined)
  const primary = primaryAction(nav, phase)

  useEffect(() => {
    let active = true
    connect().then(
      ({ identity, client }) => { if (active) setSession({ status: 'connected', identity, mode: client.mode }) },
      (error: unknown) => { if (active) setSession({ status: 'error', message: messageOf(error, 'Sign-in failed.') }) },
    )
    return () => { active = false }
  }, [])

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
    mainRef.current?.focus({ preventScroll: true })
  }, [nav.stage])

  useEffect(() => {
    const notice = nav.notice
    if (!notice) return undefined
    const timer = window.setTimeout(() => dispatch({ type: 'dismiss', seq: notice.seq }), 6000)
    return () => window.clearTimeout(timer)
  }, [nav.notice])

  useEffect(() => {
    const pending = controllers.current
    return () => {
      for (const controller of pending.values()) controller.abort()
    }
  }, [])

  const openDialog = (entry: DialogEntry) => setDialogs((stack) => [...stack, entry])
  const closeDialogs = () => setDialogs([])

  function ask(step: StepId) {
    controllers.current.get(step)?.abort()
    const controller = new AbortController()
    controllers.current.set(step, controller)
    tokens.current += 1
    const token = tokens.current
    const startedAt = clock()
    dispatchTurn({ type: 'start', step, token, at: startedAt })
    void (async () => {
      try {
        const { identity, client } = await connect()
        setSession((current) => (current.status === 'connected' ? current : { status: 'connected', identity, mode: client.mode }))
        const result = await client.ask(AGENT_STEPS[step], controller.signal, (call) => {
          if (!controller.signal.aborted) dispatchTurn({ type: 'tool', step, token, call })
        })
        if (!controller.signal.aborted) dispatchTurn({ type: 'finish', step, token, result })
      } catch (error) {
        if (!controller.signal.aborted) dispatchTurn({ type: 'fail', step, token, message: messageOf(error, 'The request failed.'), at: clock() })
      } finally {
        if (controllers.current.get(step) === controller) controllers.current.delete(step)
      }
    })()
  }

  function stop(step: StepId) {
    const token = runningToken(turns[step])
    controllers.current.get(step)?.abort()
    controllers.current.delete(step)
    if (token !== undefined) dispatchTurn({ type: 'stop', step, token })
  }

  function openTrace(step: StepId) {
    const shown = shownAnswer(step, turns[step])
    if (!shown) {
      dispatch({ type: 'notify', text: 'Ask the agent first to see how it answered.' })
      return
    }
    openDialog({ kind: 'trace', step, steps: shown.reply.steps, scripted: shown.scripted, responseId: shown.responseId, tools: shown.tools })
  }

  function openMarker(step: StepId, shown: Shown, marker: string, section?: string) {
    const line = shown.reply.sources.find((source) => source.id === marker)
    openDialog({ kind: 'marker', step, marker, section, line, scripted: shown.scripted })
  }

  function resetDemo() {
    for (const controller of controllers.current.values()) controller.abort()
    controllers.current.clear()
    dispatchTurn({ type: 'reset' })
    dispatch({ type: 'reset' })
    closeDialogs()
  }

  function advance() {
    switch (primary.kind) {
      case 'go':
        dispatch({ type: 'go', stage: primary.stage })
        break
      case 'ask':
        if (isAgentStage(stage)) ask(stage.step)
        break
      case 'fallback':
        if (isAgentStage(stage)) dispatchTurn({ type: 'fallback', step: stage.step, show: true })
        break
      case 'attach':
        openDialog({ kind: 'attach' })
        break
      case 'restart':
        openDialog({ kind: 'reset' })
        break
      case 'wait':
        break
    }
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const command = keyCommand({
      key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, dialogOpen: dialogs.length > 0,
      textEntry: isTextEntry(event.target instanceof HTMLElement ? event.target : null), menuOpen: false,
    })
    if (!command) return
    if (command === 'advance' || command === 'previous' || command === 'home' || command === 'trace') event.preventDefault()
    if (event.repeat) return
    if (command === 'advance') advance()
    else if (command === 'previous') dispatch({ type: 'previous' })
    else if (command === 'home') dispatch({ type: 'go', stage: 0 })
    else if (command === 'trace' && isAgentStage(stage)) openTrace(stage.step)
  })

  useEffect(() => {
    const down = (event: KeyboardEvent) => onKeyDown(event)
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  const go = (index: number) => dispatch({ type: 'go', stage: index })
  const handlers: AgentHandlers = {
    onGo: go,
    onAsk: ask,
    onStop: stop,
    onFallback: (step, show) => dispatchTurn({ type: 'fallback', step, show }),
    onMarker: openMarker,
    onTrace: openTrace,
    onSetup: (index) => openDialog({ kind: 'setup', stage: index }),
  }

  let content
  switch (stage.type) {
    case 'intro':
      content = <Intro mock={MOCK} onGo={go} />
      break
    case 'knowledge':
      content = (
        <Knowledge
          countryAdded={nav.countryAdded} onAttach={() => openDialog({ kind: 'attach' })} onAskAgain={() => go(nav.stage + 1)}
        />
      )
      break
    case 'map':
      content = <Accounts />
      break
    case 'summary':
      content = <Outcomes onQA={() => openDialog({ kind: 'qa' })} onRestart={() => openDialog({ kind: 'reset' })} />
      break
    case 'agent':
      content = <AgentView index={nav.stage} stage={stage} turns={turns} countryAdded={nav.countryAdded} {...handlers} />
      break
  }

  const top = dialogs.at(-1)
  const progress = ((nav.stage + 1) / STAGE_COUNT) * 100
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <header className="masthead">
        <button type="button" className="brand" onClick={() => go(0)}>
          <span className="brand-name">Woodgrove</span>
          <span className="brand-sub">Elena Fischer, annual review</span>
        </button>
        <div className="masthead-tools">
          <button type="button" className="link-button" onClick={() => openDialog({ kind: 'library' })}>Documents</button>
          <span className={`session ${MOCK ? '' : session.status}`} title={session.status === 'error' ? session.message : undefined}>
            <span className="session-dot" aria-hidden="true" />{sessionLabel(session)}
          </span>
        </div>
      </header>
      <nav className="chapters" aria-label="Chapters">
        {CHAPTERS.map((item, index) => (
          <button
            type="button" key={item.title} className="chapter-tab" aria-current={index === stage.chapter ? 'step' : undefined}
            onClick={() => go(item.start)}
          >
            {item.short}
          </button>
        ))}
      </nav>
      <div className="progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
      <main className="main" id="main" ref={mainRef} tabIndex={-1}>
        <div className={`column ${stage.type === 'agent' ? 'wide' : ''}`}>{content}</div>
      </main>
      <Dialog stack={dialogs} onClose={closeDialogs} onBack={() => setDialogs((stack) => stack.slice(0, -1))}>
        {top && (
          <Panel
            entry={top} onOpen={openDialog} onClose={closeDialogs} onReset={resetDemo}
            onAttached={() => {
              dispatch({ type: 'attached' })
              closeDialogs()
            }}
          />
        )}
      </Dialog>
      <div className={`toast ${nav.notice ? 'visible' : ''}`} role="status" aria-live="polite">{nav.notice?.text}</div>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{`${chapter.title}. ${stage.label}.`}</div>
    </div>
  )
}
