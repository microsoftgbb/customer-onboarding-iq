import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseReply, renderInline, renderMarkdown } from '../src/live/reply.ts'
import { SCRIPTED_ANSWERS } from '../src/live/scripted.ts'
import { AGENT_STEPS, AGENT_STEP_IDS } from '../src/live/steps.ts'
import type { Marker, SourceKind, StepId, Variant } from '../src/live/types.ts'
import { assertSafe } from './safe-html.ts'

const parsed = (id: StepId) => parseReply(SCRIPTED_ANSWERS[id])
const kinds = (id: StepId) => new Set<SourceKind>([...parsed(id).markers, ...parsed(id).sources].map((item) => item.kind))
const cited = (id: StepId) => parsed(id).markers.map((marker: Marker) => (marker.section ? `${marker.id} §${marker.section}` : marker.id))
const source = (id: StepId, marker: string) => parsed(id).sources.find((line) => line.id === marker)

// What each variant can reach: the without-IQ agent has only the request's case records and uploaded file.
const REACH: Record<Variant, readonly SourceKind[]> = {
  without_iq: ['case', 'upload'],
  no_fabric: ['case', 'work', 'foundry', 'web'],
  with_iq: ['case', 'work', 'foundry', 'fabric', 'web'],
}

test('every agent step has a scripted answer with Sources and Steps, and every marker has its source line', () => {
  assert.deepEqual(Object.keys(SCRIPTED_ANSWERS).sort(), [...AGENT_STEP_IDS].sort())
  for (const id of AGENT_STEP_IDS) {
    const reply = parsed(id)
    assert.ok(reply.answer.length > 40, id)
    assert.ok(reply.sources.length > 0, id)
    assert.ok(reply.steps.length >= 3, id)
    assert.doesNotMatch(reply.answer, /^\s*(sources|steps)\s*:?\s*$/im, id)
    const listed = new Set(reply.sources.map((line) => line.id))
    for (const marker of reply.markers) assert.ok(listed.has(marker.id), `${id}: ${marker.id} has no source line`)
    for (const line of reply.sources) assert.ok(line.text.length > 10, `${id}: ${line.id}`)
  }
})

test('each answer cites only what its variant can reach', () => {
  for (const id of AGENT_STEP_IDS) {
    const reach = REACH[AGENT_STEPS[id].variant]
    for (const kind of kinds(id)) assert.ok(reach.includes(kind), `${id} cites ${kind}`)
    assert.equal(kinds(id).has('upload'), AGENT_STEPS[id].variant === 'without_iq' && id === 'c2.without', `${id}: the uploaded v3.2 copy`)
    assert.equal(kinds(id).has('web'), id === 'c3.connected', `${id}: Web IQ is public context in Challenge 3 only`)
    assert.equal(kinds(id).has('fabric'), id === 'c4.fabric', `${id}: Fabric IQ`)
  }
  assert.deepEqual(parsed('c4.fabric').usedIqs, ['foundry', 'fabric'])
  assert.deepEqual(parsed('c3.connected').usedIqs, ['work', 'foundry', 'web'])
  assert.deepEqual(parsed('c4.nofabric').usedIqs, ['foundry'])
})

test('highlights follow the guide: baselines wrong, IQ answers right, partial answers in between', () => {
  for (const id of AGENT_STEP_IDS) {
    const raw = SCRIPTED_ANSWERS[id]
    const tone = AGENT_STEPS[id].variant === 'without_iq' ? 'bad' : ['c3.missing', 'c4.nofabric'].includes(id) ? 'mid' : 'good'
    assert.ok(raw.includes(`[[${tone}: `), `${id} highlights as ${tone}`)
    for (const other of ['good', 'bad', 'mid'].filter((value) => value !== tone)) assert.ok(!raw.includes(`[[${other}:`), `${id} has no ${other} highlight`)
  }
})

test('Challenge 1: the baseline asks again; with IQ, the two emails show what the team knows', () => {
  assert.match(parsed('c1.without').answer, /send us a copy of the signed agreement[\s\S]*Zurich office in January/)
  const answer = parsed('c1.with').answer
  assert.match(answer, /received on 7 October\]\] \[W1\]/)
  assert.match(answer, /moving to Singapore on 1 December\]\] \[W2\]/)
  assert.match(source('c1.with', 'W1')?.text ?? '', /Marco Brunner · 7 Oct 2026 · Signed sale agreement received – Elena Fischer/)
  assert.match(source('c1.with', 'W2')?.text ?? '', /14 Oct 2026 · Recap: review call with Elena Fischer/)
})

test('Challenge 2: the uploaded v3.2 copy says valid; v4.0 §3.2 says no longer valid', () => {
  assert.match(parsed('c2.without').answer, /Yes, it is valid[\s\S]*6 months/)
  assert.ok(cited('c2.without').includes('U1 §3.2'))
  assert.match(parsed('c2.with').answer, /no longer valid[\s\S]*3 months/)
  assert.ok(cited('c2.with').includes('F1 §3.2') && cited('c2.with').includes('W2'))
  assert.match(source('c2.with', 'F1')?.text ?? '', /^Client documents guide v4\.0 · §3\.2/)
})

