// The walkthrough's chapters and sixteen stages (contract §12): the click-through's order and talk
// track, adapted to the live design (lean plan §3). Agent stages name a live step from live/steps.ts.
import { AGENT_STEPS } from '../live/steps.ts'
import type { IqKey, StepId, Variant } from '../live/types.ts'

export type Tone = 'bad' | 'mid' | 'good'
export type ChapterKind = 'intro' | 'context' | 'policy' | 'border' | 'wealth' | 'lessons' | 'summary'

export interface Chapter {
  title: string
  // The sidebar and footer name.
  short: string
  sub: string
  kind: ChapterKind
  // The chapter's first and last stage index.
  start: number
  end: number
  time: string
  iq: IqKey[]
  say: string
  do: string
  land: string
}

export interface Outcome {
  value: string
  caption: [string, string]
}

export interface AgentStage {
  type: 'agent'
  chapter: number
  label: string
  step: StepId
  tone: Tone
  // The primary button once the stage has an answer.
  next: string
  verdict: string
  outcome?: Outcome
}

export interface PageStage {
  type: 'intro' | 'knowledge' | 'map' | 'summary'
  chapter: number
  label: string
}

export type Stage = AgentStage | PageStage

export interface Persona {
  name: string
  initials: string
  role: string
  avatar: '' | 'teal' | 'purple'
}

export const REFERENCE_DATE = '11 Nov 2026'
export const REFERENCE_DATE_LONG = '11 November 2026'

export const CHAPTERS: Chapter[] = [
  {
    title: 'The client and the context', short: 'Overview', sub: 'The story', kind: 'intro', start: 0, end: 0,
    time: '0:00 – 5:00', iq: [],
    say: "Most of you have tried AI assistants: they write well, but they don't know your world. Today isn't about a smarter model; it's about the right context. Everything is fictional. Elena sold Fabrikam Robotics in March and moves to Singapore on 1 December. We follow Marco, Sofia and Daniel through five moments where context matters.",
    do: 'Show the story and the four IQs. Explain that every answer comes live from one Foundry agent in three versions (with IQ, without Fabric IQ and without IQ), with the same model, instructions and question, and that the scripted answer from the guide is one click away.',
    land: 'Same agent, same model. The only difference today is the context it can use.',
  },
  {
    title: 'Missing client context', short: 'Client context', sub: 'Avoid asking twice', kind: 'context', start: 1, end: 2,
    time: '5:00 – 10:00', iq: ['work'],
    say: "The first draft asks Elena for the sale agreement the team received on 7 October, and offers a Zurich meeting after her move. The second gets both right, because Work IQ can read Marco's mail: his note about the agreement and the recap of the 14 October call, and only what Marco can already open.",
    do: 'As Marco, ask the version without IQ, then the same question with IQ. Open W1 and W2, then View trace to show the steps the agent reported.',
    land: 'Work IQ gives the agent what the team already knows, without anyone copying and pasting.',
  },
  {
    title: 'Current applicable policy', short: 'Current policy', sub: 'Use the approved version', kind: 'policy', start: 3, end: 4,
    time: '10:00 – 15:00', iq: ['foundry', 'work'],
    say: "Someone uploaded the instruction into an agent in June. The instruction changed; the copy didn't. The old copy says six months. Version 4.0, section 3.2, says three months from 1 November. With Foundry IQ every agent reads one shared knowledge base built from the governed bank-instructions folder, with the archive left out.",
    do: 'Compare the two answers. Open F1 at section 3.2, then Configuration for the shared sources and the three uploaded copies. The reference date is fixed at 11 November 2026.',
    land: 'One source of truth, owned by the people who own the instruction, and every answer shows the exact section.',
  },
  {
    title: 'Cross-border requirements', short: 'Cross-border', sub: 'Attach the missing source', kind: 'border', start: 5, end: 8,
    time: '15:00 – 21:00', iq: ['foundry', 'work', 'web'],
    say: "Without IQ the answer is yes to both, which breaks two Singapore rules. With IQ but no country guide, the agent says so and doesn't guess. We attach one source to the shared knowledge base, without touching the agent, and ask again. Elena's email makes section 6 relevant, and Web IQ adds one line of public context from the regulator, labelled as not a bank rule.",
    do: "Show the first two answers. In the Foundry portal, attach Country guides to gwm-knowledge (Published folder only; Drafts and Archive excluded; hourly), confirm it here, then ask again. Open the Singapore guide and Elena's email. Plan B: the scripted answer.",
    land: 'Add knowledge once, in one place, and every agent becomes smarter at the same moment.',
  },
  {
    title: 'Source-of-wealth evidence', short: 'Wealth evidence', sub: 'Find the missing CHF 6.2m', kind: 'wealth', start: 9, end: 12,
    time: '21:00 – 29:00', iq: ['foundry', 'fabric'],
    say: "Elena says she sold her company for 48 million. Did the money she should have received actually arrive? Without IQ, 23.0 million looks unexplained. With Foundry IQ the agent applies the Evidence guide to the signed agreement: 31.2 was due, but it still finds only 25.0. Fabric IQ adds the bank's definitions: joint accounts count and own transfers don't, so 25.0 plus 6.2 matches.",
    do: 'Walk through the three answers, then open the account map. Click Elena, the joint account and the CHF 6.2m payment. Show the three definitions and the data bindings.',
    land: "Documents give the agent the rules. Fabric IQ gives it the facts, in the bank's own language.",
  },
  {
    title: 'Review lessons not reused', short: 'Review lessons', sub: 'Apply a lesson across desks', kind: 'lessons', start: 13, end: 14,
    time: '29:00 – 34:00', iq: ['foundry'],
    say: "Daniel in Singapore checks Raymond Lim's file. The review board approved lesson L-2025-014 on 20 October and saved it in the Published folder. Nobody changed the agent: it was published before the lesson existed, yet the answer changes from complete to not yet.",
    do: 'Show the two answers. Open L1, then Configuration: only the Published lessons folder is connected; the drafts are not.',
    land: 'A lesson learned once is used everywhere, from the next hour onwards.',
  },
  {
    title: 'Better context. More defensible answers.', short: 'What changes', sub: 'Close and discuss', kind: 'summary', start: 15, end: 15,
    time: '34:00 – 38:00', iq: ['work', 'foundry', 'fabric', 'web'],
    say: "Five moments, one idea. We didn't build smarter agents; we gave them better context: Work IQ for what's happening in our work, Foundry IQ for approved knowledge, Fabric IQ for business data with a shared meaning, Web IQ for public context. Knowledge stays where it lives, owners stay in charge, and every answer shows its sources.",
    do: 'Recap the five outcomes. Suggest a short pilot with one desk and one analyst team. Use the Q&A for storage, permissions or availability.',
    land: 'Agents are only as good as their context. Microsoft IQ is how they get it, safely.',
  },
]

