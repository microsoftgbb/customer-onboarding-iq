import assert from 'node:assert/strict'
import test from 'node:test'
import { MARKER, parseReply } from '../src/live/reply.ts'

const ANSWER = 'The agreement arrived on 7 October [W1]; the rule is three months [F1 §3.2].'
const SOURCES = [
  '- [W1] Outlook · Marco Brunner · 7 Oct 2026 · Signed sale agreement received – Elena Fischer',
  '- [F1] Client documents guide v4.0 · §3.2 · Bank instructions',
]
const STEPS = ['1. Work IQ mail: searched for "Elena Fischer".', '2. Foundry IQ: found the rule.']

function reply(sources: string, steps: string): string {
  return [ANSWER, '', sources, ...SOURCES, '', steps, ...STEPS].join('\n')
}

test('Sources and Steps are found plain, bold, as headings or with a colon', () => {
  for (const [sources, steps] of [
    ['Sources', 'Steps'],
    ['**Sources**', '**Steps**'],
    ['### Sources', '## Steps'],
    ['Sources:', 'Steps:'],
    ['**Sources:**', '**Steps**:'],
    ['#### **Sources**', '__Steps__'],
    ['sources', 'STEPS'],
    ['  Sources  ', '### Steps:'],
  ]) {
    const parsed = parseReply(reply(sources, steps))
    assert.equal(parsed.answer, ANSWER, sources)
    assert.deepEqual(parsed.sources.map((source) => source.id), ['W1', 'F1'], sources)
    assert.deepEqual(parsed.steps, ['Work IQ mail: searched for "Elena Fischer".', 'Foundry IQ: found the rule.'], steps)
  }
})

test('the sections may come in either order, after a rule, with CRLF line endings', () => {
  const parsed = parseReply('Answer [D1].\r\n\r\n---\r\n\r\n**Steps**\r\n1. Asked the client map [D1]\r\n\r\n**Sources**\r\n- [D1] GWM Client Map · ClientReceipt · CL-1001, 2026\r\n')
  assert.equal(parsed.answer, 'Answer [D1].')
  assert.deepEqual(parsed.steps, ['Asked the client map [D1]'])
  assert.deepEqual(parsed.sources, [{ id: 'D1', kind: 'fabric', text: 'GWM Client Map · ClientReceipt · CL-1001, 2026' }])
})

test('without the sections, the whole reply is the answer', () => {
  const raw = 'Only an answer [W1].\n\nThe sources are listed below:\n- none'
  assert.deepEqual(parseReply(raw), { answer: raw, sources: [], steps: [], markers: [{ id: 'W1', kind: 'work' }], usedIqs: ['work'] })
  assert.deepEqual(parseReply(''), { answer: '', sources: [], steps: [], markers: [], usedIqs: [] })
  const stepsOnly = parseReply('An answer.\n\nSteps\n- Searched mail.')
  assert.deepEqual([stepsOnly.answer, stepsOnly.sources, stepsOnly.steps], ['An answer.', [], ['Searched mail.']])
  const sourcesOnly = parseReply('An answer [C1].\n\nSources:\n- [C1] Case records (demo)')
  assert.deepEqual([sourcesOnly.answer, sourcesOnly.sources.length, sourcesOnly.steps], ['An answer [C1].', 1, []])
})

test('a "Steps:" line inside the answer stays there when prose follows it', () => {
  const parsed = parseReply(['Do this first.', 'Steps:', 'Update her address before the move.', 'Then ask for proof.', '', 'Sources', '- [F1] Client documents guide v4.0 · §5.1'].join('\n'))
  assert.equal(parsed.answer, 'Do this first.\nSteps:\nUpdate her address before the move.\nThen ask for proof.')
  assert.deepEqual(parsed.steps, [])
  assert.deepEqual(parsed.sources.map((source) => source.id), ['F1'])
})

