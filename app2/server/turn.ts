// POST /api/turns: one walkthrough question, as the signed-in user. The server builds the request from the step
// (the tag, the case records and, for the without-IQ agent, the uploaded copy), asks the step's Foundry agent with
// the user's own token and streams each tool call and then the outcome as newline-delimited JSON. The Foundry call
// runs in an invoke_agent span.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { buildPrompt } from '../src/live/prompt.ts'
import { SERVER_IQ, isTurnRequest, type TurnEvent, type TurnOutcome } from '../src/live/protocol.ts'
import { CASE_RECORDS } from '../src/live/records.ts'
import { AGENT_STEPS, AGENT_STEP_IDS } from '../src/live/steps.ts'
import type { Verifier } from './auth.ts'
import type { ServerConfig } from './config.ts'
import { askAgent, type AgentRun } from './foundry.ts'
import { RequestError, readJson, sendJson } from './http.ts'
import { traceAgentRun } from './telemetry.ts'

// Value-free by construction: no question, answer, tool argument, token or user identifier.
export interface ServerTurnLog {
  event: 'gwm.agent.turn'
  correlationId: string
  step: string
  variant: string
  outcome: TurnOutcome['status']
  code?: string
  elapsedMs: number
  responseId?: string
  tools: { iq: string; state: string; ms?: number }[]
}

export interface TurnDependencies {
  config: ServerConfig
  verify: Verifier
  ask?: (run: AgentRun) => Promise<TurnOutcome>
  log?: (record: ServerTurnLog) => void
  heartbeatMs?: number
  clock?: () => number
}

const BODY_LIMIT = 4096

export function createTurnHandler(dependencies: TurnDependencies) {
  const { config, verify } = dependencies
  const ask = dependencies.ask ?? askAgent
  const log = dependencies.log ?? ((record: ServerTurnLog) => console.info(JSON.stringify(record)))
  const clock = dependencies.clock ?? Date.now
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const verified = await verify(req.headers.authorization)
    if (!verified.ok) {
      sendJson(res, 401, { message: verified.message }, { 'WWW-Authenticate': 'Bearer' })
      return
    }
    let body: unknown
    try {
      body = await readJson(req, BODY_LIMIT)
    } catch (error) {
      const status = error instanceof RequestError ? error.status : 400
      sendJson(res, status, { message: error instanceof Error ? error.message : 'The request could not be read.' })
      return
    }
    if (!isTurnRequest(body, AGENT_STEP_IDS)) {
      sendJson(res, 400, { message: 'Ask one of the walkthrough steps, with a lowercase UUID as cid.' })
      return
    }
    const step = AGENT_STEPS[body.step]
    let input: string
    try {
      input = buildPrompt(step, body.cid, CASE_RECORDS)
    } catch {
      sendJson(res, 500, { message: 'The case records in this build are invalid.' })
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' })
    res.flushHeaders()
    const write = (event: TurnEvent) => {
      if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(event)}\n`)
    }
    const gone = new AbortController()
    res.on('close', () => {
      if (!res.writableFinished) gone.abort()
    })
    // Keeps proxies from closing a quiet connection while a slow tool runs.
    const heartbeat = setInterval(() => write({ type: 'heartbeat' }), dependencies.heartbeatMs ?? 15_000)
    const started = clock()
    const agent = config.agents[step.variant]
    const labels = { agent, endpoint: config.projectEndpoint, step: step.id, variant: step.variant, cid: body.cid }
    let outcome: TurnOutcome
    try {
      outcome = await traceAgentRun(labels, (traceTool) => ask({
        endpoint: config.projectEndpoint,
        agent,
        token: verified.token,
        input,
        metadata: { cid: body.cid, step: step.id, variant: step.variant },
        signal: gone.signal,
        timeoutMs: config.turnTimeoutMs,
        onTool: (call) => {
          traceTool(call)
          write({ type: 'tool', call })
        },
      }))
    } catch {
      outcome = { status: 'failed', message: 'The app server could not complete the question. Ask again.', toolCalls: [] }
    } finally {
      clearInterval(heartbeat)
    }
    write({ type: 'result', outcome })
    res.end()
    log({
      event: 'gwm.agent.turn',
      correlationId: body.cid,
      step: step.id,
      variant: step.variant,
      outcome: outcome.status,
      ...(outcome.status === 'failed' && outcome.code ? { code: outcome.code } : {}),
      elapsedMs: Math.max(0, Math.round(clock() - started)),
      ...(outcome.responseId ? { responseId: outcome.responseId } : {}),
      tools: outcome.toolCalls.map((call) => ({ iq: SERVER_IQ[call.server] ?? 'other', state: call.state, ...(call.ms === undefined ? {} : { ms: call.ms }) })),
    })
  }
}
