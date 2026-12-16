import assert from 'node:assert/strict'
import test from 'node:test'
import type { ParsedReply, ToolCall, TurnResult } from '../src/live/types.ts'
import { scriptedReply, shownAnswer } from '../src/walkthrough/display.ts'
import { formatElapsed, isRunning, runningToken, turnPhase, turnsReducer, type Turns } from '../src/walkthrough/turns.ts'

const reply = (answer: string): ParsedReply => ({ answer, sources: [], steps: [], markers: [], usedIqs: [] })
const answered = (answer: string, scripted?: boolean): TurnResult => ({
  status: 'answered', reply: reply(answer), raw: answer, elapsedMs: 900, responseId: 'resp_1', ...(scripted ? { scripted } : {}),
})
const call = (id: string, state: ToolCall['state'], ms?: number): ToolCall => ({
  id, server: 'foundry_iq_knowledge', tool: 'knowledge_base_retrieve', state, ...(ms === undefined ? {} : { ms }),
})

test('tool calls show while the ask runs, and only on the ask that started them', () => {
  let turns: Turns = turnsReducer({}, { type: 'start', step: 'c2.with', token: 1, at: 1000 })
  turns = turnsReducer(turns, { type: 'tool', step: 'c2.with', token: 1, call: call('mcp_1', 'running') })
  turns = turnsReducer(turns, { type: 'tool', step: 'c2.with', token: 1, call: call('mcp_2', 'running') })
  turns = turnsReducer(turns, { type: 'tool', step: 'c2.with', token: 1, call: call('mcp_1', 'completed', 4200) })
  const live = turns['c2.with']?.live
  assert.deepEqual(live?.status === 'running' ? live.tools : undefined, [call('mcp_1', 'completed', 4200), call('mcp_2', 'running')])
  assert.equal(turnsReducer(turns, { type: 'tool', step: 'c2.with', token: 9, call: call('mcp_3', 'running') }), turns)
  turns = turnsReducer(turns, { type: 'finish', step: 'c2.with', token: 1, result: { ...answered('Live'), toolCalls: [call('mcp_1', 'completed', 4200)] } as TurnResult })
  assert.deepEqual(shownAnswer('c2.with', turns['c2.with'])?.tools, [call('mcp_1', 'completed', 4200)])
})

test('a consent request keeps the link and the tool that asked for it', () => {
  let turns: Turns = turnsReducer({}, { type: 'start', step: 'c1.with', token: 1, at: 1000 })
  turns = turnsReducer(turns, {
    type: 'finish', step: 'c1.with', token: 1,
    result: { status: 'needs-connection', connectionUrl: 'https://login.microsoftonline.com/consent', server: 'work_iq_mail', elapsedMs: 5 },
  })
  assert.deepEqual(turns['c1.with']?.live, { status: 'needs-connection', connectionUrl: 'https://login.microsoftonline.com/consent', server: 'work_iq_mail', elapsedMs: 5 })
})

test('a result lands only on the ask that started it', () => {
  let turns: Turns = turnsReducer({}, { type: 'start', step: 'c1.with', token: 1, at: 1000 })
  assert.equal(turnPhase(turns['c1.with']), 'running')
  assert.equal(runningToken(turns['c1.with']), 1)
  assert.equal(isRunning(turns), true)
  // A replay supersedes the first ask, so its late answer is ignored.
  turns = turnsReducer(turns, { type: 'start', step: 'c1.with', token: 2, at: 2000 })
  assert.equal(turnsReducer(turns, { type: 'finish', step: 'c1.with', token: 1, result: answered('Old') }), turns)
  turns = turnsReducer(turns, { type: 'finish', step: 'c1.with', token: 2, result: answered('New') })
  assert.equal(turnPhase(turns['c1.with']), 'answered')
  assert.equal(shownAnswer('c1.with', turns['c1.with'])?.reply.answer, 'New')
  assert.equal(isRunning(turns), false)
  assert.equal(runningToken(turns['c1.with']), undefined)
})

