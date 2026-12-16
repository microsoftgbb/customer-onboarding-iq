import assert from 'node:assert/strict'
import test from 'node:test'
import { parseReply } from '../src/live/reply.ts'
import { SCRIPTED_ANSWERS } from '../src/live/scripted.ts'
import { AGENT_STEPS, AGENT_STEP_IDS } from '../src/live/steps.ts'
import type { IqKey, ParsedReply, SourceKind, Variant } from '../src/live/types.ts'
import { EXTRA_MARKS, IQ_NAMES, connectedIqs, connectionRows, contextExtras, usedContext } from '../src/walkthrough/connections.ts'
import * as content from '../src/walkthrough/content.ts'
import {
  AMOUNT_DUE, AMOUNT_RECEIVED, BINDINGS, COUNTRY_GUIDES, DEFINITIONS, EVIDENCE, EVIDENCE_ORDER, FINANCIALS, KNOWLEDGE_SOURCES,
  LESSONS, MAP_NODES, OWN_TRANSFER_ROW, PAYMENT_ROWS, QA, RECONCILE_ROWS, SHORTCUTS, TOOL_ROWS, contextNote, millions,
  relatedEvidence,
} from '../src/walkthrough/content.ts'
import { CHAPTERS, STAGES, isAgentStage } from '../src/walkthrough/stages.ts'
import { chipSection, dialogTitle, isWide, messageOf, safeUrl } from '../src/walkthrough/ui.ts'

const VARIANTS: Variant[] = ['with_iq', 'no_fabric', 'without_iq']

test('each version connects the IQs of its tools', () => {
  assert.deepEqual(connectedIqs('with_iq'), ['work', 'foundry', 'web', 'fabric'])
  assert.deepEqual(connectedIqs('no_fabric'), ['work', 'foundry', 'web'])
  assert.deepEqual(connectedIqs('without_iq'), [])
  assert.deepEqual(contextExtras('with_iq'), ['case'])
  assert.deepEqual(contextExtras('no_fabric'), ['case'])
  assert.deepEqual(contextExtras('without_iq'), ['case', 'upload'])
  assert.deepEqual(connectionRows('no_fabric').map((row) => [row.key, row.on]), [
    ['work', true], ['foundry', true], ['web', true], ['fabric', false],
  ])
  assert.ok(connectionRows('without_iq').every((row) => !row.on))
  const marks = [...connectionRows('with_iq').map((row) => row.mark), ...Object.values(EXTRA_MARKS)]
  assert.equal(new Set(marks).size, marks.length)
})

test('the configuration tool table agrees with the connected context', () => {
  for (const variant of VARIANTS) {
    const iqs = TOOL_ROWS.filter((tool) => tool.key in IQ_NAMES && tool.variants.includes(variant)).map((tool) => tool.key)
    assert.deepEqual([...iqs].sort(), connectedIqs(variant).sort(), variant)
    const extras = TOOL_ROWS.filter((tool) => (tool.key === 'case' || tool.key === 'upload') && tool.variants.includes(variant))
    assert.deepEqual(extras.map((tool) => tool.key), contextExtras(variant), variant)
  }
})

test('"Used in this answer" comes from the IQs the reply cites, plus case records and uploads', () => {
  const reply: Pick<ParsedReply, 'usedIqs' | 'markers' | 'sources'> = {
    usedIqs: ['work', 'foundry'],
    markers: [{ id: 'W1', kind: 'work' }, { id: 'C1', kind: 'case' }],
    sources: [{ id: 'U1', kind: 'upload', text: 'Client_documents_guide_v3.2.docx' }],
  }
  assert.deepEqual(usedContext(reply), { iqs: ['work', 'foundry'], extras: ['case', 'upload'] })
  assert.deepEqual(usedContext({ usedIqs: [], markers: [], sources: [] }), { iqs: [], extras: [] })
})

test('the context note names what every version receives', () => {
  for (const [index, stage] of STAGES.entries()) {
    const notes = contextNote(index)
    if (!isAgentStage(stage)) {
      assert.deepEqual(notes, [])
      continue
    }
    assert.ok(notes.length > 0, stage.step)
    const upload = notes.some((note) => note.includes('v3.2'))
    assert.equal(upload, AGENT_STEPS[stage.step].variant === 'without_iq', stage.step)
  }
  assert.ok(contextNote(10).some((note) => note.includes('no client map')))
})

