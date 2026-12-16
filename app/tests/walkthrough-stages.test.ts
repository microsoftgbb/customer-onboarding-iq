import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { AGENT_STEPS, AGENT_STEP_IDS } from '../src/live/steps.ts'
import {
  AGENT_NAMES, CHAPTERS, KNOWLEDGE_STAGE, MAP_STAGE, PERSONAS, STAGES, STAGE_COUNT, agentStageIndex, chapterAt, chapterPersona,
  comparisonStages, initialsOf, isAgentStage,
} from '../src/walkthrough/stages.ts'

test('the walkthrough has the sixteen stages of the contract, in order', () => {
  assert.equal(STAGE_COUNT, 16)
  assert.deepEqual(STAGES.map((stage) => (isAgentStage(stage) ? stage.step : stage.type)), [
    'intro', 'c1.without', 'c1.with', 'c2.without', 'c2.with', 'c3.without', 'c3.missing', 'knowledge', 'c3.connected',
    'c4.noiq', 'c4.nofabric', 'c4.fabric', 'map', 'c5.without', 'c5.with', 'summary',
  ])
  assert.equal(KNOWLEDGE_STAGE, 7)
  assert.equal(MAP_STAGE, 12)
})

test('the agent stages cover every live step exactly once, in step order', () => {
  const steps = STAGES.filter(isAgentStage).map((stage) => stage.step)
  assert.deepEqual(steps, AGENT_STEP_IDS)
  assert.equal(new Set(steps).size, AGENT_STEP_IDS.length)
  for (const id of AGENT_STEP_IDS) {
    const stage = STAGES[agentStageIndex(id)]
    assert.ok(isAgentStage(stage) && stage.step === id, id)
  }
})

test('each step sits at the stage and challenge the rehearsal registry declares', () => {
  const registry: { steps: { id: string; stage: number; challenge: number }[] } =
    JSON.parse(readFileSync(new URL('../../scenario/evals/rehearsal.v1.json', import.meta.url), 'utf8'))
  assert.deepEqual(registry.steps.map((step) => step.id).sort(), [...AGENT_STEP_IDS].sort())
  for (const step of registry.steps) {
    const stage = STAGES[step.stage]
    assert.ok(isAgentStage(stage) && stage.step === step.id, step.id)
    assert.equal(stage.chapter, step.challenge, step.id)
  }
})

test('chapter ranges are contiguous and agree with each stage', () => {
  assert.equal(CHAPTERS.length, 7)
  let next = 0
  CHAPTERS.forEach((chapter, index) => {
    assert.equal(chapter.start, next, chapter.title)
    assert.ok(chapter.end >= chapter.start, chapter.title)
    for (let stage = chapter.start; stage <= chapter.end; stage += 1) assert.equal(STAGES[stage].chapter, index, `stage ${stage}`)
    next = chapter.end + 1
  })
  assert.equal(next, STAGE_COUNT)
  assert.equal(chapterAt(-3), CHAPTERS[0])
  assert.equal(chapterAt(99), CHAPTERS[6])
})

test('every chapter has its talk track and every agent stage its labels and verdict', () => {
  for (const chapter of CHAPTERS) {
    for (const text of [chapter.title, chapter.short, chapter.sub, chapter.time, chapter.say, chapter.do, chapter.land]) {
      assert.ok(text.trim(), chapter.title)
    }
  }
  for (const stage of STAGES) {
    assert.ok(stage.label.trim())
    if (!isAgentStage(stage)) continue
    assert.ok(stage.next.trim() && stage.verdict.trim(), stage.step)
    assert.ok(['bad', 'mid', 'good'].includes(stage.tone), stage.step)
  }
})

test('the versions without IQ are the baselines, and each challenge follows one persona', () => {
  for (const stage of STAGES.filter(isAgentStage)) {
    const step = AGENT_STEPS[stage.step]
    if (step.variant === 'without_iq') assert.equal(stage.tone, 'bad', stage.step)
    assert.ok(PERSONAS[step.persona], step.persona)
    assert.equal(chapterPersona(stage.chapter)?.name, step.persona, stage.step)
  }
  assert.equal(chapterPersona(0), undefined)
  assert.equal(chapterPersona(4)?.name, 'Sofia Keller')
})

test('the chapter badges follow the lean design: Web IQ in Challenge 3, not in Challenge 4', () => {
  assert.deepEqual(CHAPTERS[1].iq, ['work'])
  assert.ok(CHAPTERS[3].iq.includes('web'))
  assert.deepEqual(CHAPTERS[4].iq, ['foundry', 'fabric'])
  assert.equal(STAGES[10].label, '2. + Foundry IQ')
})

test('comparison includes every agent version from the active chapter only', () => {
  assert.deepEqual(comparisonStages(1).map(({ index }) => index), [1, 2])
  assert.deepEqual(comparisonStages(8).map(({ index }) => index), [5, 6, 8])
  assert.deepEqual(comparisonStages(11).map(({ index }) => index), [9, 10, 11])
  assert.deepEqual(comparisonStages(7), [])
  assert.deepEqual(comparisonStages(15), [])
  for (const first of [1, 3, 5, 9, 13]) {
    const questions = new Set(comparisonStages(first).map(({ stage }) => AGENT_STEPS[stage.step].question))
    assert.equal(questions.size, 1, `chapter ${STAGES[first].chapter}`)
  }
})

test('the agents carry their contract display names', () => {
  assert.deepEqual(AGENT_NAMES, {
    with_iq: 'GWM assistant – with IQ',
    no_fabric: 'GWM assistant – no Fabric IQ',
    without_iq: 'GWM assistant – without IQ',
  })
})

test('initials come from the first and last names', () => {
  assert.equal(initialsOf('Elena Fischer'), 'EF')
  assert.equal(initialsOf(' anna maria  meier '), 'AM')
  assert.equal(initialsOf('Presenter'), 'P')
  assert.equal(initialsOf('   '), '?')
})