test('a needed connection or a failure blocks the step until the presenter acts', () => {
  const started = turnsReducer({}, { type: 'start', step: 'c4.fabric', token: 3, at: 1000 })
  const connection = turnsReducer(started, {
    type: 'finish', step: 'c4.fabric', token: 3, result: { status: 'needs-connection', connectionUrl: 'https://login.microsoftonline.com/consent', elapsedMs: 5 },
  })
  assert.equal(turnPhase(connection['c4.fabric']), 'blocked')
  const failed = turnsReducer(started, { type: 'fail', step: 'c4.fabric', token: 3, message: 'Timed out', at: 4500 })
  assert.deepEqual(failed['c4.fabric']?.live, { status: 'failed', message: 'Timed out', elapsedMs: 3500 })
  assert.equal(turnPhase(failed['c4.fabric']), 'blocked')
  assert.equal(turnsReducer(failed, { type: 'fail', step: 'c4.fabric', token: 3, message: 'Again', at: 9000 }), failed)
})

test('stop waiting forgets only the running ask', () => {
  const started = turnsReducer({}, { type: 'start', step: 'c2.with', token: 4, at: 0 })
  assert.equal(turnsReducer(started, { type: 'stop', step: 'c2.with', token: 9 }), started)
  const stopped = turnsReducer(started, { type: 'stop', step: 'c2.with', token: 4 })
  assert.deepEqual(stopped['c2.with'], { fallback: false })
  assert.equal(turnPhase(stopped['c2.with']), 'none')
})

test('the scripted fallback answers the step without discarding the live ask', () => {
  let turns = turnsReducer({}, { type: 'fallback', step: 'c3.connected', show: true })
  assert.equal(turnPhase(turns['c3.connected']), 'answered')
  assert.deepEqual(shownAnswer('c3.connected', turns['c3.connected']), {
    reply: scriptedReply('c3.connected'), scripted: true, fallback: true,
  })
  // Asking again switches back to the live answer.
  turns = turnsReducer(turns, { type: 'start', step: 'c3.connected', token: 5, at: 0 })
  assert.equal(turns['c3.connected']?.fallback, false)
  turns = turnsReducer(turns, { type: 'fallback', step: 'c3.connected', show: true })
  turns = turnsReducer(turns, { type: 'finish', step: 'c3.connected', token: 5, result: answered('Live') })
  assert.equal(shownAnswer('c3.connected', turns['c3.connected'])?.fallback, true)
  turns = turnsReducer(turns, { type: 'fallback', step: 'c3.connected', show: false })
  assert.deepEqual(shownAnswer('c3.connected', turns['c3.connected']), {
    reply: reply('Live'), scripted: false, fallback: false, elapsedMs: 900, responseId: 'resp_1', tools: [],
  })
})

test('offline-mode answers are labelled as scripted', () => {
  let turns = turnsReducer({}, { type: 'start', step: 'c5.with', token: 6, at: 0 })
  turns = turnsReducer(turns, { type: 'finish', step: 'c5.with', token: 6, result: answered('Scripted', true) })
  assert.equal(shownAnswer('c5.with', turns['c5.with'])?.scripted, true)
})

test('live token usage stays attached to the answer shown in the walkthrough', () => {
  const usage = { input: 120, output: 32, total: 152, reasoning: 9, cached: 45 }
  let turns = turnsReducer({}, { type: 'start', step: 'c1.with', token: 8, at: 0 })
  turns = turnsReducer(turns, { type: 'finish', step: 'c1.with', token: 8, result: { ...answered('Live'), usage } })
  assert.deepEqual(shownAnswer('c1.with', turns['c1.with'])?.usage, usage)
  turns = turnsReducer(turns, { type: 'fallback', step: 'c1.with', show: true })
  assert.equal(shownAnswer('c1.with', turns['c1.with'])?.usage, undefined)
})

test('restart forgets every step, so earlier results are stale', () => {
  const started = turnsReducer({}, { type: 'start', step: 'c1.without', token: 7, at: 0 })
  const reset = turnsReducer(started, { type: 'reset' })
  assert.deepEqual(reset, {})
  assert.equal(turnsReducer(reset, { type: 'finish', step: 'c1.without', token: 7, result: answered('Late') }), reset)
})

test('elapsed time shows whole seconds while waiting and tenths once answered', () => {
  assert.equal(formatElapsed(12_400), '12 s')
  assert.equal(formatElapsed(12_400, true), '12.4 s')
  assert.equal(formatElapsed(-50), '0 s')
})
