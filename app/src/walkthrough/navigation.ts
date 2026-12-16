// Navigation, the primary (Next) button and keyboard shortcuts, as pure functions so they can be
// tested without a browser. The click-through's rules, adapted to live asks.
import { KNOWLEDGE_STAGE, STAGE_COUNT, agentStageIndex, stageAt } from './stages.ts'
import type { TurnPhase } from './turns.ts'

export type MapNode = 'elena' | 'thomas' | 'personal' | 'joint' | 'payment25' | 'payment62' | 'own' | 'buyer'

export interface Notice {
  text: string
  seq: number
}

export interface NavState {
  stage: number
  // The presenter confirmed that Country guides is attached to gwm-knowledge in the Foundry portal.
  countryAdded: boolean
  compare: boolean
  notes: boolean
  menu: boolean
  node: MapNode
  showOwn: boolean
  notice?: Notice
  // Increases with every notice, so a late dismissal never hides a newer one.
  noticeSeq: number
}

export type NavAction =
  | { type: 'go'; stage: number }
  | { type: 'previous' }
  | { type: 'notes' }
  | { type: 'menu'; open?: boolean }
  | { type: 'compare' }
  | { type: 'attached' }
  | { type: 'node'; node: MapNode }
  | { type: 'own'; show: boolean }
  | { type: 'notify'; text: string }
  | { type: 'dismiss'; seq: number }
  | { type: 'reset' }

export type Primary =
  | { kind: 'go'; stage: number; label: string }
  | { kind: 'ask'; label: string }
  | { kind: 'wait'; label: string }
  | { kind: 'fallback'; label: string }
  | { kind: 'attach'; label: string }
  | { kind: 'restart'; label: string }

export type KeyCommand = 'advance' | 'previous' | 'notes' | 'trace' | 'fullscreen' | 'home' | 'close-menu'

export interface KeyInput {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  // A modal panel is open: it keeps its own keys, and Esc closes it natively.
  dialogOpen: boolean
  // Focus is in a field that takes typing.
  textEntry: boolean
  menuOpen: boolean
}

export const INITIAL_NAV: NavState = {
  stage: 0, countryAdded: false, compare: false, notes: false, menu: false, node: 'elena', showOwn: false, noticeSeq: 0,
}

// Asking again in Challenge 3 needs the source the presenter attaches on the knowledge stage.
export const ATTACHED_STAGE = agentStageIndex('c3.connected')

export const NOTICES = {
  attachFirst: 'Attach Country guides in the Foundry portal and confirm it before asking again.',
  attached: "Country guides attached. The agent's instructions didn't change.",
  reset: 'Demo reset. Before the next run, remove Country guides from gwm-knowledge in the Foundry portal.',
} as const

function notify(state: NavState, text: string): NavState {
  const seq = state.noticeSeq + 1
  return { ...state, notice: { text, seq }, noticeSeq: seq }
}

function go(state: NavState, index: number): NavState {
  if (!Number.isInteger(index) || index < 0 || index >= STAGE_COUNT) return state
  if (index === ATTACHED_STAGE && !state.countryAdded) {
    return notify({ ...state, stage: KNOWLEDGE_STAGE, compare: false, menu: false }, NOTICES.attachFirst)
  }
  return { ...state, stage: index, compare: false, menu: false }
}

export function navigate(state: NavState, action: NavAction): NavState {
  switch (action.type) {
    case 'go':
      return go(state, action.stage)
    case 'previous':
      return go(state, state.stage - 1)
    case 'notes':
      return { ...state, notes: !state.notes }
    case 'menu':
      return { ...state, menu: action.open ?? !state.menu }
    case 'compare':
      return { ...state, compare: !state.compare }
    case 'attached':
      return state.countryAdded ? state : notify({ ...state, countryAdded: true }, NOTICES.attached)
    case 'node':
      return { ...state, node: action.node }
    case 'own':
      return { ...state, showOwn: action.show }
    case 'notify':
      return notify(state, action.text)
    case 'dismiss':
      return state.notice?.seq === action.seq ? { ...state, notice: undefined } : state
    case 'reset':
      return notify({ ...INITIAL_NAV, noticeSeq: state.noticeSeq }, NOTICES.reset)
  }
}

// What Next (and →, Space, Page Down) does on the current stage.
export function primaryAction(state: NavState, phase: TurnPhase): Primary {
  const stage = stageAt(state.stage)
  const next = state.stage + 1
  switch (stage.type) {
    case 'intro':
      return { kind: 'go', stage: next, label: 'Start demo' }
    case 'summary':
      return { kind: 'restart', label: 'Restart demo' }
    case 'knowledge':
      return state.countryAdded
        ? { kind: 'go', stage: next, label: 'Ask the question again' }
        : { kind: 'attach', label: 'Confirm country guides' }
    case 'map':
      return { kind: 'go', stage: next, label: 'Next: review lessons' }
    case 'agent':
      switch (phase) {
        case 'none':
          return { kind: 'ask', label: 'Ask agent' }
        case 'running':
          return { kind: 'wait', label: 'Waiting for the agent' }
        case 'blocked':
          return { kind: 'fallback', label: 'Show scripted answer' }
        case 'answered':
          return { kind: 'go', stage: next, label: stage.next }
      }
  }
}

// Presenter keys, including a clicker's Page Up and Page Down. Space always advances, so a clicker
// that sends Space never presses whichever button happens to have focus.
export function keyCommand(input: KeyInput): KeyCommand | null {
  if (input.ctrlKey || input.metaKey || input.altKey || input.dialogOpen) return null
  if (input.key === 'Escape') return input.menuOpen ? 'close-menu' : null
  if (input.textEntry) return null
  switch (input.key) {
    case 'ArrowRight':
    case 'PageDown':
    case ' ':
      return 'advance'
    case 'ArrowLeft':
    case 'PageUp':
      return 'previous'
    case 'Home':
      return 'home'
  }
  switch (input.key.toLowerCase()) {
    case 'n':
      return 'notes'
    case 't':
      return 'trace'
    case 'f':
      return 'fullscreen'
  }
  return null
}

const TYPING_INPUTS = new Set([
  'date', 'datetime-local', 'email', 'month', 'number', 'password', 'search', 'tel', 'text', 'time', 'url', 'week',
])

export interface FocusTarget {
  tagName?: string
  type?: string
  isContentEditable?: boolean
}

export function isTextEntry(target: FocusTarget | null | undefined): boolean {
  if (!target) return false
  if (target.isContentEditable) return true
  const tag = target.tagName?.toLowerCase()
  if (tag === 'textarea' || tag === 'select') return true
  return tag === 'input' && TYPING_INPUTS.has((target.type || 'text').toLowerCase())
}
