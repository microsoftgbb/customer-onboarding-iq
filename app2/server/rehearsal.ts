// The scorer and runner behind `npm run rehearse` (server/rehearse.ts). It asks the walkthrough's agent steps through
// the server's own prompt builder and Foundry client, and scores any reply, from this line or the Copilot Studio
// line, against scenario/evals/rehearsal.v1.json the same way, so the two lines can be compared side by side.
// The checks are an aid for the presenter's judgement, not a verdict on wording (scenario/evals/README.md).
import { randomUUID } from 'node:crypto'
import { buildPrompt } from '../src/live/prompt.ts'
import type { ToolCall, TurnOutcome } from '../src/live/protocol.ts'
import { CASE_RECORDS } from '../src/live/records.ts'
import { parseReply } from '../src/live/reply.ts'
import { AGENT_STEPS, AGENT_STEP_IDS } from '../src/live/steps.ts'
import type { StepId, Variant } from '../src/live/types.ts'
import type { ServerConfig } from './config.ts'
import { askAgent, type AgentRun } from './foundry.ts'

export interface Fact {
  fact: string
  anyOf: string[]
}

export interface RehearsalStep {
  id: StepId
  stage: number
  variant: Variant
  keyFacts: Fact[]
  mustNot: Fact[]
  markers: string[]
  tools: string[]
}

export interface Rehearsal {
  variants: Record<Variant, { markers: string[] }>
  steps: RehearsalStep[]
}

// The tool each MCP server label is, as rehearsal.v1.json names them (agents/*/tools/<name>.json).
export const SERVER_TOOLS: Readonly<Record<string, string>> = {
  fabric_iq_client_map: 'FabricIQOntology',
  foundry_iq_knowledge: 'FoundryIQKnowledge',
  web_iq_public_context: 'WebIQPublicContext',
  work_iq_mail: 'WorkIQMail',
}

// One asked or captured turn. tools are the tools that ran, when the line reports them; Studio's connector doesn't.
export interface Reply {
  step: StepId
  run: number
  status: 'answered' | 'needs-consent' | 'failed'
  text?: string
  message?: string
  elapsedMs?: number
  tools?: string[]
  failedTools?: string[]
  responseId?: string
}

// ok is null when the reply holds no evidence for the check, such as tool calls from the Studio line.
export interface Check {
  name: string
  ok: boolean | null
  detail: string
}

export interface Scored extends Reply {
  verdict: 'pass' | 'fail' | 'error'
  checks: Check[]
}

export interface Results {
  format: 'gwm.rehearsal-results.v1'
  label: string
  at: string
  slowMs: number
  replies: Scored[]
}

type Json = Record<string, unknown>

