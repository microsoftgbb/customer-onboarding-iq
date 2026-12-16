import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react'
import AgentStage, { type AgentHandlers } from './components/AgentStage.tsx'
import Dialog from './components/Dialog.tsx'
import Footer from './components/Footer.tsx'
import KnowledgeStage from './components/KnowledgeStage.tsx'
import MapStage from './components/MapStage.tsx'
import Overview from './components/Overview.tsx'
import Panel from './components/Panels.tsx'
import Sidebar from './components/Sidebar.tsx'
import Summary from './components/Summary.tsx'
import SceneMotion from './components/SceneMotion.tsx'
import ContextReveal from './components/ContextReveal.tsx'
import TopBar from './components/TopBar.tsx'
import { APP_CONFIG } from './config.ts'
import { AGENT_STEPS } from './live/steps.ts'
import type { StepId } from './live/types.ts'
import { connect } from './walkthrough/connection.ts'
import type { EvidenceId } from './walkthrough/content.ts'
import { shownAnswer, type Shown } from './walkthrough/display.ts'
import { useExperience } from './walkthrough/experience.ts'
import { INITIAL_NAV, isTextEntry, keyCommand, navigate, primaryAction, type KeyCommand } from './walkthrough/navigation.ts'
import { chapterAt, isAgentStage, stageAt } from './walkthrough/stages.ts'
import { isRunning, runningToken, turnPhase, turnsReducer } from './walkthrough/turns.ts'
import { messageOf, type DialogEntry, type Session } from './walkthrough/ui.ts'
import './App.css'
import './experience.css'

const MOCK = APP_CONFIG.mock
// Event handlers and timers read the time through this, never render.
const clock = () => Date.now()

