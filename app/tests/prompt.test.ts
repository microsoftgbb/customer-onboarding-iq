import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPrompt } from '../src/live/prompt.ts'
import { CASE_RECORDS } from '../src/live/records.ts'
import { AGENT_STEPS, AGENT_STEP_IDS, AS_OF } from '../src/live/steps.ts'
import type { AgentStep, CaseRecords } from '../src/live/types.ts'

const cid = '8f14e45f-ceea-4e6b-9d55-1f1e2f3a4b5c'
const records: CaseRecords = {
  asOf: '2026-11-11',
  records: {
    basic: { title: 'Basic', text: '\nClient: Elena Fischer  \r\nProof of address: 12 May 2026\n' },
    full: { title: 'Full', text: 'Case 24-117' },
    raymond: { title: 'Raymond', text: 'Case 26-031' },
  },
  uploadedFiles: { title: 'Uploaded', text: '  Client_documents_guide_v3.2.docx\r\n§3.2: six months  ' },
}
const POLICY = "Is Elena Fischer's proof of address still valid for her review? It is dated 12 May 2026."

test('an IQ variant gets the tag, its case records and the question, verbatim', () => {
  assert.equal(buildPrompt(AGENT_STEPS['c2.with'], cid, records), [
    `[gwm format=v1 cid=${cid} step=c2.with variant=with_iq asof=2026-11-11]`,
    'Case records (demo):',
    'Client: Elena Fischer',
    'Proof of address: 12 May 2026',
    '',
    'Tools in this version: Work IQ mail, Foundry IQ knowledge, Fabric IQ client map, Web IQ public context',
    '',
    'Question:',
    POLICY,
  ].join('\n'))
})

test('only the without-IQ variant gets the files uploaded to it', () => {
  assert.equal(buildPrompt(AGENT_STEPS['c2.without'], cid, records), [
    `[gwm format=v1 cid=${cid} step=c2.without variant=without_iq asof=2026-11-11]`,
    'Case records (demo):',
    'Client: Elena Fischer',
    'Proof of address: 12 May 2026',
    '',
    'Files uploaded to this agent:',
    'Client_documents_guide_v3.2.docx',
    '§3.2: six months',
    '',
    'Tools in this version: none',
    '',
    'Question:',
    POLICY,
  ].join('\n'))
  for (const id of AGENT_STEP_IDS) {
    const prompt = buildPrompt(AGENT_STEPS[id], cid, CASE_RECORDS)
    assert.equal(prompt.includes('\n\nFiles uploaded to this agent:\n'), AGENT_STEPS[id].variant === 'without_iq', id)
  }
})

test('each variant is told exactly the tools it has', () => {
  const expected = {
    with_iq: 'Work IQ mail, Foundry IQ knowledge, Fabric IQ client map, Web IQ public context',
    no_fabric: 'Work IQ mail, Foundry IQ knowledge, Web IQ public context',
    without_iq: 'none',
  }
  for (const id of AGENT_STEP_IDS) {
    const step = AGENT_STEPS[id]
    assert.ok(buildPrompt(step, cid, CASE_RECORDS).includes(`\n\nTools in this version: ${expected[step.variant]}\n\nQuestion:\n`), id)
  }
})

test('every step builds a deterministic, trimmed prompt from the shipped case records', () => {
  assert.equal(CASE_RECORDS.asOf, AS_OF)
  for (const id of AGENT_STEP_IDS) {
    const step = AGENT_STEPS[id]
    const prompt = buildPrompt(step, cid, CASE_RECORDS)
    assert.equal(prompt, buildPrompt(step, cid, CASE_RECORDS), id)
    assert.ok(prompt.startsWith(`[gwm format=v1 cid=${cid} step=${id} variant=${step.variant} asof=${AS_OF}]\nCase records (demo):\n`), id)
    assert.ok(prompt.endsWith(`\n\nQuestion:\n${step.question}`), id)
    assert.ok(prompt.includes(CASE_RECORDS.records[step.record].text.trim()), id)
    assert.doesNotMatch(prompt, /\r|[ \t]\n|\n{3}|^\s|\s$/, id)
    assert.ok(prompt.length < 6000, id)
  }
})

test('the case records keep the leak rules: no joint account, and nothing about the move', () => {
  const blocks = [...Object.values(CASE_RECORDS.records), CASE_RECORDS.uploadedFiles]
  for (const { text } of blocks) assert.doesNotMatch(text, /100-5820|joint|6\.2/i)
  for (const key of ['basic', 'full'] as const) assert.doesNotMatch(CASE_RECORDS.records[key].text, /Singapore/)
})

test('invalid input is rejected before anything is sent', () => {
  const step = AGENT_STEPS['c1.with']
  assert.throws(() => buildPrompt(step, 'not-a-uuid', records), /correlation ID/)
  assert.throws(() => buildPrompt(step, cid.toUpperCase(), records), /correlation ID/)
  assert.throws(() => buildPrompt(step, cid, { ...records, asOf: '11 Nov 2026' }), /reference date/)
  assert.throws(() => buildPrompt(step, cid, { ...records, records: { ...records.records, basic: { title: 'Basic', text: ' \n ' } } }), /no "basic" block/)
  assert.throws(() => buildPrompt(AGENT_STEPS['c2.without'], cid, { ...records, uploadedFiles: { title: 'Uploaded', text: '' } }), /uploaded-files/)
  assert.throws(() => buildPrompt({ ...step, id: 'c9.bogus' } as unknown as AgentStep, cid, records), /Unknown agent step/)
  assert.throws(() => buildPrompt({ ...step, variant: 'maker' } as unknown as AgentStep, cid, records), /Unknown agent step/)
  assert.throws(() => buildPrompt({ ...step, question: '  ' }, cid, records), /no question/)
})
