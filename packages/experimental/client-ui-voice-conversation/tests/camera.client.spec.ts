/** Camera sizing stays inside the provider's 720p short-edge and 2 FPS contract. */
import { expect, it } from 'vitest'
import { CAMERA_FRAME_BYTES, CAMERA_INTERVAL_MS, CAMERA_SHORT_EDGE, frameSize } from '../src/client/camera.ts'

it('keeps frames at the provider frame ceiling and short edge', () => {
  expect(CAMERA_INTERVAL_MS).toBe(500)
  expect(CAMERA_FRAME_BYTES).toBe(100 * 1024)
  expect(CAMERA_SHORT_EDGE).toBe(720)
  expect(frameSize(1280, 720)).toEqual({ width: 1280, height: 720 })
  expect(frameSize(720, 1280)).toEqual({ width: 720, height: 1280 })
  expect(frameSize(3840, 2160)).toEqual({ width: 1280, height: 720 })
  expect(frameSize(0, 720)).toEqual({ width: 0, height: 0 })
  expect(frameSize(Number.NaN, 720)).toEqual({ width: 0, height: 0 })
})