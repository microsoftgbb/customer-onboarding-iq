// The app's own wire format between the browser (live/client.ts) and its server (app/server/turn.ts): one POST per
// question, answered as newline-delimited JSON events. Pure types and checks, so both sides and the Node tests use it.
import type { IqKey, StepId } from './types.ts'

export const TURN_PATH = '/api/turns'
export const CONFIG_PATH = '/api/config'

// The Foundry agents' MCP server labels (agents/*/tools/*.json) and the IQ each one is.
export const SERVER_IQ: Readonly<Record<string, IqKey>> = {
  work_iq_mail: 'work',
  foundry_iq_knowledge: 'foundry',
  fabric_iq_client_map: 'fabric',
  web_iq_public_context: 'web',
}

export interface TurnRequest {
  step: StepId
  // The request tag's cid: a lowercase UUID the browser picks, so its log line and Foundry's trace correlate.
  cid: string
}

export type ToolState = 'running' | 'completed' | 'failed'

// One MCP tool call Foundry ran during the turn, as its stream reported it. Never logged with its arguments.
export interface ToolCall {
  id: string
  server: string
  tool: string
  state: ToolState
  ms?: number
  // The call's arguments, shortened: the presenter can check that a Web IQ query names no client.
  arguments?: string
  error?: string
}

// The model tokens Foundry reports for the whole run, tool rounds included.
export interface Usage {
  input: number
  output: number
  total: number
  reasoning?: number
  cached?: number
}

export type TurnOutcome =
  | { status: 'answered'; text: string; responseId?: string; toolCalls: ToolCall[]; usage?: Usage }
  | { status: 'needs-consent'; consentUrl: string; server?: string; responseId?: string; toolCalls: ToolCall[] }
  | { status: 'failed'; message: string; code?: string; responseId?: string; toolCalls: ToolCall[] }

export type TurnEvent =
  | { type: 'tool'; call: ToolCall }
  | { type: 'heartbeat' }
  | { type: 'result'; outcome: TurnOutcome }

// What GET /api/config returns: only public sign-in settings.
export interface PublicConfig {
  tenantId: string
  clientId: string
  scopes: string[]
}

export const FOUNDRY_SCOPE = 'https://ai.azure.com/user_impersonation'
export const ARGUMENTS_LIMIT = 400

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): value is string {
  return typeof value === 'string'
}

export function isPublicConfig(value: unknown): value is PublicConfig {
  return record(value) && text(value.tenantId) && GUID.test(value.tenantId) && text(value.clientId) && GUID.test(value.clientId)
    && Array.isArray(value.scopes) && value.scopes.length > 0 && value.scopes.every(text)
}

function isToolCall(value: unknown): value is ToolCall {
  return record(value) && text(value.id) && text(value.server) && text(value.tool)
    && (value.state === 'running' || value.state === 'completed' || value.state === 'failed')
    && (value.ms === undefined || (typeof value.ms === 'number' && Number.isFinite(value.ms) && value.ms >= 0))
    && (value.arguments === undefined || text(value.arguments))
    && (value.error === undefined || text(value.error))
}

function count(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isUsage(value: unknown): boolean {
  return record(value) && count(value.input) && count(value.output) && count(value.total)
    && (value.reasoning === undefined || count(value.reasoning)) && (value.cached === undefined || count(value.cached))
}

function isOutcome(value: unknown): value is TurnOutcome {
  if (!record(value) || !Array.isArray(value.toolCalls) || !value.toolCalls.every(isToolCall)) return false
  if (value.responseId !== undefined && !text(value.responseId)) return false
  switch (value.status) {
    case 'answered':
      return text(value.text) && (value.usage === undefined || isUsage(value.usage))
    case 'needs-consent':
      return text(value.consentUrl) && (value.server === undefined || text(value.server))
    case 'failed':
      return text(value.message) && (value.code === undefined || text(value.code))
    default:
      return false
  }
}

// One line of the stream, or an error: the browser never trusts an unrecognized shape.
export function parseTurnEvent(line: string): TurnEvent {
  let value: unknown
  try {
    value = JSON.parse(line)
  } catch {
    throw new Error('The app server sent an unreadable event.')
  }
  if (record(value)) {
    if (value.type === 'heartbeat') return { type: 'heartbeat' }
    if (value.type === 'tool' && isToolCall(value.call)) return { type: 'tool', call: value.call }
    if (value.type === 'result' && isOutcome(value.outcome)) return { type: 'result', outcome: value.outcome }
  }
  throw new Error('The app server sent an unrecognized event.')
}

export function isTurnRequest(value: unknown, steps: readonly string[]): value is TurnRequest {
  return record(value) && Object.keys(value).every((key) => key === 'step' || key === 'cid')
    && text(value.step) && steps.includes(value.step) && text(value.cid) && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value.cid)
}
