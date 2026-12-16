// Per-step answer state. Asks run concurrently and survive navigation; a result only lands on the
// ask that started it (its token), so a replay or a reset makes earlier results stale.
import type { ParsedReply, StepId, ToolCall, TurnResult, Usage } from '../live/types.ts'

// tools: the MCP calls Foundry has reported so far (running) or for the whole answer (answered), in call order.
export type LiveTurn =
  | { status: 'running'; token: number; startedAt: number; tools: ToolCall[] }
  | { status: 'answered'; reply: ParsedReply; elapsedMs: number; scripted: boolean; responseId?: string; tools: ToolCall[]; usage?: Usage }
  | { status: 'needs-connection'; connectionUrl: string; elapsedMs: number; server?: string }
  | { status: 'failed'; message: string; detail?: string; elapsedMs: number }

export interface StepTurn {
  live?: LiveTurn
  // The presenter chose the scripted answer from the demo guide.
  fallback: boolean
}

export type Turns = Partial<Record<StepId, StepTurn>>

export type TurnAction =
  | { type: 'start'; step: StepId; token: number; at: number }
  | { type: 'tool'; step: StepId; token: number; call: ToolCall }
  | { type: 'finish'; step: StepId; token: number; result: TurnResult }
  | { type: 'fail'; step: StepId; token: number; message: string; at: number }
  | { type: 'stop'; step: StepId; token: number }
  | { type: 'fallback'; step: StepId; show: boolean }
  | { type: 'reset' }

// 'blocked' means the ask ended without an answer: a connection is needed or it failed.
export type TurnPhase = 'none' | 'running' | 'answered' | 'blocked'

function isCurrent(turn: StepTurn | undefined, token: number): turn is StepTurn & { live: Extract<LiveTurn, { status: 'running' }> } {
  return turn?.live?.status === 'running' && turn.live.token === token
}

function fromResult(result: TurnResult): LiveTurn {
  switch (result.status) {
    case 'answered':
      return {
        status: 'answered', reply: result.reply, elapsedMs: result.elapsedMs, scripted: result.scripted === true,
        ...(result.responseId ? { responseId: result.responseId } : {}),
        ...(result.usage ? { usage: result.usage } : {}),
        tools: [...(result.toolCalls ?? [])],
      }
    case 'needs-connection':
      return { status: 'needs-connection', connectionUrl: result.connectionUrl, elapsedMs: result.elapsedMs, ...(result.server ? { server: result.server } : {}) }
    case 'failed':
      return { status: 'failed', message: result.message, detail: result.detail, elapsedMs: result.elapsedMs }
  }
}

export function turnsReducer(turns: Turns, action: TurnAction): Turns {
  switch (action.type) {
    case 'start':
      return { ...turns, [action.step]: { live: { status: 'running', token: action.token, startedAt: action.at, tools: [] }, fallback: false } }
    case 'tool': {
      const turn = turns[action.step]
      if (!isCurrent(turn, action.token)) return turns
      const tools = turn.live.tools.some((call) => call.id === action.call.id)
        ? turn.live.tools.map((call) => (call.id === action.call.id ? action.call : call))
        : [...turn.live.tools, action.call]
      return { ...turns, [action.step]: { ...turn, live: { ...turn.live, tools } } }
    }
    case 'finish': {
      const turn = turns[action.step]
      if (!isCurrent(turn, action.token)) return turns
      return { ...turns, [action.step]: { ...turn, live: fromResult(action.result) } }
    }
    case 'fail': {
      const turn = turns[action.step]
      if (!isCurrent(turn, action.token)) return turns
      const elapsedMs = Math.max(0, action.at - turn.live.startedAt)
      return { ...turns, [action.step]: { ...turn, live: { status: 'failed', message: action.message, elapsedMs } } }
    }
    case 'stop': {
      const turn = turns[action.step]
      if (!isCurrent(turn, action.token)) return turns
      return { ...turns, [action.step]: { fallback: turn.fallback } }
    }
    case 'fallback': {
      const turn = turns[action.step] ?? { fallback: false }
      return { ...turns, [action.step]: { ...turn, fallback: action.show } }
    }
    case 'reset':
      return {}
  }
}

export function turnPhase(turn: StepTurn | undefined): TurnPhase {
  if (turn?.fallback) return 'answered'
  switch (turn?.live?.status) {
    case undefined:
      return 'none'
    case 'running':
      return 'running'
    case 'answered':
      return 'answered'
    default:
      return 'blocked'
  }
}

export function runningToken(turn: StepTurn | undefined): number | undefined {
  return turn?.live?.status === 'running' ? turn.live.token : undefined
}

export function isRunning(turns: Turns): boolean {
  return Object.values(turns).some((turn) => turn?.live?.status === 'running')
}

// Whole seconds while waiting; one decimal once the answer is in.
export function formatElapsed(ms: number, precise = false): string {
  const seconds = Math.max(0, ms) / 1000
  return precise ? `${seconds.toFixed(1)} s` : `${Math.floor(seconds)} s`
}
