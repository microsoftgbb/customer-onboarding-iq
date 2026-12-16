// The answer a step shows: the presenter's scripted fallback, or the live (or offline-mode) reply.
import { parseReply } from '../live/reply.ts'
import { SCRIPTED_ANSWERS } from '../live/scripted.ts'
import type { ParsedReply, StepId, ToolCall, Usage } from '../live/types.ts'
import type { StepTurn } from './turns.ts'

export interface Shown {
  reply: ParsedReply
  // True for the guide's scripted answer, whether chosen as a fallback or served in offline mode.
  scripted: boolean
  fallback: boolean
  elapsedMs?: number
  // Foundry's ID for the run and the MCP calls it reported; absent for scripted answers.
  responseId?: string
  tools?: ToolCall[]
  usage?: Usage
}

const scripted = new Map<StepId, ParsedReply>()

export function scriptedReply(step: StepId): ParsedReply {
  let reply = scripted.get(step)
  if (!reply) {
    reply = parseReply(SCRIPTED_ANSWERS[step])
    scripted.set(step, reply)
  }
  return reply
}

export function shownAnswer(step: StepId, turn: StepTurn | undefined): Shown | undefined {
  if (turn?.fallback) return { reply: scriptedReply(step), scripted: true, fallback: true }
  if (turn?.live?.status !== 'answered') return undefined
  const { reply, scripted: offline, elapsedMs, responseId, tools, usage } = turn.live
  return { reply, scripted: offline, fallback: false, elapsedMs, responseId, tools, ...(usage ? { usage } : {}) }
}