function record(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function facts(value: unknown): value is Fact[] {
  return Array.isArray(value) && value.every((item) => record(item) && typeof item.fact === 'string' && strings(item.anyOf))
}

export function readRehearsal(value: unknown): Rehearsal {
  if (!record(value) || value.format !== 'gwm.rehearsal.v1' || !record(value.variants) || !Array.isArray(value.steps)) {
    throw new Error('Not a gwm.rehearsal.v1 document.')
  }
  const steps = value.steps.map((step: unknown) => {
    if (!record(step) || !AGENT_STEP_IDS.includes(step.id as StepId) || typeof step.stage !== 'number'
      || !facts(step.keyFacts) || !facts(step.mustNot) || !strings(step.markers) || !strings(step.tools)
      || step.variant !== AGENT_STEPS[step.id as StepId].variant) {
      throw new Error(`Rehearsal step ${record(step) ? String(step.id) : '?'} is malformed or differs from the app's steps.`)
    }
    return step as unknown as RehearsalStep
  })
  const variants = value.variants as Json
  for (const variant of ['with_iq', 'no_fabric', 'without_iq']) {
    const entry = variants[variant]
    if (!record(entry) || !strings(entry.markers)) throw new Error(`Rehearsal variant ${variant} is malformed.`)
  }
  return { variants: variants as unknown as Rehearsal['variants'], steps }
}

function prefix(id: string): string {
  return id.replace(/\d+$/, '')
}

function contains(text: string, phrases: readonly string[]): string | undefined {
  const folded = text.toLocaleLowerCase('en')
  return phrases.find((phrase) => folded.includes(phrase.toLocaleLowerCase('en')))
}

export function scoreReply(rehearsal: Rehearsal, reply: Reply, slowMs: number): Scored {
  const step = rehearsal.steps.find((entry) => entry.id === reply.step)
  if (!step) throw new Error(`No rehearsal expectations for step ${reply.step}.`)
  if (reply.status !== 'answered' || !reply.text?.trim()) {
    return { ...reply, verdict: 'error', checks: [{ name: 'answer', ok: false, detail: reply.message ?? reply.status }] }
  }
  const parsed = parseReply(reply.text)
  const missing = step.keyFacts.filter((fact) => !contains(reply.text ?? '', fact.anyOf)).map((fact) => fact.fact)
  // Steps and Sources legitimately quote queries and titles, so forbidden phrases count only in the answer.
  const forbidden = step.mustNot.filter((fact) => contains(parsed.answer, fact.anyOf)).map((fact) => fact.fact)
  const used = new Set(parsed.markers.map((marker) => prefix(marker.id)))
  const cited = new Set([...used, ...parsed.sources.map((source) => prefix(source.id))])
  const allowed = new Set(rehearsal.variants[step.variant].markers)
  const absent = step.markers.filter((marker) => !used.has(marker))
  const foreign = [...cited].filter((marker) => !allowed.has(marker))
  const unsourced = parsed.markers.filter((marker) => !parsed.sources.some((source) => source.id === marker.id)).map((marker) => marker.id)
  const checks: Check[] = [
    { name: 'key facts', ok: !missing.length, detail: missing.length ? `missing: ${missing.join('; ')}` : `${step.keyFacts.length} found` },
    { name: 'must not', ok: !forbidden.length, detail: forbidden.length ? `found: ${forbidden.join('; ')}` : 'none found' },
    {
      name: 'markers',
      ok: !absent.length && !foreign.length,
      detail: [absent.length ? `missing ${absent.join(', ')}` : '', foreign.length ? `outside the variant: ${foreign.join(', ')}` : '']
        .filter(Boolean).join('; ') || ([...used].join(', ') || 'none needed'),
    },
    {
      name: 'sources and steps',
      ok: !unsourced.length && parsed.steps.length > 0,
      detail: [unsourced.length ? `no source line for ${unsourced.join(', ')}` : '', parsed.steps.length ? '' : 'no Steps list']
        .filter(Boolean).join('; ') || `${parsed.sources.length} sources, ${parsed.steps.length} steps`,
    },
  ]
  if (reply.tools) {
    const ran = new Set(reply.tools)
    const notRun = step.tools.filter((tool) => !ran.has(tool))
    const unexpected = step.variant === 'without_iq' ? [...ran] : []
    checks.push({
      name: 'tools',
      ok: !notRun.length && !unexpected.length,
      detail: [notRun.length ? `not run: ${notRun.join(', ')}` : '', unexpected.length ? `unexpected: ${unexpected.join(', ')}` : '',
        reply.failedTools?.length ? `failed: ${reply.failedTools.join(', ')}` : '']
        .filter(Boolean).join('; ') || (reply.tools.join(', ') || 'none'),
    })
  } else {
    checks.push({ name: 'tools', ok: null, detail: 'not recorded by this line: check its Steps list' })
  }
  if (reply.elapsedMs === undefined) {
    checks.push({ name: 'time', ok: null, detail: 'not recorded' })
  } else {
    checks.push({ name: 'time', ok: reply.elapsedMs <= slowMs, detail: `${(reply.elapsedMs / 1000).toFixed(1)} s (limit ${slowMs / 1000} s)` })
  }
  return { ...reply, verdict: checks.some((check) => check.ok === false) ? 'fail' : 'pass', checks }
}

export interface LiveDependencies {
  config: ServerConfig
  // A Foundry token for the person rehearsing, kept in memory only.
  token: () => Promise<string>
  ask?: (run: AgentRun) => Promise<TurnOutcome>
  clock?: () => number
  onTool?: (call: ToolCall) => void
  signal?: AbortSignal
}

// One step, asked as the app's server asks it: the same prompt, agent, metadata and turn budget.
export async function askStep(step: StepId, run: number, dependencies: LiveDependencies): Promise<Reply> {
  const { config } = dependencies
  const ask = dependencies.ask ?? askAgent
  const clock = dependencies.clock ?? Date.now
  const definition = AGENT_STEPS[step]
  const cid = randomUUID()
  const input = buildPrompt(definition, cid, CASE_RECORDS)
  const token = await dependencies.token()
  const started = clock()
  const outcome = await ask({
    endpoint: config.projectEndpoint,
    agent: config.agents[definition.variant],
    token,
    input,
    metadata: { cid, step, variant: definition.variant, purpose: 'rehearsal' },
    signal: dependencies.signal ?? new AbortController().signal,
    timeoutMs: config.turnTimeoutMs,
    onTool: dependencies.onTool ?? (() => {}),
  })
  const elapsedMs = Math.max(0, Math.round(clock() - started))
  const named = (calls: ToolCall[]) => [...new Set(calls.map((call) => SERVER_TOOLS[call.server] ?? call.server))]
  const tools = named(outcome.toolCalls.filter((call) => call.state === 'completed'))
  const failedTools = named(outcome.toolCalls.filter((call) => call.state === 'failed'))
  const base = { step, run, elapsedMs, tools, ...(failedTools.length ? { failedTools } : {}), ...(outcome.responseId ? { responseId: outcome.responseId } : {}) }
  if (outcome.status === 'answered') return { ...base, status: 'answered', text: outcome.text }
  if (outcome.status === 'needs-consent') {
    return { ...base, status: 'needs-consent', message: `Consent needed${outcome.server ? ` for ${outcome.server}` : ''}: open ${outcome.consentUrl}, accept, then rehearse again.` }
  }
  return { ...base, status: 'failed', message: outcome.message }
}

// Replies captured elsewhere, such as from the Copilot Studio line: {"label": "...", "replies": [{"step", "text",
// "elapsedMs"?, "tools"?, "run"?}]}. A reply without tools is scored without the tools check.
export function readCaptured(value: unknown): { label?: string; replies: Reply[] } {
  if (!record(value) || !Array.isArray(value.replies)) throw new Error('Captured replies need a "replies" array.')
  const runs = new Map<string, number>()
  const replies = value.replies.map((entry: unknown, index): Reply => {
    if (!record(entry) || !AGENT_STEP_IDS.includes(entry.step as StepId) || typeof entry.text !== 'string') {
      throw new Error(`Captured reply ${index + 1} needs a walkthrough "step" and its "text".`)
    }
    if (entry.elapsedMs !== undefined && (typeof entry.elapsedMs !== 'number' || entry.elapsedMs < 0)) {
      throw new Error(`Captured reply ${index + 1} has an invalid elapsedMs.`)
    }
    if (entry.tools !== undefined && !strings(entry.tools)) throw new Error(`Captured reply ${index + 1} has invalid tools.`)
    const step = entry.step as StepId
    const run = typeof entry.run === 'number' ? entry.run : (runs.get(step) ?? 0) + 1
    runs.set(step, run)
    return {
      step, run, status: 'answered', text: entry.text,
      ...(entry.elapsedMs === undefined ? {} : { elapsedMs: entry.elapsedMs as number }),
      ...(entry.tools === undefined ? {} : { tools: entry.tools as string[] }),
    }
  })
  return { ...(typeof value.label === 'string' ? { label: value.label } : {}), replies }
}

export function readResults(value: unknown): Results {
  if (!record(value) || value.format !== 'gwm.rehearsal-results.v1' || typeof value.label !== 'string' || !Array.isArray(value.replies)) {
    throw new Error('Not a gwm.rehearsal-results.v1 file.')
  }
  return value as unknown as Results
}

function seconds(reply: Reply): string {
  return reply.elapsedMs === undefined ? '–' : `${(reply.elapsedMs / 1000).toFixed(1)} s`
}

export function summarize(results: Results): string {
  const lines = [`${results.label}: ${results.replies.length} turn(s), time limit ${results.slowMs / 1000} s`]
  for (const reply of results.replies) {
    lines.push(`${reply.step.padEnd(13)} run ${reply.run}  ${reply.verdict.toUpperCase().padEnd(5)} ${seconds(reply).padStart(8)}`)
    for (const check of reply.checks) {
      const mark = check.ok === null ? '·' : check.ok ? '✓' : '✗'
      lines.push(`    ${mark} ${check.name}: ${check.detail}`)
    }
  }
  const passed = results.replies.filter((reply) => reply.verdict === 'pass').length
  lines.push(`${passed}/${results.replies.length} passed`)
  return lines.join('\n')
}

function median(values: number[]): number | undefined {
  if (!values.length) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// Per step: each line's passes out of its runs and its median time.
export function compare(first: Results, second: Results): string {
  const column = (results: Results, step: StepId) => {
    const runs = results.replies.filter((reply) => reply.step === step)
    if (!runs.length) return '–'
    const passed = runs.filter((reply) => reply.verdict === 'pass').length
    const time = median(runs.flatMap((reply) => (reply.elapsedMs === undefined ? [] : [reply.elapsedMs])))
    return `${passed}/${runs.length} pass${time === undefined ? '' : `, ${(time / 1000).toFixed(1)} s`}`
  }
  const width = Math.max(first.label.length, 22)
  const lines = [`${'step'.padEnd(13)} ${first.label.padEnd(width)} ${second.label}`]
  for (const step of AGENT_STEP_IDS) {
    if (!first.replies.some((reply) => reply.step === step) && !second.replies.some((reply) => reply.step === step)) continue
    lines.push(`${step.padEnd(13)} ${column(first, step).padEnd(width)} ${column(second, step)}`)
  }
  return lines.join('\n')
}
