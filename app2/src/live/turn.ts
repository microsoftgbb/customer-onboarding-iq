// One agent turn without the browser, so it runs under Node tests: client.ts supplies the call to the app server,
// which builds the request from the step and asks the step's Foundry agent. It never rejects: every outcome, a
// cancelled turn included, is a TurnResult.
import { SERVER_IQ, type ToolCall, type TurnOutcome } from './protocol.ts'
import { parseReply } from './reply.ts'
import type { AgentStep, IqKey, StepId, TurnResult, Variant } from './types.ts'

export const CANCELLED = 'Cancelled: the answer was no longer needed.'

// One question to the step's agent, as its own Foundry run. cid labels the request and its trace.
export type Send = (step: AgentStep, cid: string, signal: AbortSignal, onTool: (call: ToolCall) => void) => Promise<TurnOutcome>

// Value-free by construction: no question or answer text, user, case or Foundry identifiers.
export interface TurnLog {
  event: 'gwm.agent.turn'
  correlationId: string
  step: StepId
  variant: Variant
  outcome: TurnResult['status'] | 'cancelled'
  elapsedMs: number
  usedIqs?: IqKey[]
  counts?: { markers: number; sources: number; steps: number }
  tools?: { iq: IqKey | 'other'; state: ToolCall['state']; ms?: number }[]
}

export interface TurnOptions {
  step: AgentStep
  send: Send
  signal?: AbortSignal
  onTool?: (call: ToolCall) => void
  clock?: () => number
  newId?: () => string
  log?: (record: TurnLog) => void
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function fromOutcome(outcome: TurnOutcome, elapsedMs: number): TurnResult {
  switch (outcome.status) {
    case 'answered': {
      const raw = outcome.text.trim()
      if (!raw) return { status: 'failed', message: 'The agent finished without an answer. Ask again.', elapsedMs }
      return {
        status: 'answered', reply: parseReply(raw), raw, elapsedMs,
        ...(outcome.responseId ? { responseId: outcome.responseId } : {}),
        toolCalls: outcome.toolCalls,
        ...(outcome.usage ? { usage: outcome.usage } : {}),
      }
    }
    case 'needs-consent':
      return { status: 'needs-connection', connectionUrl: outcome.consentUrl, elapsedMs, ...(outcome.server ? { server: outcome.server } : {}) }
    case 'failed':
      return { status: 'failed', message: outcome.message, ...(outcome.code ? { detail: outcome.code } : {}), elapsedMs }
  }
}

// Each turn is its own Foundry run with a fresh correlation ID. After an abort it resolves at once with the
// CANCELLED failure; the server stops the run when the browser goes away.
export async function runTurn(options: TurnOptions): Promise<TurnResult> {
  const clock = options.clock ?? (() => performance.now())
  const started = clock()
  const elapsed = () => Math.max(0, Math.round(clock() - started))
  const correlationId = (options.newId ?? (() => crypto.randomUUID()))()
  const cancel = (): TurnResult => ({ status: 'failed', message: CANCELLED, elapsedMs: elapsed() })
  const controller = new AbortController()
  const calls = new Map<string, ToolCall>()
  const onTool = (call: ToolCall) => {
    if (controller.signal.aborted) return
    calls.set(call.id, call)
    options.onTool?.(call)
  }
  const attempt = async (): Promise<TurnResult> => {
    try {
      return fromOutcome(await options.send(options.step, correlationId, controller.signal, onTool), elapsed())
    } catch (error) {
      return { status: 'failed', message: messageOf(error, 'The question could not be sent.'), elapsedMs: elapsed() }
    }
  }
  let result: TurnResult
  const { signal } = options
  if (signal?.aborted) {
    result = cancel()
  } else if (!signal) {
    result = await attempt()
  } else {
    let stop = () => {}
    const aborted = new Promise<TurnResult>((resolve) => {
      const listener = () => {
        controller.abort()
        resolve(cancel())
      }
      signal.addEventListener('abort', listener, { once: true })
      stop = () => signal.removeEventListener('abort', listener)
    })
    try {
      result = await Promise.race([attempt(), aborted])
    } finally {
      stop()
    }
  }
  const tools = result.status === 'answered' && result.toolCalls ? result.toolCalls : [...calls.values()]
  options.log?.({
    event: 'gwm.agent.turn',
    correlationId,
    step: options.step.id,
    variant: options.step.variant,
    outcome: result.status === 'failed' && result.message === CANCELLED ? 'cancelled' : result.status,
    elapsedMs: result.elapsedMs,
    ...(result.status === 'answered'
      ? {
          usedIqs: [...result.reply.usedIqs],
          counts: { markers: result.reply.markers.length, sources: result.reply.sources.length, steps: result.reply.steps.length },
        }
      : {}),
    ...(tools.length
      ? { tools: tools.map((call) => ({ iq: SERVER_IQ[call.server] ?? 'other', state: call.state, ...(call.ms === undefined ? {} : { ms: call.ms }) })) }
      : {}),
  })
  return result
}
