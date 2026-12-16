import assert from 'node:assert/strict'
import test from 'node:test'
import type { ToolCall, TurnOutcome } from '../src/live/protocol.ts'
import { parseReply } from '../src/live/reply.ts'
import { SCRIPTED_ANSWERS } from '../src/live/scripted.ts'
import { AGENT_STEPS } from '../src/live/steps.ts'
import { CANCELLED, runTurn, type Send, type TurnLog, type TurnOptions } from '../src/live/turn.ts'
import type { StepId } from '../src/live/types.ts'

const cid = '8f14e45f-ceea-4e6b-9d55-1f1e2f3a4b5c'
const knowledge: ToolCall = { id: 'mcp_1', server: 'foundry_iq_knowledge', tool: 'knowledge_base_retrieve', state: 'completed', ms: 4100 }
const clientMap: ToolCall = { id: 'mcp_2', server: 'fabric_iq_client_map', tool: 'ask_ontology', state: 'completed', ms: 21800 }

// A clock that moves 250 ms per reading: every result below took 250 ms.
function options(send: Send, extra: Partial<TurnOptions> = {}): TurnOptions {
  let now = 1000
  return { step: AGENT_STEPS['c4.fabric'], send, clock: () => (now += 250), newId: () => cid, ...extra }
}

const answering = (text: string, toolCalls: ToolCall[] = []): Send => async () => ({ status: 'answered', text, responseId: 'resp_1', toolCalls })

test('a live answer is parsed, timed and tied to its Foundry run, with the tool calls Foundry reported', async () => {
  const sent: [StepId, string][] = []
  const result = await runTurn(options(async (step, id) => {
    sent.push([step.id, id])
    return { status: 'answered', text: SCRIPTED_ANSWERS['c4.fabric'], responseId: 'resp_1', toolCalls: [knowledge, clientMap] }
  }))
  assert.deepEqual(result, {
    status: 'answered',
    reply: parseReply(SCRIPTED_ANSWERS['c4.fabric']),
    raw: SCRIPTED_ANSWERS['c4.fabric'],
    elapsedMs: 250,
    responseId: 'resp_1',
    toolCalls: [knowledge, clientMap],
  })
  assert.deepEqual(sent, [['c4.fabric', cid]])
})

test('Foundry usage is carried with the parsed live answer', async () => {
  const usage = { input: 120, output: 32, total: 152, reasoning: 9, cached: 45 }
  const result = await runTurn(options(async () => ({
    status: 'answered', text: SCRIPTED_ANSWERS['c4.fabric'], toolCalls: [], usage,
  })))
  assert.equal(result.status, 'answered')
  assert.deepEqual(result.status === 'answered' ? result.usage : undefined, usage)
})

