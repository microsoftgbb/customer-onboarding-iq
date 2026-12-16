import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ATTACHED_STAGE, INITIAL_NAV, NOTICES, isTextEntry, keyCommand, navigate, primaryAction, type KeyInput, type NavAction, type NavState,
} from '../src/walkthrough/navigation.ts'
import { KNOWLEDGE_STAGE } from '../src/walkthrough/stages.ts'

const run = (actions: NavAction[], state: NavState = INITIAL_NAV) => actions.reduce(navigate, state)
const at = (stage: number, changes: Partial<NavState> = {}): NavState => ({ ...INITIAL_NAV, stage, ...changes })
const key = (value: string, changes: Partial<KeyInput> = {}) =>
  keyCommand({ key: value, dialogOpen: false, textEntry: false, menuOpen: false, ...changes })

test('go moves only to existing stages and closes the comparison and the menu', () => {
  const state = run([{ type: 'compare' }, { type: 'menu' }, { type: 'go', stage: 4 }])
  assert.equal(state.stage, 4)
  assert.equal(state.compare, false)
  assert.equal(state.menu, false)
  for (const stage of [-1, 16, 2.5, Number.NaN]) assert.equal(navigate(state, { type: 'go', stage }), state)
})

test('previous stops at the overview', () => {
  assert.equal(run([{ type: 'previous' }]).stage, 0)
  assert.equal(run([{ type: 'go', stage: 3 }, { type: 'previous' }]).stage, 2)
})

test('asking again in Challenge 3 needs the presenter to confirm the attached source', () => {
  assert.equal(ATTACHED_STAGE, 8)
  const blocked = run([{ type: 'go', stage: ATTACHED_STAGE }])
  assert.equal(blocked.stage, KNOWLEDGE_STAGE)
  assert.equal(blocked.notice?.text, NOTICES.attachFirst)
  const attached = run([{ type: 'go', stage: KNOWLEDGE_STAGE }, { type: 'attached' }, { type: 'go', stage: ATTACHED_STAGE }])
  assert.equal(attached.stage, ATTACHED_STAGE)
  assert.equal(attached.countryAdded, true)
  // The attachment is a real portal change, so going back keeps the confirmation.
  assert.equal(navigate(attached, { type: 'go', stage: 5 }).countryAdded, true)
  assert.equal(navigate(attached, { type: 'attached' }), attached)
})

test('restart returns to the overview and clears the confirmation, notes and map state', () => {
  const state = run([
    { type: 'notes' }, { type: 'go', stage: KNOWLEDGE_STAGE }, { type: 'attached' }, { type: 'node', node: 'joint' },
    { type: 'own', show: true }, { type: 'reset' },
  ])
  assert.deepEqual(
    { stage: state.stage, countryAdded: state.countryAdded, notes: state.notes, node: state.node, showOwn: state.showOwn },
    { stage: 0, countryAdded: false, notes: false, node: 'elena', showOwn: false },
  )
  assert.equal(state.notice?.text, NOTICES.reset)
})

test('a dismissal clears only the notice it was set for', () => {
  const first = navigate(INITIAL_NAV, { type: 'notify', text: 'One' })
  const second = navigate(first, { type: 'notify', text: 'Two' })
  assert.ok(second.notice && first.notice && second.notice.seq > first.notice.seq)
  assert.equal(navigate(second, { type: 'dismiss', seq: first.notice.seq }), second)
  assert.equal(navigate(second, { type: 'dismiss', seq: second.notice.seq }).notice, undefined)
  const reset = navigate(second, { type: 'reset' })
  assert.ok(reset.notice && reset.notice.seq > second.notice.seq)
})

