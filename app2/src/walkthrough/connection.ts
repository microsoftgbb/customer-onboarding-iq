// Signs in and creates the agent client once for the whole walkthrough. A failed attempt is
// forgotten, so the next ask (or Retry) tries again.
import { createAgentClient, loadIdentity } from '../live/client.ts'
import type { AgentClient, Identity } from '../live/types.ts'

export interface Connection {
  identity: Identity
  client: AgentClient
}

// Sign-in redirects away and back; a sign-in that neither finishes nor redirects in time has stalled.
const SIGN_IN_TIMEOUT_MS = 60_000
const SIGN_IN_TIMEOUT = 'Signing in took too long. Reload the page to sign in again, then retry.'

let pending: Promise<Connection> | undefined

function signIn(): Promise<Identity> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(SIGN_IN_TIMEOUT)), SIGN_IN_TIMEOUT_MS)
    Promise.resolve()
      .then(() => loadIdentity())
      .then(resolve, reject)
      .finally(() => clearTimeout(timer))
  })
}

export function connect(): Promise<Connection> {
  if (!pending) {
    const attempt = signIn().then((identity) => ({ identity, client: createAgentClient() }))
    pending = attempt
    attempt.catch(() => {
      if (pending === attempt) pending = undefined
    })
  }
  return pending
}
