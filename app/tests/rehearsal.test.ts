import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { ServerConfig } from '../server/config.ts'
import type { AgentRun } from '../server/foundry.ts'
import {
  askStep, compare, readCaptured, readRehearsal, readResults, scoreReply, summarize, type Rehearsal, type Results,
} from '../server/rehearsal.ts'
import type { TurnOutcome } from '../src/live/protocol.ts'
import { SCRIPTED_ANSWERS } from '../src/live/scripted.ts'
import { AGENT_STEPS, AGENT_STEP_IDS } from '../src/live/steps.ts'
import type { StepId } from '../src/live/types.ts'

const document: unknown = JSON.parse(readFileSync(new URL('../../scenario/evals/rehearsal.v1.json', import.meta.url), 'utf8'))
const rehearsal: Rehearsal = readRehearsal(document)
const expected = (id: StepId) => rehearsal.steps.find((step) => step.id === id)!
const config: ServerConfig = {
  port: 8080,
  projectEndpoint: 'https://ai-demo.services.ai.azure.com/api/projects/demo',
  tenantId: '22222222-2222-4222-8222-222222222222',
  clientId: '33333333-3333-4333-8333-333333333333',
  agents: { with_iq: 'demo-gwm-with-iq', no_fabric: 'demo-gwm-no-fabric', without_iq: 'demo-gwm-without-iq' },
  turnTimeoutMs: 225_000,
}

test('every scripted answer passes its rehearsal step, so the scorer agrees with the canonical replies', () => {
  for (const id of AGENT_STEP_IDS) {
    const scored = scoreReply(rehearsal, { step: id, run: 1, status: 'answered', text: SCRIPTED_ANSWERS[id], tools: expected(id).tools, elapsedMs: 30_000 }, 120_000)
    assert.equal(scored.verdict, 'pass', `${id}: ${JSON.stringify(scored.checks.filter((check) => check.ok === false))}`)
  }
})

test('a reply that misses a key fact, says a forbidden one or cites outside its variant fails', () => {
  const text = SCRIPTED_ANSWERS['c1.with']
  const missing = scoreReply(rehearsal, { step: 'c1.with', run: 1, status: 'answered', text: text.replaceAll('Singapore', 'abroad') }, 120_000)
  assert.equal(missing.verdict, 'fail')
  assert.match(missing.checks.find((check) => check.name === 'key facts')!.detail, /She is moving to Singapore/)
  const forbidden = scoreReply(rehearsal, { step: 'c1.with', run: 1, status: 'answered', text: text.replace('\n', '\nCould you send the signed agreement again?\n') }, 120_000)
  assert.equal(forbidden.checks.find((check) => check.name === 'must not')!.ok, false)
  // The without-IQ agent can cite only the case records and the upload.
  const baseline = SCRIPTED_ANSWERS['c1.without']
  const foreign = scoreReply(rehearsal, { step: 'c1.without', run: 1, status: 'answered', text: `${baseline.replace('\n', ' [W1]\n')}\n- [W1] Outlook · mail` }, 120_000)
  assert.equal(foreign.checks.find((check) => check.name === 'markers')!.ok, false)
})

test('tools and time are checked only when the line recorded them', () => {
  const text = SCRIPTED_ANSWERS['c4.fabric']
  const studio = scoreReply(rehearsal, { step: 'c4.fabric', run: 1, status: 'answered', text }, 120_000)
  assert.deepEqual(studio.checks.filter((check) => check.ok === null).map((check) => check.name), ['tools', 'time'])
  assert.equal(studio.verdict, 'pass')
  const partial = scoreReply(rehearsal, { step: 'c4.fabric', run: 1, status: 'answered', text, tools: ['FoundryIQKnowledge'], failedTools: ['FabricIQOntology'], elapsedMs: 150_000 }, 120_000)
  assert.equal(partial.verdict, 'fail')
  assert.match(partial.checks.find((check) => check.name === 'tools')!.detail, /not run: .*FabricIQOntology.*failed: FabricIQOntology/)
  assert.equal(partial.checks.find((check) => check.name === 'time')!.ok, false)
  const baseline = scoreReply(rehearsal, { step: 'c4.noiq', run: 1, status: 'answered', text: SCRIPTED_ANSWERS['c4.noiq'], tools: ['WorkIQMail'] }, 120_000)
  assert.match(baseline.checks.find((check) => check.name === 'tools')!.detail, /unexpected: WorkIQMail/)
  const failed = scoreReply(rehearsal, { step: 'c2.with', run: 1, status: 'failed', message: 'Foundry refused the question.' }, 120_000)
  assert.equal(failed.verdict, 'error')
})

