import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { brotliCompressSync } from 'node:zlib'
import { CASE_RECORDS } from '../src/live/records.ts'
import type { TurnOutcome } from '../src/live/protocol.ts'
import { createApp } from '../server/app.ts'
import type { Verifier } from '../server/auth.ts'
import type { ServerConfig } from '../server/config.ts'
import type { AgentRun } from '../server/foundry.ts'
import { CONTENT_SECURITY_POLICY } from '../server/http.ts'
import { createStaticHandler } from '../server/static.ts'
import type { ServerTurnLog } from '../server/turn.ts'

const cid = '8f14e45f-ceea-4e6b-9d55-1f1e2f3a4b5c'
const config: ServerConfig = {
  port: 0,
  projectEndpoint: 'https://ai-demo-abc123.services.ai.azure.com/api/projects/demo-project',
  tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  clientId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  agents: { with_iq: 'demo-gwm-with-iq', no_fabric: 'demo-gwm-no-fabric', without_iq: 'demo-gwm-without-iq' },
  turnTimeoutMs: 60_000,
}
const verify: Verifier = Object.assign(
  async (header: string | undefined) => (header === 'Bearer good.token.value' ? { ok: true as const, token: 'good.token.value' } : { ok: false as const, message: 'Sign in to ask the agents.' }),
  { warmUp: async () => {} },
)

// The built app, in miniature.
const root = mkdtempSync(path.join(tmpdir(), 'gwm-static-'))
mkdirSync(path.join(root, 'assets'))
writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>GWM</title>')
const script = 'console.log("walkthrough")\n'.repeat(80)
writeFileSync(path.join(root, 'assets', 'index-abc123.js'), script)
writeFileSync(path.join(root, 'assets', 'index-abc123.js.br'), brotliCompressSync(script))
writeFileSync(path.join(root, 'favicon.svg'), '<svg/>')
writeFileSync(path.join(path.dirname(root), 'outside-secret.txt'), 'secret')

async function listen(handler: Parameters<typeof createServer>[1]): Promise<{ server: Server; base: string }> {
  const server = createServer(handler)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

test('the built app: compressed hashed assets cached for a year, the page revalidated, nothing outside the root', async (t) => {
  const { server, base } = await listen(createApp({ config, verify, fallback: createStaticHandler(root) }))
  t.after(() => server.close())
  const page = await fetch(`${base}/`)
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('cache-control'), 'no-cache')
  assert.equal(page.headers.get('content-security-policy'), CONTENT_SECURITY_POLICY)
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff')
  const asset = await fetch(`${base}/assets/index-abc123.js`, { headers: { 'Accept-Encoding': 'br' } })
  assert.equal(asset.headers.get('content-encoding'), 'br')
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable')
  assert.equal(await asset.text(), script, 'fetch decodes the brotli copy to the original')
  const identity = await fetch(`${base}/assets/index-abc123.js`, { headers: { 'Accept-Encoding': 'identity' } })
  assert.equal(identity.headers.get('content-encoding'), null)
  const etag = identity.headers.get('etag') ?? ''
  assert.equal((await fetch(`${base}/assets/index-abc123.js`, { headers: { 'Accept-Encoding': 'identity', 'If-None-Match': etag } })).status, 304)
  assert.equal((await fetch(`${base}/favicon.svg`)).headers.get('cache-control'), 'public, max-age=3600')
  assert.equal((await fetch(`${base}/assets/missing.js`)).status, 404, 'a missing asset is never the page')
  assert.equal(await (await fetch(`${base}/stage/11`)).text(), '<!doctype html><title>GWM</title>')
  for (const probe of ['/../outside-secret.txt', '/%2e%2e/outside-secret.txt', '/assets/..%2f..%2foutside-secret.txt', '/index.html%00.js']) {
    const response = await fetch(`${base}${probe}`)
    assert.notEqual(await response.text(), 'secret', probe)
  }
  assert.equal((await fetch(`${base}/`, { method: 'DELETE' })).status, 405)
  assert.equal((await fetch(`${base}/healthz`)).status, 200)
  assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), {
    tenantId: config.tenantId, clientId: config.clientId, scopes: ['https://ai.azure.com/user_impersonation'],
  })
  assert.equal((await fetch(`${base}/api/elsewhere`)).status, 404)
})