test('toggles flip notes, the menu and the comparison; the map keeps its selection', () => {
  assert.equal(run([{ type: 'notes' }]).notes, true)
  assert.equal(run([{ type: 'notes' }, { type: 'notes' }]).notes, false)
  assert.equal(run([{ type: 'menu' }]).menu, true)
  assert.equal(run([{ type: 'menu' }, { type: 'menu', open: false }]).menu, false)
  assert.equal(run([{ type: 'compare' }]).compare, true)
  assert.equal(run([{ type: 'node', node: 'payment62' }]).node, 'payment62')
  assert.equal(run([{ type: 'own', show: true }]).showOwn, true)
})

test('the primary button follows the stage and the state of its answer', () => {
  assert.deepEqual(primaryAction(at(0), 'none'), { kind: 'go', stage: 1, label: 'Start demo' })
  assert.deepEqual(primaryAction(at(1), 'none'), { kind: 'ask', label: 'Ask agent' })
  assert.equal(primaryAction(at(1), 'running').kind, 'wait')
  assert.deepEqual(primaryAction(at(1), 'blocked'), { kind: 'fallback', label: 'Show scripted answer' })
  assert.deepEqual(primaryAction(at(1), 'answered'), { kind: 'go', stage: 2, label: 'Connect Work IQ' })
  assert.deepEqual(primaryAction(at(11), 'answered'), { kind: 'go', stage: 12, label: 'Explore the account map' })
  assert.equal(primaryAction(at(KNOWLEDGE_STAGE), 'none').kind, 'attach')
  assert.deepEqual(
    primaryAction(at(KNOWLEDGE_STAGE, { countryAdded: true }), 'none'),
    { kind: 'go', stage: ATTACHED_STAGE, label: 'Ask the question again' },
  )
  assert.deepEqual(primaryAction(at(12), 'none'), { kind: 'go', stage: 13, label: 'Next: review lessons' })
  assert.deepEqual(primaryAction(at(15), 'none'), { kind: 'restart', label: 'Restart demo' })
})

test('presenter and clicker keys map to commands', () => {
  for (const value of ['ArrowRight', 'PageDown', ' ']) assert.equal(key(value), 'advance', value)
  for (const value of ['ArrowLeft', 'PageUp']) assert.equal(key(value), 'previous', value)
  assert.equal(key('n'), 'notes')
  assert.equal(key('N'), 'notes')
  assert.equal(key('t'), 'trace')
  assert.equal(key('F'), 'fullscreen')
  assert.equal(key('Home'), 'home')
  assert.equal(key('Escape'), null)
  assert.equal(key('Escape', { menuOpen: true }), 'close-menu')
  for (const value of ['Enter', 'Tab', 'x', 'ArrowDown']) assert.equal(key(value), null, value)
})

test('modifiers, open panels and typing fields keep their own keys', () => {
  assert.equal(key('ArrowRight', { ctrlKey: true }), null)
  assert.equal(key('f', { metaKey: true }), null)
  assert.equal(key('n', { altKey: true }), null)
  assert.equal(key(' ', { dialogOpen: true }), null)
  assert.equal(key('Escape', { dialogOpen: true, menuOpen: true }), null)
  assert.equal(key(' ', { textEntry: true }), null)
  assert.equal(key('Escape', { textEntry: true, menuOpen: true }), 'close-menu')
})

test('Space advances on buttons and checkboxes: only typing fields are text entry', () => {
  assert.equal(isTextEntry({ tagName: 'BUTTON' }), false)
  assert.equal(isTextEntry({ tagName: 'A' }), false)
  assert.equal(isTextEntry({ tagName: 'INPUT', type: 'checkbox' }), false)
  assert.equal(isTextEntry({ tagName: 'INPUT', type: 'text' }), true)
  assert.equal(isTextEntry({ tagName: 'INPUT', type: '' }), true)
  assert.equal(isTextEntry({ tagName: 'INPUT', type: 'search' }), true)
  assert.equal(isTextEntry({ tagName: 'TEXTAREA' }), true)
  assert.equal(isTextEntry({ tagName: 'SELECT' }), true)
  assert.equal(isTextEntry({ tagName: 'DIV', isContentEditable: true }), true)
  assert.equal(isTextEntry(null), false)
})
