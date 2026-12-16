// What each agent version can use (the context aside's "Connected"), and what an answer actually
// cited ("Used in this answer"). The versions differ only in their tools (contract §10).
import { SERVER_IQ } from '../live/protocol.ts'
import type { IqKey, ParsedReply, RecordKey, ToolCall, Variant } from '../live/types.ts'

export type ContextExtra = 'case' | 'upload'

export interface ConnectionRow {
  key: IqKey
  mark: string
  name: string
  detail: string
  on: boolean
}

// The aside lists the IQs in the click-through's order.
export const IQ_ORDER: readonly IqKey[] = ['work', 'foundry', 'web', 'fabric']

export const IQ_NAMES: Record<IqKey, string> = {
  work: 'Work IQ',
  foundry: 'Foundry IQ',
  fabric: 'Fabric IQ',
  web: 'Web IQ',
}

export const IQ_DETAILS: Record<IqKey, string> = {
  work: 'Outlook mail, as the signed-in user',
  foundry: 'gwm-knowledge',
  web: 'Public regulator context only',
  fabric: 'GWM Client Map',
}

// The aside's marks are the citation prefixes the answers use ([W1], [F1], [D1], [Web1], [C1], [U1]).
export const IQ_MARKS: Record<IqKey, string> = {
  work: 'W',
  foundry: 'F',
  fabric: 'D',
  web: 'Web',
}

const CONNECTED: Record<Variant, readonly IqKey[]> = {
  with_iq: ['work', 'foundry', 'web', 'fabric'],
  no_fabric: ['work', 'foundry', 'web'],
  without_iq: [],
}

export const EXTRA_NAMES: Record<ContextExtra, string> = {
  case: 'Case records',
  upload: 'Uploaded file v3.2',
}

export const EXTRA_MARKS: Record<ContextExtra, string> = {
  case: 'C',
  upload: 'U',
}

export const RECORD_LABELS: Record<RecordKey, string> = {
  basic: 'Elena Fischer · client profile',
  full: 'Case 24-117 · source of wealth',
  raymond: 'Raymond Lim · annual review 26-031',
}

export const UPLOAD_DETAIL = 'Client_documents_guide_v3.2.docx, uploaded 3 Jun 2026'

export function connectedIqs(variant: Variant): IqKey[] {
  return [...CONNECTED[variant]]
}

// Every request carries the case records; only the version without IQ also gets the uploaded copy.
export function contextExtras(variant: Variant): ContextExtra[] {
  return variant === 'without_iq' ? ['case', 'upload'] : ['case']
}

export function connectionRows(variant: Variant): ConnectionRow[] {
  const connected = CONNECTED[variant]
  return IQ_ORDER.map((key) => ({ key, mark: IQ_MARKS[key], name: IQ_NAMES[key], detail: IQ_DETAILS[key], on: connected.includes(key) }))
}

export interface UsedContext {
  iqs: IqKey[]
  extras: ContextExtra[]
}

// The IQs come from the reply's markers (already ordered by the parser); case records and uploads
// are named only when the answer cites them.
export function usedContext(reply: Pick<ParsedReply, 'usedIqs' | 'markers' | 'sources'>): UsedContext {
  const kinds = new Set([...reply.markers.map((marker) => marker.kind), ...reply.sources.map((source) => source.kind)])
  const extras = (['case', 'upload'] as const).filter((kind) => kinds.has(kind))
  return { iqs: [...reply.usedIqs], extras: [...extras] }
}

// The IQ a reported tool call belongs to, by the agent tool's MCP server label.
export function toolName(call: Pick<ToolCall, 'server'>): string {
  const iq = SERVER_IQ[call.server]
  return iq ? IQ_NAMES[iq] : call.server || 'Tool'
}
