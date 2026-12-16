import assert from 'node:assert/strict'
import test from 'node:test'
import { cameraTarget, easeCamera } from '../src/walkthrough/camera.ts'

const bounds = { left: 100, top: 50, width: 400, height: 200 }

test('camera targets are based on the stationary frame and remain bounded', () => {
  const centre = cameraTarget(300, 150, bounds)
  assert.equal(Math.abs(centre.yaw), 0)
  assert.equal(Math.abs(centre.pitch), 0)
  assert.deepEqual(cameraTarget(100, 50, bounds), { yaw: -3.5, pitch: 3 })
  assert.deepEqual(cameraTarget(900, 600, bounds), { yaw: 3.5, pitch: -3 })
  assert.throws(() => cameraTarget(NaN, 0, bounds), /finite/)
  assert.throws(() => cameraTarget(0, 0, { ...bounds, width: 0 }), /non-empty/)
})

test('camera damping is frame-rate independent and does not overshoot', () => {
  const start = { yaw: 0, pitch: 0 }
  const target = { yaw: 3.5, pitch: -3 }
  const oneFrame = easeCamera(start, target, 32)
  const twoFrames = easeCamera(easeCamera(start, target, 16), target, 16)
  assert.ok(Math.abs(oneFrame.yaw - twoFrames.yaw) < 1e-12)
  assert.ok(Math.abs(oneFrame.pitch - twoFrames.pitch) < 1e-12)
  assert.ok(oneFrame.yaw > 0 && oneFrame.yaw < target.yaw)
  assert.ok(oneFrame.pitch < 0 && oneFrame.pitch > target.pitch)
  assert.deepEqual(easeCamera(start, target, 0), start)
  assert.deepEqual(easeCamera(start, target, -100), start)
})
