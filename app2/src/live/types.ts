// The interface between the walkthrough UI (app/src/walkthrough) and the live agent layer (app/src/live).
// Both sides compile against it.
import type { ToolCall, Usage } from './protocol.ts'

export type { ToolCall, Usage } from './protocol.ts'

export type Variant = 'with_iq' | 'no_fabric' | 'without_iq'
export type RecordKey = 'basic' | 'full' | 'raymond'
export type IqKey = 'work' | 'foundry' | 'fabric' | 'web'
export type SourceKind = IqKey | 'case' | 'upload'

export type StepId =
  | 'c1.without' | 'c1.with'
  | 'c2.without' | 'c2.with'
  | 'c3.without' | 'c3.missing' | 'c3.connected'
  | 'c4.noiq' | 'c4.nofabric' | 'c4.fabric'
  | 'c5.without' | 'c5.with'

export interface AgentStep {
  id: StepId
  variant: Variant
  record: RecordKey
  persona: string
  question: string
}

export interface CaseRecords {
  asOf: string
  records: Record<RecordKey, { title: string; text: string }>
  uploadedFiles: { title: string; text: string }
}

export interface Marker {
  // As written in the reply: 'W1', 'F2', 'Web1'.
  id: string
  kind: SourceKind
  // '3.2' for [F1 §3.2].
  section?: string
}

export interface SourceLine {
  id: string
  kind: SourceKind
  // The line after the marker, as plain text.
  text: string
  url?: string
}

export interface ParsedReply {
  // The Markdown before the Sources and Steps sections.
  answer: string
  sources: SourceLine[]
  steps: string[]
  // Unique, in order of first appearance in the answer.
  markers: Marker[]
  // The IQs cited in the answer or its sources, always ordered work, foundry, fabric, web.
  usedIqs: IqKey[]
}

export interface Identity {
  objectId: string
  tenantId: string
  fullName: string
}

// responseId is Foundry's ID for the agent run, which its traces show; toolCalls are the MCP calls Foundry
// reported while it answered. needs-connection carries the consent link a tool's server asked the user to open.
export type TurnResult =
  | { status: 'answered'; reply: ParsedReply; raw: string; elapsedMs: number; responseId?: string; toolCalls?: ToolCall[]; usage?: Usage; scripted?: boolean }
  | { status: 'needs-connection'; connectionUrl: string; elapsedMs: number; server?: string }
  | { status: 'failed'; message: string; detail?: string; elapsedMs: number }

export interface AgentClient {
  readonly mode: 'live' | 'mock'
  // onTool receives each tool call as Foundry starts and finishes it, while the turn runs.
  ask(step: AgentStep, signal?: AbortSignal, onTool?: (call: ToolCall) => void): Promise<TurnResult>
}
