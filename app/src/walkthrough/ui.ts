// Shared UI state shapes and small pure helpers for the walkthrough components.
import type { Identity, SourceLine, StepId, ToolCall } from '../live/types.ts'
import { EVIDENCE, type EvidenceId } from './content.ts'

export type Session =
  | { status: 'connecting' }
  | { status: 'connected'; identity: Identity; mode: 'live' | 'mock' }
  | { status: 'error'; message: string }

export type DialogEntry =
  | { kind: 'evidence'; id: EvidenceId }
  | { kind: 'library' }
  // A cited source line, captured when its chip was clicked.
  | { kind: 'marker'; step: StepId; marker: string; section?: string; line?: SourceLine; scripted: boolean }
  | { kind: 'trace'; step: StepId; steps: string[]; scripted: boolean; responseId?: string; tools?: ToolCall[] }
  | { kind: 'setup'; stage: number }
  | { kind: 'qa' }
  | { kind: 'help' }
  | { kind: 'reset' }
  | { kind: 'attach' }

export function dialogTitle(entry: DialogEntry): string {
  switch (entry.kind) {
    case 'evidence':
      return EVIDENCE[entry.id].title
    case 'library':
      return 'Evidence library'
    case 'marker':
      return `Cited source ${entry.marker}`
    case 'trace':
      return 'How this answer was assembled'
    case 'setup':
      return 'Behind the answer'
    case 'qa':
      return 'Questions and answers'
    case 'help':
      return 'How to use this walkthrough'
    case 'reset':
      return 'Restart the demo?'
    case 'attach':
      return 'Confirm that Country guides is attached'
  }
}

export function isWide(entry: DialogEntry): boolean {
  return entry.kind === 'library' || entry.kind === 'setup'
}

// Only web links leave the app; anything else an agent writes stays text.
export function safeUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : undefined
  } catch {
    return undefined
  }
}

// A chip reads "F1§3.2": the section after the sign, if any.
export function chipSection(text: string): string | undefined {
  const at = text.indexOf('§')
  if (at < 0) return undefined
  return text.slice(at + 1).trim() || undefined
}

export function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}