export const STAGES: Stage[] = [
  { type: 'intro', chapter: 0, label: 'Overview' },
  {
    type: 'agent', chapter: 1, label: 'Without IQ', step: 'c1.without', tone: 'bad', next: 'Connect Work IQ',
    verdict: 'Asks for a document the team already received and misses the move to Singapore.',
  },
  {
    type: 'agent', chapter: 1, label: 'With Work IQ', step: 'c1.with', tone: 'good', next: 'Next: current policy',
    verdict: 'Recognises what the team already has and what the client already said.',
  },
  {
    type: 'agent', chapter: 2, label: 'Without IQ', step: 'c2.without', tone: 'bad', next: 'Use Foundry IQ',
    verdict: 'Uses the superseded six-month rule. Version 4.0 took effect on 1 November.',
  },
  {
    type: 'agent', chapter: 2, label: 'With Foundry IQ', step: 'c2.with', tone: 'good', next: 'Next: cross-border',
    verdict: 'Uses the rule that applies on the demo date and cites the approved version.',
  },
  {
    type: 'agent', chapter: 3, label: 'Without IQ', step: 'c3.without', tone: 'bad', next: 'Try IQ without the guide',
    verdict: 'Confident advice without the approved Singapore rules.',
  },
  {
    type: 'agent', chapter: 3, label: 'IQ: source missing', step: 'c3.missing', tone: 'mid', next: 'Attach country guides',
    verdict: 'The safe intermediate answer: it says the approved source is missing instead of guessing.',
    outcome: { value: 'No guessing', caption: ['The approved source it needs is not attached.', 'Next, attach it to the shared knowledge base.'] },
  },
  { type: 'knowledge', chapter: 3, label: 'Attach the source' },
  {
    type: 'agent', chapter: 3, label: 'IQ: source attached', step: 'c3.connected', tone: 'good', next: 'Next: wealth evidence',
    verdict: "The approved guide supplies the rules and Elena's email shows which ones apply. Public context is labelled, not a bank rule.",
  },
  {
    type: 'agent', chapter: 4, label: '1. No IQ', step: 'c4.noiq', tone: 'bad', next: 'Add Foundry IQ',
    verdict: 'A false alarm: compares the headline price with the receipt in one account.',
    outcome: { value: 'CHF 23.0m', caption: ['Reported as unexplained', 'Wrong expected amount; one account only'] },
  },
  {
    type: 'agent', chapter: 4, label: '2. + Foundry IQ', step: 'c4.nofabric', tone: 'mid', next: 'Add Fabric IQ',
    verdict: 'The amount due is now right, but the joint account is still missing.',
    outcome: { value: 'CHF 6.2m', caption: ['Still reported as missing', 'Without the client map, only the personal account counts'] },
  },
  {
    type: 'agent', chapter: 4, label: '3. + Fabric IQ', step: 'c4.fabric', tone: 'good', next: 'Explore the account map',
    verdict: "The proceeds reconcile. This supports the analyst's review; it doesn't approve anything.",
    outcome: { value: 'CHF 31.2m', caption: ['Due and received', 'The CHF 2.0m own transfer is excluded'] },
  },
  { type: 'map', chapter: 4, label: 'Explore the map' },
  {
    type: 'agent', chapter: 5, label: 'Without IQ', step: 'c5.without', tone: 'bad', next: 'Use approved lessons',
    verdict: 'Misses the approved review lesson and repeats an earlier evidence gap.',
  },
  {
    type: 'agent', chapter: 5, label: 'With Foundry IQ', step: 'c5.with', tone: 'good', next: 'See the outcomes',
    verdict: 'A lesson approved on 20 October changes the review without changing the agent.',
  },
  { type: 'summary', chapter: 6, label: 'Outcomes' },
]