test('Challenge 3: yes to both, then no guide, then the Singapore checklist with one public-context line', () => {
  assert.match(parsed('c3.without').answer, /Yes to both/)
  const missing = parsed('c3.missing')
  assert.match(missing.answer, /don't have an approved country guide for Singapore/)
  assert.match(missing.answer, /Cross-Border team/)
  assert.deepEqual(missing.usedIqs, [])
  const connected = cited('c3.connected')
  for (const marker of ['F1 §2', 'F1 §4', 'F1 §5', 'F1 §6', 'F2 §5.1', 'W1', 'Web1']) assert.ok(connected.includes(marker), marker)
  assert.match(source('c3.connected', 'F1')?.text ?? '', /^Country guide – Singapore v2\.3/)
  assert.match(source('c3.connected', 'F2')?.text ?? '', /^Client documents guide v4\.0 · §5\.1/)
  assert.match(source('c3.connected', 'W1')?.text ?? '', /Elena Fischer.*18 Oct 2026/)
  assert.match(source('c3.connected', 'Web1')?.url ?? '', /^https:\/\/www\.mas\.gov\.sg\//)
  const publicLines = parsed('c3.connected').answer.split('\n').filter((line) => line.includes('[Web1]'))
  assert.equal(publicLines.length, 1)
  assert.match(publicLines[0], /Public context, not a bank rule/)
  assert.doesNotMatch(publicLines[0], /Elena|Fischer|24-117|CL-\d/)
})

test('Challenge 4: 23.0m unexplained, then 6.2m missing, then everything matches with the joint account', () => {
  assert.match(parsed('c4.noiq').answer, /CHF 23\.0m is unexplained/)
  const nofabric = parsed('c4.nofabric')
  assert.match(nofabric.answer, /CHF 31\.2m[\s\S]*CHF 6\.2m is missing/)
  assert.ok(cited('c4.nofabric').includes('F1 §2') && cited('c4.nofabric').some((marker) => marker.startsWith('F2')))
  assert.doesNotMatch(nofabric.answer, /100-5820|joint/i)
  const fabric = parsed('c4.fabric')
  assert.match(fabric.answer, /Everything matches/)
  for (const fact of ['CHF 25.0m', '100-4471', 'CHF 6.2m', '100-5820', 'CHF 2.0m', 'CHF 4.8m is held back until March 2027', 'CHF 31.2m']) {
    assert.ok(fabric.answer.includes(fact), fact)
  }
  for (const marker of ['D1', 'F2 §3.6', 'F3 §2']) assert.ok(cited('c4.fabric').includes(marker), marker)
  assert.equal(source('c4.fabric', 'D1')?.text, 'GWM Client Map · ClientReceipt · CL-1001, 2026')
  assert.match(source('c4.fabric', 'F3')?.text ?? '', /register extract.*Case files/)
})

test('Challenge 5: complete without IQ; not yet with the two published lessons', () => {
  assert.match(parsed('c5.without').answer, /evidence looks complete[\s\S]*No further documents are needed/)
  const lessons = parsed('c5.with')
  assert.match(lessons.answer, /Not yet/)
  assert.ok(cited('c5.with').some((marker) => marker.startsWith('L1')) && cited('c5.with').some((marker) => marker.startsWith('L2')))
  assert.match(source('c5.with', 'L1')?.text ?? '', /L-2025-014/)
  assert.match(source('c5.with', 'L2')?.text ?? '', /L-2025-011/)
})

test('every scripted answer, step and source line renders to safe HTML', () => {
  for (const id of AGENT_STEP_IDS) {
    const reply = parsed(id)
    const html = renderMarkdown(reply.answer)
    assertSafe(html)
    assert.doesNotMatch(html, /\[\[|\]\]/, `${id}: every highlight closes`)
    assert.equal((html.match(/<button /g) ?? []).length, (reply.answer.match(/\[(?:Web|W|F|L|D|C|U)\d+(?:\s*§\s*[\w.-]+)?\]/g) ?? []).length, id)
    for (const step of reply.steps) assertSafe(renderInline(step))
    for (const line of reply.sources) assertSafe(renderInline(line.text))
  }
})

interface Fact {
  fact: string
  anyOf: string[]
}

interface Rehearsal {
  variants: Record<Variant, { markers: string[] }>
  steps: { id: StepId; keyFacts?: Fact[]; mustNot?: Fact[]; markers?: string[]; tools: string[] }[]
}

// The rehearsal checklist (scenario/evals) judges live answers; the scripted fallback must pass it too.
test('every scripted answer passes the rehearsal checklist of scenario/evals', () => {
  const rehearsal: Rehearsal = JSON.parse(readFileSync(new URL('../../scenario/evals/rehearsal.v1.json', import.meta.url), 'utf8'))
  const named: Record<string, RegExp> = { WorkIQMail: /Work IQ mail/, FoundryIQKnowledge: /Foundry IQ/, FabricIQOntology: /Fabric IQ/, WebIQPublicContext: /Web IQ/ }
  assert.deepEqual(rehearsal.steps.map((step) => step.id).sort(), [...AGENT_STEP_IDS].sort())
  for (const step of rehearsal.steps) {
    const reply = parsed(step.id)
    const answer = reply.answer.toLowerCase()
    for (const { fact, anyOf } of step.keyFacts ?? []) assert.ok(anyOf.some((phrase) => answer.includes(phrase.toLowerCase())), `${step.id}: ${fact}`)
    for (const { fact, anyOf } of step.mustNot ?? []) {
      assert.ok(!anyOf.some((phrase) => SCRIPTED_ANSWERS[step.id].toLowerCase().includes(phrase.toLowerCase())), `${step.id} must not: ${fact}`)
    }
    const prefixes = new Set(reply.markers.map((marker) => marker.id.replace(/\d+$/, '')))
    for (const prefix of step.markers ?? []) assert.ok(prefixes.has(prefix), `${step.id} cites ${prefix}`)
    for (const prefix of prefixes) assert.ok(rehearsal.variants[AGENT_STEPS[step.id].variant].markers.includes(prefix), `${step.id} may not cite ${prefix}`)
    const steps = reply.steps.join('\n')
    for (const [tool, pattern] of Object.entries(named)) assert.equal(pattern.test(steps), step.tools.includes(tool), `${step.id}: Steps and ${tool}`)
  }
})
