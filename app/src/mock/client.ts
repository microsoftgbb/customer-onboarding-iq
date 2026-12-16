// Mock mode only: `npm run dev:mock` (vite --mode mock). live/client.ts imports this module only behind a
// literal import.meta.env.MODE === 'mock', so production builds never contain it. The scripted answers
// stand in for the agents, through the same turn as a live answer.
import { SCRIPTED_ANSWERS } from '../live/scripted.ts'
import { runTurn, type Send, type TurnLog } from '../live/turn.ts'
import type { AgentClient, Identity } from '../live/types.ts'

export const MOCK_IDENTITY: Identity = {
  objectId: '00000000-0000-4000-8000-000000000001',
  tenantId: 'mock',
  fullName: 'Mock presenter',
}

// Long enough for the running state to show.
export const MOCK_DELAY_MS = 1200

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done, { once: true })
  })
}

export interface MockOptions {
  delayMs?: number
  log?: (record: TurnLog) => void
}

export function createMockClient(options: MockOptions = {}): AgentClient {
  const delayMs = options.delayMs ?? MOCK_DELAY_MS
  return {
    mode: 'mock',
    async ask(step, signal, onTool) {
      const send: Send = async (asked, _cid, aborted) => {
        await pause(delayMs, aborted)
        return { status: 'answered', text: SCRIPTED_ANSWERS[asked.id], responseId: `mock-${crypto.randomUUID()}`, toolCalls: [] }
      }
      const result = await runTurn({ step, send, signal, onTool, log: options.log })
      return result.status === 'answered' ? { ...result, scripted: true } : result
    },
  }
}
