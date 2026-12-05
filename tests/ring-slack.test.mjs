import test from 'node:test'
import assert from 'node:assert/strict'
import { ringGeometryOf, pickRingByPoint } from '../src/utils/ring-geometry.js'
const geo = ringGeometryOf(270)
test('slack=0（默认）：只有精确落在环带上才命中', () => {
  assert.equal(pickRingByPoint(135, 135 - 118, geo), null)
})
test('slack=10：环带外 8px 内算命中最近的那条', () => {
  // 外环 r=133 band=17 → 上边界 124.5；118 距其 6.5px
  assert.equal(pickRingByPoint(135, 135 - 118, geo, { slack: 10 }), 'steps')
})
test('slack=10：离两条环都超过容差仍返回 null', () => {
  // 圆心附近
  assert.equal(pickRingByPoint(135, 135, geo, { slack: 10 }), null)
})
test('slack 取最近的那条（两环之间偏向更近的）', () => {
  // 外环下边界 141.5、中环上边界 110.5；取 143 → 距外环 1.5、距中环 32.5
  assert.equal(pickRingByPoint(135, 135 - 143, geo, { slack: 10 }), 'steps')
})
