// The request the app sends an agent (contract §11): a tag line, the case records, the files uploaded to
// the agent (the without-IQ variant only), the tools the variant has and the guide's question, verbatim.
// Deterministic, with \n line endings.
import type { AgentStep, CaseRecords, Variant } from './types.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const STEP_ID = /^c[1-5]\.[a-z]+$/
// Named in the request so a variant never cites or claims a tool it lacks.
export const VARIANT_TOOLS: Record<Variant, string> = {
  with_iq: 'Work IQ mail, Foundry IQ knowledge, Fabric IQ client map, Web IQ public context',
  no_fabric: 'Work IQ mail, Foundry IQ knowledge, Web IQ public context',
  without_iq: 'none',
}

function block(text: string): string {
  return text.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trimEnd()).join('\n').trim()
}

export function buildPrompt(step: AgentStep, correlationId: string, records: CaseRecords): string {
  if (!UUID.test(correlationId)) throw new Error('The correlation ID must be a lowercase UUID.')
  if (!STEP_ID.test(step.id) || !Object.hasOwn(VARIANT_TOOLS, step.variant)) throw new Error(`Unknown agent step ${step.id}.`)
  if (!DATE.test(records.asOf)) throw new Error('The case records need an ISO reference date (asOf).')
  const record = block(records.records[step.record]?.text ?? '')
  const question = block(step.question)
  if (!record) throw new Error(`The case records have no "${step.record}" block.`)
  if (!question) throw new Error(`Step ${step.id} has no question.`)
  const parts = [
    `[gwm format=v1 cid=${correlationId} step=${step.id} variant=${step.variant} asof=${records.asOf}]\nCase records (demo):\n${record}`,
  ]
  if (step.variant === 'without_iq') {
    const uploaded = block(records.uploadedFiles?.text ?? '')
    if (!uploaded) throw new Error('The case records have no uploaded-files block for the without-IQ agent.')
    parts.push(`Files uploaded to this agent:\n${uploaded}`)
  }
  parts.push(`Tools in this version: ${VARIANT_TOOLS[step.variant]}`)
  parts.push(`Question:\n${question}`)
  return parts.join('\n\n')
}
