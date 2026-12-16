import assert from 'node:assert/strict'
import test from 'node:test'
import { APP_CONFIG, MOCK_LABEL, resolveConfig } from '../src/config.ts'

test('mock mode serves scripted answers; every other mode is live', () => {
  assert.deepEqual(resolveConfig('mock'), { mock: true })
  for (const mode of ['production', 'development', undefined]) assert.deepEqual(resolveConfig(mode), { mock: false }, String(mode))
  assert.match(MOCK_LABEL, /scripted answers/)
})

test('the build holds no deployment settings: sign-in settings come from the app server at runtime', () => {
  assert.deepEqual(Object.keys(APP_CONFIG), ['mock'])
  assert.equal(APP_CONFIG.mock, false, 'Node runs the tests outside mock mode')
})
