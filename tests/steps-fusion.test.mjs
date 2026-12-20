import test from 'node:test'
import assert from 'node:assert/strict'
import { fuseSteps, COUNTER_FRESH_MS } from '../src/utils/steps-math.js'

test('融合：计步器新鲜 → 只信计步器（检测器虚增也不采纳）', () => {
  assert.equal(fuseSteps({ cDelta: 3000, dDelta: 3600, counterAgeMs: 5000 }), 3000)
  assert.equal(fuseSteps({ cDelta: 3000, dDelta: 1200, counterAgeMs: 0 }), 3000)
})

test('融合：计步器冻结（超过新鲜窗口）→ 用检测器补上', () => {
  assert.equal(fuseSteps({ cDelta: 3000, dDelta: 3600, counterAgeMs: COUNTER_FRESH_MS + 1 }), 3600)
  assert.equal(fuseSteps({ cDelta: 3000, dDelta: 1200, counterAgeMs: 999999 }), 3000, '检测器更小时仍取计步器')
})

test('融合：计步器从没收到过事件（age 未知）→ 按冻结处理', () => {
  assert.equal(fuseSteps({ cDelta: 3000, dDelta: 3600, counterAgeMs: -1 }), 3600)
  assert.equal(fuseSteps({ cDelta: 3000, dDelta: 3600 }), 3600)
})

test('融合：只有一路可用就用那一路', () => {
  assert.equal(fuseSteps({ cDelta: -1, dDelta: 800, counterAgeMs: 1000 }), 800)
  assert.equal(fuseSteps({ cDelta: 800, dDelta: -1, counterAgeMs: 1000 }), 800)
})

test('融合：两路都不可用 → -1（调用方沿用上次值，不要归零）', () => {
  assert.equal(fuseSteps({ cDelta: -1, dDelta: -1 }), -1)
  assert.equal(fuseSteps({}), -1)
})

test('新鲜窗口是配置常量（20 秒）', () => {
  assert.equal(COUNTER_FRESH_MS, 20000)
})
