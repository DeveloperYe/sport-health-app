/**
 * 注册防机器人：**图片滑块（拼图对齐）**，纯本地离线。
 *
 * 为什么不用算术题 / 文字验证码：用户明确要求"不要纯算术题"，要么滑块，
 * 要么把验证码藏进难以识别的图片里。图片滑块在手机上最顺手，也不依赖后端。
 *
 * 设计要点：
 *   · 纯函数都在这里（可单测）：出题、判定、失败计数与锁定
 *   · 背景图用 SVG data URL 现场生成（随机色块 + 干扰线），不依赖 canvas
 *     （本项目实测 uni.createCanvasContext 在 H5 上会静默失败）
 *   · 判定不只看"对没对齐"，还看动作像不像人：拖动时长 ≥ 250ms、至少有 3 次移动事件、
 *     轨迹不是一条直线（首尾两点直接到位视为脚本）
 *   · 失败 3 次锁 30 秒（存在本地，按设备维度限流）
 *
 * 注意：本地离线方案挡的是"脚本批量填表"这类自动化，挡不住能读 DOM 的高级对手；
 * 真要防刷还得靠服务端限流与验证码（现在后端已有 IP/账号双层限流）。
 */

export const MAX_FAILS = 3
export const LOCK_MS = 30000
export const TOLERANCE = 0.035 // 允许的水平误差（占轨道宽度比例）
export const MIN_DURATION_MS = 250
export const MIN_MOVES = 3

const STORE_KEY = 'fh_human_check'

/** 可注入的随机源（单测用固定序列） */
function rnd(rand, a, b) {
  return a + (b - a) * rand()
}

/** 生成一张随机背景（SVG data URL）：色块 + 干扰线 + 噪点 */
export function buildBackground(seedRand, w = 300, h = 150) {
  const palette = ['#0bbf9a', '#f39e49', '#499ef3', '#f97066', '#7c5cff', '#22c55e', '#eab308']
  const parts = []
  parts.push(`<rect width="${w}" height="${h}" fill="#f4f6f8"/>`)
  for (let i = 0; i < 7; i++) {
    const cx = rnd(seedRand, 0, w)
    const cy = rnd(seedRand, 0, h)
    const r = rnd(seedRand, 18, 60)
    const c = palette[Math.floor(seedRand() * palette.length) % palette.length]
    const op = rnd(seedRand, 0.25, 0.6).toFixed(2)
    parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${c}" opacity="${op}"/>`)
  }
  for (let i = 0; i < 6; i++) {
    const x1 = rnd(seedRand, 0, w)
    const y1 = rnd(seedRand, 0, h)
    const x2 = rnd(seedRand, 0, w)
    const y2 = rnd(seedRand, 0, h)
    parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#101828" stroke-opacity="0.22" stroke-width="1.5"/>`)
  }
  for (let i = 0; i < 40; i++) {
    const x = rnd(seedRand, 0, w)
    const y = rnd(seedRand, 0, h)
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1" fill="#101828" opacity="0.25"/>`)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${parts.join('')}</svg>`
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg)
}

/**
 * 出一道题。
 * @param {() => number} rand 随机源
 * @returns {{id:string, tx:number, ty:number, size:number, bg:string}}
 *   tx / ty 是缺口位置（0..1 比例，tx 为拼图块左边缘）
 */
export function createChallenge(rand = Math.random) {
  const size = 0.2 // 拼图块边长占宽度比例
  const tx = rnd(rand, 0.45, 0.78)
  const ty = rnd(rand, 0.12, 0.5)
  return {
    id: Math.floor(rand() * 1e9).toString(36),
    tx,
    ty,
    size,
    bg: buildBackground(rand),
  }
}

/**
 * 判定一次拖动。
 * @param {{tx:number}} challenge
 * @param {{finalX:number, durationMs:number, moves:number, straight:boolean}} drag
 *   finalX：松手时拼图块左边缘位置（0..1 比例）
 *   straight：是否"从起点直接跳到终点"（没有任何中间点）——脚本特征
 */
export function verifyDrag(challenge, drag = {}) {
  const finalX = Number(drag.finalX)
  const durationMs = Number(drag.durationMs) || 0
  const moves = Number(drag.moves) || 0
  if (!challenge) return { ok: false, reason: 'no_challenge' }
  if (!(finalX >= 0)) return { ok: false, reason: 'no_position' }
  if (durationMs < MIN_DURATION_MS) return { ok: false, reason: 'too_fast' }
  if (moves < MIN_MOVES) return { ok: false, reason: 'too_few_moves' }
  if (drag.straight) return { ok: false, reason: 'script_like' }
  if (Math.abs(finalX - challenge.tx) > TOLERANCE) return { ok: false, reason: 'misaligned' }
  return { ok: true, reason: '' }
}

// ── 失败计数与锁定（存本地，按设备维度） ────────────────────────────────
function readStore(store) {
  try {
    const s = store || (typeof uni !== 'undefined' ? uni : null)
    if (!s) return {}
    const v = s.getStorageSync(STORE_KEY)
    return v && typeof v === 'object' ? v : {}
  } catch (e) {
    return {}
  }
}

function writeStore(data, store) {
  try {
    const s = store || (typeof uni !== 'undefined' ? uni : null)
    if (!s) return
    s.setStorageSync(STORE_KEY, data)
  } catch (e) {
    /* ignore */
  }
}

/** 当前状态：{ fails, lockedUntil, locked } */
export function attemptState(now = Date.now(), store) {
  const d = readStore(store)
  const lockedUntil = Number(d.lockedUntil) || 0
  return {
    fails: Number(d.fails) || 0,
    lockedUntil,
    locked: lockedUntil > now,
    leftMs: lockedUntil > now ? lockedUntil - now : 0,
  }
}

/** 记一次失败；满 MAX_FAILS 就锁 LOCK_MS */
export function recordFail(now = Date.now(), store) {
  const d = readStore(store)
  const fails = (Number(d.fails) || 0) + 1
  if (fails >= MAX_FAILS) {
    const next = { fails: 0, lockedUntil: now + LOCK_MS }
    writeStore(next, store)
    return { fails, locked: true, lockedUntil: next.lockedUntil, leftMs: LOCK_MS }
  }
  const next = { fails, lockedUntil: 0 }
  writeStore(next, store)
  return { fails, locked: false, lockedUntil: 0, leftMs: 0 }
}

/** 通过后清零 */
export function recordSuccess(store) {
  writeStore({ fails: 0, lockedUntil: 0 }, store)
}
