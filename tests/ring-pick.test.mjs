import test from 'node:test'
import assert from 'node:assert/strict'
import { ringGeometryOf, pickRingByPoint } from '../src/utils/ring-geometry.js'

const geo = ringGeometryOf(270) // 390px 视口实测：band 17 / rOuter 133 / rMid 102 / rInner 71 / cx 135

test('pickRingByPoint：外环（12 点方向，距圆心 133）→ steps', () => {
  assert.equal(pickRingByPoint(135, 135 - 133, geo), 'steps')
})

test('pickRingByPoint：中环（3 点方向，距圆心 102）→ calorie', () => {
  assert.equal(pickRingByPoint(135 + 102, 135, geo), 'calorie')
})

test('pickRingByPoint：内环（6 点方向，距圆心 71）→ water', () => {
  assert.equal(pickRingByPoint(135, 135 + 71, geo), 'water')
})

test('pickRingByPoint：圆心（距离 0）→ null，不切换', () => {
  assert.equal(pickRingByPoint(135, 135, geo), null)
})

test('pickRingByPoint：环间空隙（距圆心 118，在外环与中环之间）→ null', () => {
  // rOuter 133, rMid 102, band 17 → 空隙在 110.5..124.5 之间
  assert.equal(pickRingByPoint(135 + 118, 135, geo), null)
})

test('pickRingByPoint：环带边缘（恰在边界上）也算命中', () => {
  // 外环上沿边界：133 - 8.5 = 124.5
  assert.equal(pickRingByPoint(135, 135 - 124.5, geo), 'steps')
})

test('pickRingByPoint：geo 为 null 返回 null（环还没测量完）', () => {
  assert.equal(pickRingByPoint(100, 100, null), null)
})
