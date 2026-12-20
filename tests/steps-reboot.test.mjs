import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveTodaySteps, REBOOT_MAX } from '../src/utils/steps-math.js'

// 新口径（用户实测到七万多步的虚增后改的）：
//   · 读数回退且掉到接近 0 → 判定真重启：**基线重设为当前读数**，不累加 offset
//     （丢掉重启前那部分，宁可少算也不虚增）
//   · 读数只是变小（陈旧读数 / 批次延迟）→ 这次读数作废，沿用上次值

test('同一天内手机重启：基线重设，不累加 offset（不会把开机累计算进今天）', () => {
  const rec = { date: '2026-12-20', base: 5000, detBase: 0, lastRaw: 8000, offset: 0, steps: 3000 }
  const r = resolveTodaySteps(rec, { counter: 120, det: 0 }, '2026-12-20')
  assert.equal(r.rec.base, 120, '基线重设为当前读数')
  assert.equal(r.rec.offset, 0, 'offset 必须是 0')
  assert.equal(r.steps, 0, '重启前那部分丢掉，今天从 0 重新算')
})

test('重启后继续走：按新基线正常累加', () => {
  let rec = { date: '2026-12-20', base: 5000, detBase: 0, lastRaw: 8000, offset: 0, steps: 3000 }
  let r = resolveTodaySteps(rec, { counter: 120, det: 0 }, '2026-12-20')
  r = resolveTodaySteps(r.rec, { counter: 320, det: 200 }, '2026-12-20')
  assert.equal(r.steps, 200, 'counter 增量 200 / 检测器增量 200')
})

test('陈旧读数（变小但不是接近 0）：整条作废，沿用上次值，不动基线', () => {
  const rec = { date: '2026-12-20', base: 5000, detBase: 0, lastRaw: 8000, offset: 0, steps: 3000 }
  const r = resolveTodaySteps(rec, { counter: 6000, det: 0 }, '2026-12-20')
  assert.equal(r.steps, 3000, '沿用上次值')
  assert.equal(r.rec.base, 5000, '基线不动')
  assert.equal(r.rec.lastRaw, 8000, 'lastRaw 不动')
})

test('重启阈值是配置常量', () => {
  assert.equal(REBOOT_MAX, 3000)
})