export const STAGE_COUNT = STAGES.length
export const KNOWLEDGE_STAGE = STAGES.findIndex((stage) => stage.type === 'knowledge')
export const MAP_STAGE = STAGES.findIndex((stage) => stage.type === 'map')

export const AGENT_NAMES: Record<Variant, string> = {
  with_iq: 'GWM assistant – with IQ',
  no_fabric: 'GWM assistant – no Fabric IQ',
  without_iq: 'GWM assistant – without IQ',
}

export const VARIANT_LABELS: Record<Variant, string> = {
  with_iq: 'With IQ',
  no_fabric: 'No Fabric IQ',
  without_iq: 'Without IQ',
}

// Marco, Sofia and Daniel are labels: one presenter account asks every question (lean plan D3).
export const PERSONAS: Record<string, Persona> = {
  'Marco Brunner': { name: 'Marco Brunner', initials: 'MB', role: 'Client advisor, Zurich', avatar: '' },
  'Sofia Keller': { name: 'Sofia Keller', initials: 'SK', role: 'Analyst, case 24-117', avatar: 'teal' },
  'Daniel Tan': { name: 'Daniel Tan', initials: 'DT', role: 'Client advisor, Singapore', avatar: 'purple' },
}

export function isAgentStage(stage: Stage | undefined): stage is AgentStage {
  return stage?.type === 'agent'
}

export function stageAt(index: number): Stage {
  return STAGES[Math.min(Math.max(index, 0), STAGE_COUNT - 1)]
}

export function chapterAt(index: number): Chapter {
  return CHAPTERS[stageAt(index).chapter]
}

export function agentStageIndex(step: StepId): number {
  return STAGES.findIndex((stage) => isAgentStage(stage) && stage.step === step)
}

// The earlier agent stage in the same chapter, shown beside this one by "Compare answers".
export function comparisonIndex(index: number): number | null {
  const stage = STAGES[index]
  if (!isAgentStage(stage)) return null
  for (let other = index - 1; other >= 0; other -= 1) {
    const candidate = STAGES[other]
    if (candidate.chapter !== stage.chapter) break
    if (isAgentStage(candidate)) return other
  }
  return null
}

// The person a chapter follows: the persona of its first agent step.
export function chapterPersona(chapter: number): Persona | undefined {
  const first = STAGES.find((stage): stage is AgentStage => isAgentStage(stage) && stage.chapter === chapter)
  return first ? PERSONAS[AGENT_STEPS[first.step].persona] : undefined
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts
  return letters.map((part) => part[0].toUpperCase()).join('') || '?'
}
