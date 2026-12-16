import assert from 'node:assert/strict'
import test from 'node:test'
import { curvePath, curvePoint, highlighted, particleVertices, validateGraph, type GraphData } from '../src/walkthrough/graph.ts'

const from = { id: 'personal', x: .2, y: .3 }
const to = { id: 'elena', x: .8, y: .7 }

test('relationship curves meet the exact node centres and stay within their bounds', () => {
  assert.deepEqual(curvePoint(from, to, 0), [.2, .3])
  assert.deepEqual(curvePoint(from, to, 1), [.8, .7])
  for (let index = 0; index <= 100; index++) {
    const [x, y] = curvePoint(from, to, index / 100)
    assert.ok(x >= .2 && x <= .8)
    assert.ok(y >= .3 && y <= .7)
  }
  assert.match(curvePath(from, to), /^M200 300 C/)
  assert.match(curvePath(from, to), /800 700$/)
})

test('reverse and vertical relationships are valid', () => {
  assert.deepEqual(curvePoint(to, from, 1), [.2, .3])
  const vertical = { id: 'joint', x: .2, y: .9 }
  assert.equal(curvePoint(from, vertical, .5)[0], .2)
})

test('invalid graph data fails explicitly before WebGL is allocated', () => {
  const valid: GraphData = { nodes: [from, to], edges: [{ from: 'personal', to: 'elena' }] }
  assert.doesNotThrow(() => validateGraph(valid))
  assert.throws(() => validateGraph({ ...valid, nodes: [from, from] }), /Duplicate/)
  assert.throws(() => validateGraph({ ...valid, nodes: [{ ...from, x: NaN }, to] }), /outside/)
  assert.throws(() => validateGraph({ ...valid, nodes: [{ ...from, y: 1.01 }, to] }), /outside/)
  assert.throws(() => validateGraph({ ...valid, edges: [{ from: 'personal', to: 'missing' }] }), /Unknown/)
})

test('client selection includes personal and joint receipts, never the own transfer', () => {
  const personal = { from: 'personal', to: 'elena', group: 'personal' } as const
  const joint = { from: 'joint', to: 'elena', group: 'joint' } as const
  const own = { from: 'personal', to: 'own', group: 'own' } as const
  for (const selected of [undefined, 'buyer', 'elena']) {
    assert.equal(highlighted(personal, selected), true)
    assert.equal(highlighted(joint, selected), true)
    assert.equal(highlighted(own, selected), false)
  }
  assert.equal(highlighted(joint, 'payment62'), true)
  assert.equal(highlighted(personal, 'payment62'), false)
  assert.equal(highlighted(personal, 'payment25'), true)
  assert.equal(highlighted(joint, 'thomas'), true)
  assert.equal(highlighted(own, 'own'), true)
  assert.equal(highlighted(joint, 'own'), false)
})

test('journey selection highlights only adjacent chapters', () => {
  const edge = { from: '3', to: '5' }
  assert.equal(highlighted(edge), true)
  assert.equal(highlighted(edge, '3'), true)
  assert.equal(highlighted(edge, '5'), true)
  assert.equal(highlighted(edge, '9'), false)
})

test('particle batches contain immutable path endpoints, phase and trail rather than per-frame coordinates', () => {
  const data: GraphData = { nodes: [from, to], edges: [{ from: from.id, to: to.id, group: 'personal' }] }
  const original = structuredClone(data)
  const values = particleVertices(data)
  assert.equal(values.length, 4 * 3 * 6)
  assert.ok(Math.abs(values[0] - from.x) < 1e-6)
  assert.ok(Math.abs(values[1] - from.y) < 1e-6)
  assert.ok(Math.abs(values[2] - to.x) < 1e-6)
  assert.ok(Math.abs(values[3] - to.y) < 1e-6)
  assert.equal(values[4], 0)
  assert.equal(values[5], 2)
  assert.deepEqual(data, original)
})

test('excluded transfers never acquire animated incoming-money particles', () => {
  const data: GraphData = {
    nodes: [from, to, { id: 'own', x: .6, y: .1 }],
    edges: [{ from: 'personal', to: 'elena', group: 'personal' }, { from: 'personal', to: 'own', group: 'own' }],
  }
  assert.equal(particleVertices(data).length, 72)
  assert.equal(particleVertices(data, 'own').length, 0)
  assert.equal(particleVertices(data, 'joint').length, 0)
})