test('a live step is asked exactly as the app server asks it, as the person rehearsing', async () => {
  let captured: AgentRun | undefined
  const outcome: TurnOutcome = {
    status: 'answered', text: SCRIPTED_ANSWERS['c4.fabric'], responseId: 'resp_1', toolCalls: [
      { id: '1', server: 'foundry_iq_knowledge', tool: 'knowledge_base_retrieve', state: 'completed', ms: 4000 },
      { id: '2', server: 'fabric_iq_client_map', tool: 'ask_ontology', state: 'completed', ms: 9000 },
      { id: '3', server: 'work_iq_mail', tool: 'fetch', state: 'failed', error: 'denied' },
    ],
  }
  let now = 1_000
  const reply = await askStep('c4.fabric', 2, {
    config,
    token: async () => 'user-token',
    ask: async (run) => {
      captured = run
      now += 42_000
      return outcome
    },
    clock: () => now,
  })
  assert.equal(captured?.agent, 'demo-gwm-with-iq')
  assert.equal(captured?.token, 'user-token')
  assert.equal(captured?.endpoint, config.projectEndpoint)
  assert.equal(captured?.timeoutMs, config.turnTimeoutMs)
  assert.match(captured?.input ?? '', /^\[gwm format=v1 cid=[0-9a-f-]{36} step=c4\.fabric variant=with_iq asof=2026-11-11\]/)
  assert.ok(captured?.input.endsWith(AGENT_STEPS['c4.fabric'].question))
  assert.deepEqual(captured?.metadata, { cid: captured?.metadata.cid, step: 'c4.fabric', variant: 'with_iq', purpose: 'rehearsal' })
  assert.deepEqual(reply, {
    step: 'c4.fabric', run: 2, status: 'answered', text: SCRIPTED_ANSWERS['c4.fabric'], elapsedMs: 42_000,
    tools: ['FoundryIQKnowledge', 'FabricIQOntology'], failedTools: ['WorkIQMail'], responseId: 'resp_1',
  })
  const consent = await askStep('c1.with', 1, {
    config, token: async () => 'user-token',
    ask: async () => ({ status: 'needs-consent', consentUrl: 'https://login.microsoftonline.com/consent', server: 'work_iq_mail', toolCalls: [] }),
  })
  assert.equal(consent.status, 'needs-consent')
  assert.match(consent.message ?? '', /work_iq_mail: open https:\/\/login\.microsoftonline\.com\/consent/)
})

test('every variant is rehearsed with the Foundry token alone, without structured inputs', async () => {
  const runs: AgentRun[] = []
  for (const step of ['c1.with', 'c4.nofabric', 'c1.without'] as const) {
    await askStep(step, 1, {
      config,
      token: async () => 'user-token',
      ask: async (run) => {
        runs.push(run)
        return { status: 'answered', text: 'x', toolCalls: [] }
      },
    })
  }
  assert.deepEqual(runs.map((run) => [run.agent, run.token]), [
    ['demo-gwm-with-iq', 'user-token'], ['demo-gwm-no-fabric', 'user-token'], ['demo-gwm-without-iq', 'user-token'],
  ])
  for (const run of runs) {
    assert.deepEqual(Object.keys(run).sort(), ['agent', 'endpoint', 'input', 'metadata', 'onTool', 'signal', 'timeoutMs', 'token'])
  }
})

test('replies captured from another line are scored and compared side by side', () => {
  const captured = readCaptured({ label: 'studio', replies: [
    { step: 'c1.with', text: SCRIPTED_ANSWERS['c1.with'], elapsedMs: 38_000 },
    { step: 'c1.with', text: 'I could not find anything.', elapsedMs: 12_000 },
  ] })
  assert.deepEqual(captured.replies.map((reply) => reply.run), [1, 2])
  const scored = captured.replies.map((reply) => scoreReply(rehearsal, reply, 120_000))
  const studio: Results = { format: 'gwm.rehearsal-results.v1', label: 'studio', at: '2026-11-10T09:00:00.000Z', slowMs: 120_000, replies: scored }
  const foundry: Results = { ...studio, label: 'foundry', replies: [{ ...scored[0], elapsedMs: 21_000 }] }
  assert.deepEqual(readResults(JSON.parse(JSON.stringify(studio))), studio)
  const table = compare(foundry, studio)
  assert.match(table, /^step +foundry +studio$/m)
  assert.match(table, /^c1\.with +1\/1 pass, 21\.0 s +1\/2 pass, 25\.0 s$/m)
  assert.doesNotMatch(table, /c2\.with/)
  assert.match(summarize(studio), /1\/2 passed$/)
  for (const value of [{}, { replies: [{ step: 'c9.with', text: 'x' }] }, { replies: [{ step: 'c1.with' }] },
    { replies: [{ step: 'c1.with', text: 'x', elapsedMs: -1 }] }, { replies: [{ step: 'c1.with', text: 'x', tools: 'WorkIQMail' }] }]) {
    assert.throws(() => readCaptured(value))
  }
  assert.throws(() => readResults({ format: 'other' }))
})

test('the rehearsal file must match the app steps', () => {
  const changed = JSON.parse(JSON.stringify(document)) as { steps: { variant: string }[] }
  changed.steps[0].variant = 'with_iq'
  assert.throws(() => readRehearsal(changed), /differs from the app's steps/)
  assert.throws(() => readRehearsal({ format: 'gwm.rehearsal.v0' }))
})