test('the reconciliation adds up: CHF 31.2m due and received, CHF 4.8m held back', () => {
  assert.equal(AMOUNT_DUE, 31_200_000)
  assert.equal(AMOUNT_RECEIVED, AMOUNT_DUE)
  assert.equal(RECONCILE_ROWS.slice(1).reduce((due, row) => due - row.chf, RECONCILE_ROWS[0].chf), AMOUNT_DUE)
  assert.equal(PAYMENT_ROWS.reduce((sum, row) => sum + row.chf, 0), AMOUNT_RECEIVED)
  assert.equal(OWN_TRANSFER_ROW.excluded, true)
  assert.deepEqual([AMOUNT_DUE, FINANCIALS.holdback, FINANCIALS.joint, FINANCIALS.own].map(millions), ['31.2', '4.8', '6.2', '2.0'])
})

test('the knowledge sources are gwm-knowledge\'s folders; Country guides is attached live', () => {
  assert.deepEqual(KNOWLEDGE_SOURCES.map((source) => [source.name, source.source, source.folder]), [
    ['Bank instructions', 'gwm-bank-instructions', 'gwm/bank-instructions/current'],
    ['Shared definitions', 'gwm-shared-definitions', 'gwm/shared-definitions'],
    ['Approved review lessons', 'gwm-review-lessons', 'gwm/review-lessons/published'],
    ['Case files', 'gwm-case-files', 'gwm/case-files'],
  ])
  assert.deepEqual(
    [COUNTRY_GUIDES.name, COUNTRY_GUIDES.source, COUNTRY_GUIDES.folder, COUNTRY_GUIDES.rule],
    ['Country guides', 'gwm-country-guides', 'gwm/country-guides/published', 'Published only; Drafts and Archive excluded'],
  )
})

test('the ontology bindings and rules name the GWM Client Map\'s tables and definitions', () => {
  assert.deepEqual(BINDINGS.map((row) => row.table), [
    'crm_clients', 'crm_cases', 'core_accounts', 'core_account_holders', 'payments_incoming', 'ref_organisations', 'client_receipts',
  ])
  assert.deepEqual(DEFINITIONS.map((row) => row.rule), [
    'ClientAccountsIncludeJointHolders', 'MoneyFromOutsideExcludesOwnTransfers', 'AmountsInChf',
  ])
})

test('the evidence library holds the guide\'s sources, adapted to the lean design', () => {
  assert.equal(EVIDENCE_ORDER.length, 16)
  for (const id of EVIDENCE_ORDER) {
    const evidence = EVIDENCE[id]
    for (const text of [evidence.title, evidence.system, evidence.meta, evidence.path]) assert.ok(text.trim(), id)
    assert.ok(evidence.body.length > 0, id)
  }
  const kinds = (kind: SourceKind) => EVIDENCE_ORDER.filter((id) => EVIDENCE[id].kind === kind)
  assert.deepEqual(kinds('work'), ['mail-agreement', 'mail-recap', 'mail-family'])
  assert.deepEqual(kinds('web'), ['public-context'])
  assert.deepEqual(kinds('fabric'), ['receipts'])
  // The register extract is a Foundry IQ case document, not a Web IQ result.
  assert.equal(EVIDENCE.register.kind, 'foundry')
  for (const node of Object.values(MAP_NODES)) assert.ok(EVIDENCE[node.evidence], node.title)
  for (const lesson of LESSONS) if (lesson.evidence) assert.ok(EVIDENCE[lesson.evidence], lesson.id)
})

test('the content uses the lean design\'s sources, not the guide\'s Teams, SharePoint or data agent', () => {
  const text = JSON.stringify({ content, CHAPTERS, STAGES })
  assert.ok(text.includes('Monetary Authority of Singapore'))
  for (const name of ['SharePoint', 'Teams', 'Client Data Agent', 'Prepared for']) assert.ok(!text.includes(name), name)
  assert.ok(QA.some((item) => item.answer.includes('one presenter account')))
  assert.ok(QA.some((item) => item.answer.includes('allow-list')))
})