test('a question streams its tool calls and outcome; the server builds the request and logs nothing personal', async (t) => {
  const runs: AgentRun[] = []
  const logs: ServerTurnLog[] = []
  const outcome: TurnOutcome = {
    status: 'answered', text: 'Everything matches [D1].', responseId: 'resp_9',
    toolCalls: [{ id: 'mcp_1', server: 'fabric_iq_client_map', tool: 'ask_ontology', state: 'completed', ms: 18000, arguments: '{"question":"CL-1001"}' }],
  }
  const ask = async (run: AgentRun) => {
    runs.push(run)
    run.onTool({ ...outcome.toolCalls[0], state: 'running', ms: undefined, arguments: undefined })
    await new Promise((resolve) => setTimeout(resolve, 30))
    return outcome
  }
  const { server, base } = await listen(createApp({ config, verify, fallback: createStaticHandler(root), ask, log: (record) => logs.push(record), heartbeatMs: 10 }))
  t.after(() => server.close())
  const response = await fetch(`${base}/api/turns`, {
    method: 'POST', headers: { Authorization: 'Bearer good.token.value', 'Content-Type': 'application/json' },
    body: JSON.stringify({ step: 'c4.fabric', cid }),
  })
  assert.equal(response.headers.get('content-type'), 'application/x-ndjson; charset=utf-8')
  const events = (await response.text()).trim().split('\n').map((line) => JSON.parse(line) as { type: string })
  assert.equal(events[0].type, 'tool')
  assert.ok(events.some((event) => event.type === 'heartbeat'), 'heartbeats keep a quiet stream open')
  assert.deepEqual(events.at(-1), { type: 'result', outcome })
  assert.equal(runs.length, 1)
  const [run] = runs
  assert.deepEqual([run.endpoint, run.agent, run.token, run.metadata, run.timeoutMs],
    [config.projectEndpoint, 'demo-gwm-with-iq', 'good.token.value', { cid, step: 'c4.fabric', variant: 'with_iq' }, 60_000])
  assert.ok(run.input.startsWith(`[gwm format=v1 cid=${cid} step=c4.fabric variant=with_iq asof=${CASE_RECORDS.asOf}]\nCase records (demo):\n`))
  assert.ok(run.input.includes('Tools in this version: Work IQ mail, Foundry IQ knowledge, Fabric IQ client map, Web IQ public context'))
  assert.deepEqual(logs, [{
    event: 'gwm.agent.turn', correlationId: cid, step: 'c4.fabric', variant: 'with_iq', outcome: 'answered',
    elapsedMs: logs[0].elapsedMs, responseId: 'resp_9', tools: [{ iq: 'fabric', state: 'completed', ms: 18000 }],
  }])
  assert.ok(!JSON.stringify(logs).includes('good.token') && !JSON.stringify(logs).includes('CL-1001'))
})

test('questions without a valid sign-in, step or body are refused before Foundry is called', async (t) => {
  let calls = 0
  const ask = async () => {
    calls += 1
    return { status: 'answered', text: 'x', toolCalls: [] } as TurnOutcome
  }
  const { server, base } = await listen(createApp({ config, verify, fallback: createStaticHandler(root), ask }))
  t.after(() => server.close())
  const post = (body: string, headers: Record<string, string> = { Authorization: 'Bearer good.token.value', 'Content-Type': 'application/json' }) =>
    fetch(`${base}/api/turns`, { method: 'POST', headers, body })
  const unsigned = await post(JSON.stringify({ step: 'c1.with', cid }), { 'Content-Type': 'application/json' })
  assert.deepEqual([unsigned.status, unsigned.headers.get('www-authenticate')], [401, 'Bearer'])
  assert.equal((await post(JSON.stringify({ step: 'c1.with', cid, prompt: 'anything' }))).status, 400)
  assert.equal((await post(JSON.stringify({ step: 'c9.none', cid }))).status, 400)
  assert.equal((await post('{not json')).status, 400)
  assert.equal((await post(JSON.stringify({ step: 'c1.with', cid }), { Authorization: 'Bearer good.token.value', 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await post(JSON.stringify({ step: 'c1.with', cid, pad: 'x'.repeat(5000) }))).status, 413)
  assert.equal((await fetch(`${base}/api/turns`)).status, 405)
  assert.equal(calls, 0)
})

test("every agent is asked with the Foundry token alone, and Foundry's Work IQ consent request reaches the browser", async (t) => {
  const runs: AgentRun[] = []
  const consent: TurnOutcome = { status: 'needs-consent', consentUrl: 'https://login.microsoftonline.com/consent?x=1', server: 'work_iq_mail', toolCalls: [] }
  const answered: TurnOutcome = { status: 'answered', text: 'x', toolCalls: [] }
  const ask = async (run: AgentRun) => {
    runs.push(run)
    return run.metadata.variant === 'without_iq' ? answered : consent
  }
  const { server, base } = await listen(createApp({ config, verify, fallback: createStaticHandler(root), ask, log: () => {} }))
  t.after(() => server.close())
  const results: unknown[] = []
  for (const step of ['c1.with', 'c4.nofabric', 'c1.without']) {
    const response = await fetch(`${base}/api/turns`, {
      method: 'POST', headers: { Authorization: 'Bearer good.token.value', 'Content-Type': 'application/json' },
      body: JSON.stringify({ step, cid }),
    })
    assert.equal(response.status, 200, step)
    results.push(JSON.parse((await response.text()).trim().split('\n').at(-1) ?? ''))
  }
  assert.deepEqual(results, [consent, consent, answered].map((outcome) => ({ type: 'result', outcome })))
  assert.deepEqual(runs.map((run) => run.agent), ['demo-gwm-with-iq', 'demo-gwm-no-fabric', 'demo-gwm-without-iq'])
  for (const run of runs) {
    assert.deepEqual(Object.keys(run).sort(), ['agent', 'endpoint', 'input', 'metadata', 'onTool', 'signal', 'timeoutMs', 'token'])
  }
})

test('the browser leaving stops the Foundry run', async (t) => {
  let stopped = false
  const ask = (run: AgentRun) => new Promise<TurnOutcome>((resolve) => {
    run.signal.addEventListener('abort', () => {
      stopped = true
      resolve({ status: 'failed', message: 'Cancelled', code: 'cancelled', toolCalls: [] })
    })
  })
  const { server, base } = await listen(createApp({ config, verify, fallback: createStaticHandler(root), ask, log: () => {} }))
  t.after(() => server.close())
  const browser = new AbortController()
  const response = await fetch(`${base}/api/turns`, {
    method: 'POST', headers: { Authorization: 'Bearer good.token.value', 'Content-Type': 'application/json' },
    body: JSON.stringify({ step: 'c2.with', cid }), signal: browser.signal,
  })
  assert.equal(response.status, 200)
  browser.abort()
  for (let attempt = 0; attempt < 50 && !stopped; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(stopped, true)
})
