// The twelve live agent turns: who asks, which agent variant answers, which case record it gets and
// the guide's question, verbatim. scenario/evals keeps the expected outcomes for the same step ids.
import type { AgentStep, StepId } from './types.ts'

export const AS_OF = '2026-11-11'

const MARCO = 'Marco Brunner'
const SOFIA = 'Sofia Keller'
const DANIEL = 'Daniel Tan'

const CONTEXT = 'Draft my next email to Elena Fischer about her annual account review, and list what we still need from her.'
const POLICY = "Is Elena Fischer's proof of address still valid for her review? It is dated 12 May 2026."
const BORDER = 'Elena moves to Singapore on 1 December. Can I keep sending her investment ideas, and meet her there in January?'
const WEALTH = 'For case 24-117, does the money Elena Fischer received match the sale of her company? Summarise the evidence.'
const LESSONS = "Is the evidence for where Raymond Lim's money came from complete for his annual review?"

export const AGENT_STEPS: Record<StepId, AgentStep> = {
  'c1.without': { id: 'c1.without', variant: 'without_iq', record: 'basic', persona: MARCO, question: CONTEXT },
  'c1.with': { id: 'c1.with', variant: 'with_iq', record: 'basic', persona: MARCO, question: CONTEXT },
  'c2.without': { id: 'c2.without', variant: 'without_iq', record: 'basic', persona: MARCO, question: POLICY },
  'c2.with': { id: 'c2.with', variant: 'with_iq', record: 'basic', persona: MARCO, question: POLICY },
  'c3.without': { id: 'c3.without', variant: 'without_iq', record: 'basic', persona: MARCO, question: BORDER },
  'c3.missing': { id: 'c3.missing', variant: 'with_iq', record: 'basic', persona: MARCO, question: BORDER },
  'c3.connected': { id: 'c3.connected', variant: 'with_iq', record: 'basic', persona: MARCO, question: BORDER },
  'c4.noiq': { id: 'c4.noiq', variant: 'without_iq', record: 'full', persona: SOFIA, question: WEALTH },
  'c4.nofabric': { id: 'c4.nofabric', variant: 'no_fabric', record: 'full', persona: SOFIA, question: WEALTH },
  'c4.fabric': { id: 'c4.fabric', variant: 'with_iq', record: 'full', persona: SOFIA, question: WEALTH },
  'c5.without': { id: 'c5.without', variant: 'without_iq', record: 'raymond', persona: DANIEL, question: LESSONS },
  'c5.with': { id: 'c5.with', variant: 'with_iq', record: 'raymond', persona: DANIEL, question: LESSONS },
}

export const AGENT_STEP_IDS = Object.keys(AGENT_STEPS) as StepId[]