test('markers carry their kind and section, listed once each in order of appearance', () => {
  const parsed = parseReply('A [F1 §2] b [F1 §4] c [F1 §2] d [F1] e [Web1] f [W1] g [L1] h [D1] i [C1] j [U1 § 3.2] k [F1§5.1] [X1] [W] [W1x] [F1, §2] [w1]')
  assert.deepEqual(parsed.markers, [
    { id: 'F1', kind: 'foundry', section: '2' },
    { id: 'F1', kind: 'foundry', section: '4' },
    { id: 'F1', kind: 'foundry' },
    { id: 'Web1', kind: 'web' },
    { id: 'W1', kind: 'work' },
    { id: 'L1', kind: 'foundry' },
    { id: 'D1', kind: 'fabric' },
    { id: 'C1', kind: 'case' },
    { id: 'U1', kind: 'upload', section: '3.2' },
    { id: 'F1', kind: 'foundry', section: '5.1' },
  ])
  assert.match('[Web12 §4.1]', MARKER)
})

test('the IQs used come from the answer and its sources, always ordered work, foundry, fabric, web', () => {
  assert.deepEqual(parseReply('[Web1] [D1] [L1] [W2] [C1] [U1]').usedIqs, ['work', 'foundry', 'fabric', 'web'])
  assert.deepEqual(parseReply('Answer [C1].\n\nSources\n- [Web1] Page · example.org\n- [D1] GWM Client Map\n- [C1] Case records (demo)').usedIqs, ['fabric', 'web'])
  assert.deepEqual(parseReply('Answer [C1] [U1 §3.2].').usedIqs, [])
  assert.deepEqual(parseReply('Answer.\n\nSteps\n1. Searched mail [W1].').usedIqs, [], 'steps are not sources')
})

test('source lines keep plain text and an http(s) URL', () => {
  const parsed = parseReply([
    'Answer.',
    '',
    'Sources',
    '- [Web1] Regulation · Monetary Authority of Singapore · mas.gov.sg · https://www.mas.gov.sg/regulation.',
    '- [W1] **Outlook** · [Signed sale agreement received](https://outlook.office.com/mail/id/AAQ%3D) · 7 Oct 2026',
    '- [W2] Outlook · <https://outlook.office.com/mail/id/BB>',
    '- [F1]: Client documents guide v4.0',
    '  · §3.2 · Bank instructions',
    '* **[D1]** GWM Client Map · ClientReceipt · CL-1001, 2026',
    '- F2 – Evidence guide v2.0 · §2',
    '- [L1] Lesson [L-2025-014](javascript:alert(1))',
    '- No marker on this line',
    '- [W1] **Outlook** · [Signed sale agreement received](https://outlook.office.com/mail/id/AAQ%3D) · 7 Oct 2026',
    '1. [C1 §2] Case records (demo)',
  ].join('\n'))
  assert.deepEqual(parsed.sources, [
    { id: 'Web1', kind: 'web', text: 'Regulation · Monetary Authority of Singapore · mas.gov.sg · https://www.mas.gov.sg/regulation.', url: 'https://www.mas.gov.sg/regulation' },
    { id: 'W1', kind: 'work', text: 'Outlook · Signed sale agreement received · 7 Oct 2026', url: 'https://outlook.office.com/mail/id/AAQ%3D' },
    { id: 'W2', kind: 'work', text: 'Outlook · https://outlook.office.com/mail/id/BB', url: 'https://outlook.office.com/mail/id/BB' },
    { id: 'F1', kind: 'foundry', text: 'Client documents guide v4.0 · §3.2 · Bank instructions' },
    { id: 'D1', kind: 'fabric', text: 'GWM Client Map · ClientReceipt · CL-1001, 2026' },
    { id: 'F2', kind: 'foundry', text: 'Evidence guide v2.0 · §2' },
    { id: 'L1', kind: 'foundry', text: 'Lesson L-2025-014' },
    { id: 'C1', kind: 'case', text: 'Case records (demo)' },
  ])
})

test('steps are the Steps list items, wrapped lines joined; unlisted lines are one step each', () => {
  assert.deepEqual(parseReply('A.\n\nSteps\n1. One\n   continued\n2) Two\n- Three\n\n---').steps, ['One continued', 'Two', 'Three'])
  assert.deepEqual(parseReply('A.\n\nSteps:\nSearched mail.\nFound two emails.').steps, ['Searched mail.', 'Found two emails.'])
})

test('the answer keeps its Markdown, without trailing rules or blank lines', () => {
  const parsed = parseReply('**Everything matches.** [[good: yes]] [D1]\n\n- 25.0 [D1]\n\n***\n\nSources\n- [D1] GWM Client Map')
  assert.equal(parsed.answer, '**Everything matches.** [[good: yes]] [D1]\n\n- 25.0 [D1]')
})
