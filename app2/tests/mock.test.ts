import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseReply } from '../src/live/reply.ts'
import { SCRIPTED_ANSWERS } from '../src/live/scripted.ts'
import { AGENT_STEPS, AGENT_STEP_IDS } from '../src/live/steps.ts'
import { CANCELLED, type TurnLog } from '../src/live/turn.ts'
import { MOCK_DELAY_MS, MOCK_IDENTITY, createMockClient } from '../src/mock/client.ts'

test('mock mode answers every step with its scripted answer, marked as scripted', async () => {
  const records: TurnLog[] = []
  const client = createMockClient({ delayMs: 0, log: (record) => { records.push(record) } })
  assert.equal(client.mode, 'mock')
  for (const id of AGENT_STEP_IDS) {
    const result = await client.ask(AGENT_STEPS[id])
    assert.equal(result.status, 'answered', id)
    if (result.status !== 'answered') continue
    assert.equal(result.scripted, true, id)
    assert.equal(result.raw, SCRIPTED_ANSWERS[id], id)
    assert.deepEqual(result.reply, parseReply(SCRIPTED_ANSWERS[id]), id)
    assert.match(result.responseId ?? '', /^mock-/, id)
    assert.deepEqual(result.toolCalls, [], id)
  }
  assert.deepEqual(records.map((record) => [record.step, record.outcome]), AGENT_STEP_IDS.map((id) => [id, 'answered']))
})

test('a mock answer takes about 1.2 seconds, unless it is cancelled', async () => {
  assert.equal(MOCK_DELAY_MS, 1200)
  const timed = await createMockClient({ delayMs: 40 }).ask(AGENT_STEPS['c1.with'])
  assert.ok(timed.elapsedMs >= 35, `${timed.elapsedMs} ms`)
  const controller = new AbortController()
  const pending = createMockClient().ask(AGENT_STEPS['c1.with'], controller.signal)
  setTimeout(() => controller.abort(), 10)
  const cancelled = await pending
  assert.equal(cancelled.status === 'failed' && cancelled.message, CANCELLED)
  assert.ok(cancelled.elapsedMs < MOCK_DELAY_MS)
})

test('the mock identity is plainly a mock', () => {
  assert.deepEqual(MOCK_IDENTITY, { objectId: '00000000-0000-4000-8000-000000000001', tenantId: 'mock', fullName: 'Mock presenter' })
})

test('production builds leave the mock module out, and mock builds the sign-in: only literal mode checks load them', () => {
  const source = readFileSync(new URL('../src/live/client.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /^import\b[^\n]*\.\/auth/m, 'no static import of the browser sign-in')
  assert.doesNotMatch(source, /^import\b[^\n]*mock\//m, 'no static import of the mock module')
  const loads = source.match(/import\('\.\.\/mock\/client\.ts'\)/g) ?? []
  const guards = source.match(/if \(import\.meta\.env\.MODE === 'mock'\) \{/g) ?? []
  assert.equal(loads.length, 2)
  assert.equal(guards.length, loads.length)
  for (const block of source.split(/^export /m).filter((part) => part.includes("import('../mock/client.ts')"))) {
    assert.ok(block.indexOf("if (import.meta.env.MODE === 'mock') {") < block.indexOf("import('../mock/client.ts')"), block.slice(0, 60))
  }
})
