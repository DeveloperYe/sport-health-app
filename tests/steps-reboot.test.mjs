import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveTodaySteps } from '../src/utils/steps-math.js'

// 场景：今天 00:00 时 counter 基线 base=5000；重启前走到 8000（今天已走 3000）；
// 手机重启后 counter 从 0 重新累计到 120。
// 正确今日步数 = 3000 + 120 = 3120；旧实现会报 8000（把开机累计值整个当成今天的）。
test('同一天内手机重启：只补「重启前今天走的部分」，不把开机累计值算进来', () => {
  const rec = { date: '2026-12-20', base: 5000, detBase: 0, lastRaw: 8000, offset: 0 }
  const r = resolveTodaySteps(rec, { counter: 120, det: 0 }, '2026-12-20')
  assert.equal(r.steps, 3120)
  assert.equal(r.rec.base, 0, '重启后基线应归零')
  assert.equal(r.rec.offset, 3000, 'offset 只记重启前今天走的部分')
})

test('重启两次也只累加「今天」的部分', () => {
  let rec = { date: '2026-12-20', base: 5000, detBase: 0, lastRaw: 8000, offset: 0 }
  let r = resolveTodaySteps(rec, { counter: 120, det: 0 }, '2026-12-20')
  assert.equal(r.steps, 3120)
  // 再重启一次：counter 又归零，lastRaw 是 120
  rec = r.rec
  r = resolveTodaySteps(rec, { counter: 30, det: 0 }, '2026-12-20')
  // 第二次重启前今天已走 3000 + 120 = 3120，重启后再走 30
  assert.equal(r.steps, 3150)
})

test('没重启时行为不变（counter 正常递增）', () => {
  const rec = { date: '2026-12-20', base: 5000, detBase: 0, lastRaw: 8000, offset: 0 }
  const r = resolveTodaySteps(rec, { counter: 8600, det: 0 }, '2026-12-20')
  assert.equal(r.steps, 3600)
  assert.equal(r.rec.base, 5000)
})

test('首装（没有历史）从此刻起算，不再把开机累计算成今天', () => {
  const r = resolveTodaySteps(null, { counter: 1234, det: 0 }, '2026-12-20')
  assert.equal(r.steps, 0)
  assert.equal(r.rec.base, 1234)
})