export default function App() {
  const experience = useExperience()
  const [nav, dispatch] = useReducer(navigate, INITIAL_NAV)
  const [turns, dispatchTurn] = useReducer(turnsReducer, {})
  const [dialogs, setDialogs] = useState<DialogEntry[]>([])
  const [session, setSession] = useState<Session>({ status: 'connecting' })
  const [now, setNow] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const controllers = useRef(new Map<StepId, AbortController>())
  const tokens = useRef(0)
  const mainRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  const stage = stageAt(nav.stage)
  const chapter = chapterAt(nav.stage)
  const phase = turnPhase(isAgentStage(stage) ? turns[stage.step] : undefined)
  const displayed = isAgentStage(stage) ? shownAnswer(stage.step, turns[stage.step]) : undefined
  const primary = primaryAction(nav, phase)
  const running = isRunning(turns)

  // Sign in once at start, so the context aside can name the presenter before the first question.
  useEffect(() => {
    let active = true
    connect().then(
      ({ identity, client }) => { if (active) setSession({ status: 'connected', identity, mode: client.mode }) },
      (error: unknown) => { if (active) setSession({ status: 'error', message: messageOf(error, 'Sign-in failed.') }) },
    )
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!running) return undefined
    const timer = window.setInterval(() => setNow(clock()), 250)
    return () => window.clearInterval(timer)
  }, [running])

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
    stageRef.current?.focus({ preventScroll: true })
  }, [nav.stage])

  useEffect(() => {
    const notice = nav.notice
    if (!notice) return undefined
    const timer = window.setTimeout(() => dispatch({ type: 'dismiss', seq: notice.seq }), 6500)
    return () => window.clearTimeout(timer)
  }, [nav.notice])

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  useEffect(() => {
    const pending = controllers.current
    return () => {
      for (const controller of pending.values()) controller.abort()
    }
  }, [])

  function openDialog(entry: DialogEntry) {
    setDialogs((stack) => [...stack, entry])
  }

  function closeDialogs() {
    setDialogs([])
  }

  function ask(step: StepId) {
    controllers.current.get(step)?.abort()
    const controller = new AbortController()
    controllers.current.set(step, controller)
    tokens.current += 1
    const token = tokens.current
    const startedAt = clock()
    setNow(startedAt)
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
      dispatch({ type: 'notify', text: 'Ask the agent first to see the steps it reports.' })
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

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
      else dispatch({ type: 'notify', text: "Full screen isn't available here. Use the browser's full-screen control instead." })
    } catch (error) {
      dispatch({
        type: 'notify',
        text: `Full screen could not start: ${messageOf(error, 'blocked')}. Use the browser's full-screen control instead.`,
      })
    }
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

  function run(command: KeyCommand) {
    switch (command) {
      case 'advance':
        advance()
        break
      case 'previous':
        dispatch({ type: 'previous' })
        break
      case 'notes':
        dispatch({ type: 'notes' })
        break
      case 'trace':
        if (isAgentStage(stage)) openTrace(stage.step)
        break
      case 'fullscreen':
        void toggleFullscreen()
        break
      case 'home':
        dispatch({ type: 'go', stage: 0 })
        break
      case 'close-menu':
        dispatch({ type: 'menu', open: false })
        break
    }
  }

  function commandFor(event: KeyboardEvent): KeyCommand | null {
    return keyCommand({
      key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, dialogOpen: dialogs.length > 0,
      textEntry: isTextEntry(event.target instanceof HTMLElement ? event.target : null), menuOpen: nav.menu,
    })
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const command = commandFor(event)
    if (!command) return
    event.preventDefault()
    // A held key would otherwise fire several live asks.
    if (!event.repeat) run(command)
  })

  // Some browsers press a focused button when Space is released, so Space's release is swallowed too.
  const onKeyUp = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === ' ' && commandFor(event) === 'advance') event.preventDefault()
  })

  useEffect(() => {
    const down = (event: KeyboardEvent) => onKeyDown(event)
    const up = (event: KeyboardEvent) => onKeyUp(event)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const go = (index: number) => { experience.cue(); dispatch({ type: 'go', stage: index }) }
  const openSetup = (index: number) => openDialog({ kind: 'setup', stage: index })
  const openEvidence = (id: EvidenceId) => openDialog({ kind: 'evidence', id })
  const handlers: AgentHandlers = {
    onGo: go,
    onAsk: ask,
    onStop: stop,
    onFallback: (step, show) => dispatchTurn({ type: 'fallback', step, show }),
    onCompare: () => dispatch({ type: 'compare' }),
    onMarker: openMarker,
    onTrace: openTrace,
    onSetup: openSetup,
  }

  let content
  switch (stage.type) {
    case 'intro':
      content = (
        <Overview
          mock={MOCK} notes={nav.notes} onStart={() => go(1)} onHelp={() => openDialog({ kind: 'help' })}
          onNotes={() => dispatch({ type: 'notes' })}
          paused={experience.paused} onGo={go} onEvidence={openEvidence}
        />
      )
      break
    case 'knowledge':
      content = (
        <KnowledgeStage
          index={nav.stage} countryAdded={nav.countryAdded} session={session} mock={MOCK} onGo={go}
          onAttach={() => openDialog({ kind: 'attach' })} onEvidence={openEvidence} onSetup={openSetup}
          paused={experience.paused}
        />
      )
      break
    case 'map':
      content = (
        <MapStage
          index={nav.stage} node={nav.node} showOwn={nav.showOwn} onGo={go} onNode={(node) => dispatch({ type: 'node', node })}
          onShowOwn={(show) => dispatch({ type: 'own', show })} onEvidence={openEvidence} onSetup={openSetup}
          paused={experience.paused} onInspect={() => experience.cue('inspect')}
        />
      )
      break
    case 'summary':
      content = <Summary onQA={() => openDialog({ kind: 'qa' })} />
      break
    case 'agent':
      content = (
        <AgentStage
          index={nav.stage} stage={stage} turns={turns} now={now} session={session} mock={MOCK} compare={nav.compare}
          countryAdded={nav.countryAdded} {...handlers}
        />
      )
      break
  }

  const top = dialogs.at(-1)
  return (
    <div className={`app-shell ${experience.presenting ? 'presentation' : ''} ${experience.paused ? 'motion-paused' : ''}`}>
      <a className="skip" href="#stage">Skip to demo</a>
      <TopBar
        mock={MOCK} session={session} notes={nav.notes} menu={nav.menu} fullscreen={fullscreen}
        onMenu={() => dispatch({ type: 'menu' })} onNotes={() => dispatch({ type: 'notes' })}
        onLibrary={() => openDialog({ kind: 'library' })} onHelp={() => openDialog({ kind: 'help' })}
        onFullscreen={() => void toggleFullscreen()}
        paused={experience.paused} dark={experience.dark} sound={experience.sound} presenting={experience.presenting}
        onMotion={experience.toggleMotion} onTheme={experience.toggleTheme}
        onSound={() => void experience.toggleSound()} onPresent={experience.togglePresentation}
      />
      <SceneMotion key={nav.stage} stage={nav.stage} paused={experience.paused || dialogs.length > 0} />
      {displayed && <ContextReveal key={`${nav.stage}:${displayed.responseId ?? 'scripted'}`}
        shown={displayed} paused={experience.paused} onCue={() => experience.cue('inspect')} />}
      <div className="workspace">
        <Sidebar chapter={stage.chapter} open={nav.menu} mock={MOCK} onGo={go} onRestart={() => openDialog({ kind: 'reset' })} />
        <main className="main" id="main" ref={mainRef}>
          <div className="stage" id="stage" tabIndex={-1} ref={stageRef}>{content}</div>
        </main>
      </div>
      <Footer
        stage={nav.stage} notes={nav.notes} mock={MOCK} primary={primary} onPrevious={() => dispatch({ type: 'previous' })}
        onAdvance={advance}
      />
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
      <div className={`toast ${nav.notice || experience.warning ? 'visible' : ''}`} role="status" aria-live="polite">{nav.notice?.text || experience.warning}</div>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{`${chapter.title}. ${stage.label}.`}</div>
    </div>
  )
}