test('help lists every presenter key, including the clicker\'s', () => {
  const keys = SHORTCUTS.flatMap((shortcut) => shortcut.keys)
  for (const name of ['→', 'Space', '←', 'N', 'T', 'F', 'Home', 'Esc', 'Page Up', 'Page Down']) assert.ok(keys.includes(name), name)
})

test('a cited source line opens its demo copy', () => {
  const related = (kind: SourceKind, text: string) => relatedEvidence({ kind, text }, 'basic')
  assert.equal(related('work', 'Outlook · Marco Brunner · 7 Oct 2026 · Signed sale agreement received – Elena Fischer'), 'mail-agreement')
  assert.equal(related('work', 'Outlook · Marco Brunner · 14 Oct 2026 · Recap: review call with Elena Fischer'), 'mail-recap')
  assert.equal(related('work', 'Outlook · Elena Fischer · 18 Oct 2026 · FW: Family investment company in Singapore'), 'mail-family')
  assert.equal(related('foundry', 'Client documents guide v4.0 · §3.2 · Bank instructions'), 'cdg-v40')
  assert.equal(related('foundry', 'Client documents guide v3.2 · §3.2'), undefined)
  assert.equal(related('foundry', 'Country guide – Singapore v2.3 · §2 · Country guides'), 'cg-sg')
  assert.equal(related('foundry', 'Evidence guide v2.0 · §2 · Shared definitions'), 'evg')
  assert.equal(related('foundry', 'Signed sale agreement (case 24-117) · §5.2 · Case files'), 'spa')
  assert.equal(related('foundry', 'Commercial register extract – Fabrikam Robotics AG (25 Mar 2026) · Case files'), 'register')
  assert.equal(related('foundry', 'Lesson L-2025-014 · Review lessons'), 'lesson-014')
  assert.equal(related('foundry', 'Lesson L-2025-011 · Review lessons'), 'lesson-011')
  assert.equal(related('fabric', 'GWM Client Map · ClientReceipt · CL-1001, 2026'), 'receipts')
  assert.equal(related('web', 'Monetary Authority of Singapore · mas.gov.sg'), 'public-context')
  assert.equal(related('upload', 'Client_documents_guide_v3.2.docx (uploaded to this agent)'), 'upload-v32')
  assert.equal(relatedEvidence({ kind: 'case', text: 'Case records (demo)' }, 'full'), 'case-full')
  assert.equal(relatedEvidence({ kind: 'case', text: 'Case records (demo)' }, 'raymond'), 'raymond')
})

test('every source line of the scripted answers opens a demo copy', () => {
  for (const id of AGENT_STEP_IDS) {
    const reply = parseReply(SCRIPTED_ANSWERS[id])
    for (const source of reply.sources) {
      assert.ok(relatedEvidence(source, AGENT_STEPS[id].record), `${id} ${source.id}: ${source.text}`)
    }
  }
})

test('links leave the app only over http(s)', () => {
  assert.equal(safeUrl('https://www.mas.gov.sg/regulation'), 'https://www.mas.gov.sg/regulation')
  assert.equal(safeUrl('http://example.com'), 'http://example.com/')
  for (const url of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'not a link', '', undefined]) assert.equal(safeUrl(url), undefined, String(url))
})

test('panel helpers read chips, titles and errors', () => {
  assert.equal(chipSection('F1§3.2'), '3.2')
  assert.equal(chipSection('W1'), undefined)
  assert.equal(chipSection('F1§ '), undefined)
  assert.equal(dialogTitle({ kind: 'evidence', id: 'spa' }), EVIDENCE.spa.title)
  assert.equal(dialogTitle({ kind: 'marker', step: 'c1.with', marker: 'W1', scripted: false }), 'Cited source W1')
  assert.deepEqual([isWide({ kind: 'library' }), isWide({ kind: 'setup', stage: 4 }), isWide({ kind: 'help' })], [true, true, false])
  assert.equal(messageOf(new Error('Blocked'), 'Failed'), 'Blocked')
  assert.equal(messageOf('Blocked', 'Failed'), 'Failed')
})

test('every IQ has a display name', () => {
  const keys: IqKey[] = ['work', 'foundry', 'fabric', 'web']
  for (const key of keys) assert.ok(IQ_NAMES[key])
})
