import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createChallenge,
  verifyDrag,
  attemptState,
  recordFail,
  recordSuccess,
  MAX_FAILS,
  LOCK_MS,
  TOLERANCE,
} from '../src/utils/human-check.js'

/** 固定序列的伪随机源，保证出题可复现 */
function seqRand(values) {
  let i = 0
  return () => values[i++ % values.length]
}

test('出题：缺口位置在合理范围内，拼图块不超出画面', () => {
  const ch = createChallenge(seqRand([0.5, 0.9, 0.2, 0.6, 0.4, 0.7, 0.3]))
  assert.ok(ch.tx >= 0.45 && ch.tx <= 0.78)
  assert.ok(ch.ty >= 0.12 && ch.ty <= 0.5)
  assert.ok(ch.bg.startsWith('data:image/svg+xml'))
  assert.ok(ch.size > 0 && ch.size < 0.5)
})

test('判定：对齐 + 动作像人 → 通过', () => {
  const ch = { tx: 0.6 }
  const r = verifyDrag(ch, { finalX: 0.61, durationMs: 800, moves: 12, straight: false })
  assert.equal(r.ok, true)
})

test('判定：没对齐 → 失败', () => {
  const ch = { tx: 0.6 }
  const r = verifyDrag(ch, { finalX: 0.2, durationMs: 800, moves: 12, straight: false })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'misaligned')
})

test('判定：容差内的偏差算通过', () => {
  const ch = { tx: 0.6 }
  assert.equal(verifyDrag(ch, { finalX: 0.6 + TOLERANCE * 0.9, durationMs: 800, moves: 9 }).ok, true)
  assert.equal(verifyDrag(ch, { finalX: 0.6 + TOLERANCE * 1.5, durationMs: 800, moves: 9 }).ok, false)
})

test('判定：脚本特征（太快 / 没有中间点 / 一步到位）→ 失败', () => {
  const ch = { tx: 0.6 }
  assert.equal(verifyDrag(ch, { finalX: 0.6, durationMs: 50, moves: 12 }).reason, 'too_fast')
  assert.equal(verifyDrag(ch, { finalX: 0.6, durationMs: 800, moves: 1 }).reason, 'too_few_moves')
  assert.equal(verifyDrag(ch, { finalX: 0.6, durationMs: 800, moves: 12, straight: true }).reason, 'script_like')
})

test('判定：没有题目 / 没有位置 → 失败', () => {
  assert.equal(verifyDrag(null, { finalX: 0.5 }).reason, 'no_challenge')
  assert.equal(verifyDrag({ tx: 0.5 }, {}).reason, 'no_position')
})

// ── 失败计数与锁定（用内存 store，不碰真存储） ──
function memStore() {
  const m = {}
  return {
    getStorageSync: (k) => m[k],
    setStorageSync: (k, v) => { m[k] = v },
  }
}

test('失败计数：满 3 次锁 30 秒，期间拒绝', () => {
  const store = memStore()
  const t0 = 1_000_000
  assert.equal(recordFail(t0, store).fails, 1)
  assert.equal(recordFail(t0, store).fails, 2)
  const third = recordFail(t0, store)
  assert.equal(third.locked, true)
  assert.equal(third.leftMs, LOCK_MS)
  const st = attemptState(t0 + 1000, store)
  assert.equal(st.locked, true)
  assert.equal(attemptState(t0 + LOCK_MS + 1, store).locked, false)
})

test('通过后清零', () => {
  const store = memStore()
  recordFail(Date.now(), store)
  recordSuccess(store)
  assert.equal(attemptState(Date.now(), store).fails, 0)
})

test('MAX_FAILS 与锁定时长是配置常量', () => {
  assert.equal(MAX_FAILS, 3)
  assert.equal(LOCK_MS, 30000)
})
