// The app's only route to the agents: its own server's /api/turns, called with the signed-in user's Foundry token.
// The server builds the request from the step and asks the step's Foundry agent as that user. Only this module
// loads the browser sign-in (live/auth.ts), so the modules it uses stay testable under Node. Mock mode serves the
// scripted answers instead.
import { CONFIG_PATH, TURN_PATH, isPublicConfig, type PublicConfig } from './protocol.ts'
import { readTurnStream } from './stream.ts'
import { runTurn, type Send, type TurnLog } from './turn.ts'
import type { AgentClient, Identity } from './types.ts'

export { CANCELLED } from './turn.ts'

// One value-free record per turn: its correlation ID is the cid in the request tag and the Foundry run's metadata.
const log = (record: TurnLog) => console.info(JSON.stringify(record))

async function publicConfig(): Promise<PublicConfig> {
  const response = await fetch(CONFIG_PATH, { headers: { Accept: 'application/json' }, cache: 'no-store' })
  if (!response.ok) throw new Error(`The app server's sign-in settings are unavailable (HTTP ${response.status}).`)
  const value: unknown = await response.json()
  if (!isPublicConfig(value)) throw new Error('The app server returned invalid sign-in settings.')
  return value
}

export async function loadIdentity(): Promise<Identity> {
  if (import.meta.env.MODE === 'mock') {
    const { MOCK_IDENTITY } = await import('../mock/client.ts')
    return MOCK_IDENTITY
  }
  const { signIn } = await import('./auth.ts')
  return signIn(await publicConfig())
}

// ask never rejects. Each call is a new Foundry run of the step's agent variant; after an abort it resolves at once
// with a failed CANCELLED result (live/turn.ts) and the server stops that run.
export function createAgentClient(): AgentClient {
  if (import.meta.env.MODE === 'mock') {
    return {
      mode: 'mock',
      async ask(step, signal, onTool) {
        const { createMockClient } = await import('../mock/client.ts')
        return createMockClient({ log }).ask(step, signal, onTool)
      },
    }
  }
  const send: Send = async (step, cid, signal, onTool) => {
    const { accessToken } = await import('./auth.ts')
    const response = await fetch(TURN_PATH, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({ step: step.id, cid }),
      cache: 'no-store',
      signal,
    })
    return readTurnStream(response, onTool)
  }
  return {
    mode: 'live',
    ask: (step, signal, onTool) => runTurn({ step, send, signal, onTool, log }),
  }
}