test('every turn sends its own step with a fresh correlation ID; the server picks the variant', async () => {
  const asked: StepId[] = []
  const ids: string[] = []
  for (const id of ['c1.without', 'c4.nofabric', 'c4.fabric', 'c4.fabric'] satisfies StepId[]) {
    await runTurn({
      step: AGENT_STEPS[id],
      send: async (step, correlationId) => {
        asked.push(step.id)
        ids.push(correlationId)
        return { status: 'answered', text: 'An answer.', toolCalls: [] }
      },
    })
  }
  assert.deepEqual(asked, ['c1.without', 'c4.nofabric', 'c4.fabric', 'c4.fabric'])
  assert.equal(new Set(ids).size, 4)
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('tool calls reach the caller while the turn runs', async () => {
  const seen: ToolCall[] = []
  const running: ToolCall = { ...knowledge, state: 'running', ms: undefined }
  await runTurn(options(async (_step, _cid, _signal, onTool) => {
    onTool(running)
    onTool(knowledge)
    return { status: 'answered', text: 'Done [F1].', toolCalls: [knowledge] }
  }, { onTool: (call) => seen.push(call) }))
  assert.deepEqual(seen, [running, knowledge])
})

test('a consent request becomes a link to authorize the tool, then ask again', async () => {
  const outcome: TurnOutcome = { status: 'needs-consent', consentUrl: 'https://login.microsoftonline.com/consent?x=1', server: 'work_iq_mail', toolCalls: [] }
  assert.deepEqual(await runTurn(options(async () => outcome)), {
    status: 'needs-connection', connectionUrl: 'https://login.microsoftonline.com/consent?x=1', server: 'work_iq_mail', elapsedMs: 250,
  })
})

test('failures, empty answers and exceptions become failed results', async () => {
  assert.deepEqual(await runTurn(options(async () => ({ status: 'failed', message: 'Foundry answered HTTP 503. Ask again.', code: 'HTTP 503', toolCalls: [] }))), {
    status: 'failed', message: 'Foundry answered HTTP 503. Ask again.', detail: 'HTTP 503', elapsedMs: 250,
  })
  assert.deepEqual(await runTurn(options(answering('   '))), { status: 'failed', message: 'The agent finished without an answer. Ask again.', elapsedMs: 250 })
  assert.deepEqual(await runTurn(options(async () => { throw new Error('Network down') })), { status: 'failed', message: 'Network down', elapsedMs: 250 })
  assert.deepEqual(await runTurn(options(async () => { throw new Error('') })), { status: 'failed', message: 'The question could not be sent.', elapsedMs: 250 })
})

test('an abort resolves at once as cancelled, stops the request and ignores the late reply', async () => {
  const controller = new AbortController()
  let release: (value: TurnOutcome) => void = () => {}
  let requestSignal: AbortSignal | undefined
  const pending = runTurn(options((_step, _cid, signal) => {
    requestSignal = signal
    return new Promise<TurnOutcome>((resolve) => { release = resolve })
  }, { signal: controller.signal }))
  controller.abort()
  assert.deepEqual(await pending, { status: 'failed', message: CANCELLED, elapsedMs: 250 })
  assert.equal(requestSignal?.aborted, true)
  release({ status: 'answered', text: 'Late answer.', toolCalls: [] })

  const aborted = new AbortController()
  aborted.abort()
  let calls = 0
  const before = await runTurn(options(async () => {
    calls += 1
    return { status: 'answered', text: 'x', toolCalls: [] }
  }, { signal: aborted.signal }))
  assert.deepEqual([calls, before.status === 'failed' && before.message], [0, CANCELLED])
})

test('the turn log is value-free: no answer text, tool arguments, run, user or case identifiers', async () => {
  const records: TurnLog[] = []
  const log = (record: TurnLog) => { records.push(record) }
  const withArguments: ToolCall = { ...clientMap, arguments: '{"question":"Which ClientReceipt rows have the ClientId value \\"CL-1001\\"?"}' }
  await runTurn(options(answering(SCRIPTED_ANSWERS['c4.fabric'], [knowledge, withArguments]), { log }))
  await runTurn(options(async () => ({ status: 'failed', message: 'Forbidden for elena@woodgrove.example', toolCalls: [] }), { log, step: AGENT_STEPS['c1.without'] }))
  const controller = new AbortController()
  controller.abort()
  await runTurn(options(answering('x'), { log, signal: controller.signal }))
  const reply = parseReply(SCRIPTED_ANSWERS['c4.fabric'])
  assert.deepEqual(records, [
    {
      event: 'gwm.agent.turn', correlationId: cid, step: 'c4.fabric', variant: 'with_iq', outcome: 'answered', elapsedMs: 250,
      usedIqs: ['foundry', 'fabric'], counts: { markers: reply.markers.length, sources: reply.sources.length, steps: reply.steps.length },
      tools: [{ iq: 'foundry', state: 'completed', ms: 4100 }, { iq: 'fabric', state: 'completed', ms: 21800 }],
    },
    { event: 'gwm.agent.turn', correlationId: cid, step: 'c1.without', variant: 'without_iq', outcome: 'failed', elapsedMs: 250 },
    { event: 'gwm.agent.turn', correlationId: cid, step: 'c4.fabric', variant: 'with_iq', outcome: 'cancelled', elapsedMs: 250 },
  ])
  const text = JSON.stringify(records)
  for (const value of ['resp_1', 'Elena', 'elena@', '31.2', 'CL-1001', 'Forbidden', 'mcp_1', 'ask_ontology']) assert.ok(!text.includes(value), value)
})
