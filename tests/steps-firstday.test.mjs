import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveTodaySteps, DAILY_CAP } from '../src/utils/steps-math.js'

test('首装：不再把开机累计算成今天（原来会显示几十万）', () => {
  const r = resolveTodaySteps(null, { counter: 350000, det: 0 }, '2026-12-20')
  assert.equal(r.steps, 0, '首装从此刻起算，今天从 0 开始（靠检测器记）')
  assert.equal(r.rec.base, 350000, '基线 = 当前读数')
})

test('首装：当天走步后按检测器增量显示', () => {
  const first = resolveTodaySteps(null, { counter: 350000, det: 0 }, '2026-12-20')
  const r = resolveTodaySteps(first.rec, { counter: 350200, det: 200 }, '2026-12-20')
  assert.equal(r.steps, 200)
})

test('单日上限：基线错乱时截断，不会显示几十万', () => {
  const rec = { date: '2026-12-20', base: 0, detBase: 0, lastRaw: 0, offset: 0 }
  const r = resolveTodaySteps(rec, { counter: 900000, det: 0 }, '2026-12-20')
  assert.equal(r.steps, DAILY_CAP)
})

test('正常一天不会触到上限', () => {
  const rec = { date: '2026-12-20', base: 5000, detBase: 0, lastRaw: 5000, offset: 0 }
  const r = resolveTodaySteps(rec, { counter: 5000 + 12345, det: 0 }, '2026-12-20')
  assert.equal(r.steps, 12345)
})

test('隔多天没开：仍从此刻起算（不把几天算成今天）', () => {
  const rec = { date: '2026-12-15', base: 1000, detBase: 0, lastRaw: 20000, offset: 0 }
  const r = resolveTodaySteps(rec, { counter: 26000, det: 0 }, '2026-12-20')
  assert.equal(r.steps, 0)
  assert.equal(r.rec.base, 26000)
})
