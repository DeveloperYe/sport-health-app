/**
 * 云同步：本地优先，云端只是「另一份副本」。
 *
 * 存什么（按用户口径）：
 *   · 个人健康信息：身高 / 体重 / 年龄 / 身体参数 / 每日目标 / 体重日志
 *   · 最近 3 个月的运动历史：跑步健走记录（fh_records）+ 其他运动（fh_activity_days）
 *   · 三环数据（滚动一周）：fh_daily_<日期> + 饮水（fh_water_days）—— 给近 7 天看板用
 *   · 饮食（fh_diet_days，3 个月）：今日热量缺口要用，顺带一起同步
 *   · 不传：账号口令、会话 token、地图缓存、权限授予、计步校准（设备本地状态）
 *
 * 什么时候同步：
 *   · 每天第一次打开 App（maybeAutoSync）
 *   · 登录成功（syncAfterLogin：把云端数据落到这台手机）
 *   · 「我的 → 立即同步」按钮
 *
 * 冲突策略（宁可不丢数据）：
 *   · 按天对象 / 数组 → **并集**（同一天/同一条以云端为准，因为云端是上次合并的结果）
 *   · 标量（体重、目标…）→ 云端为准
 *   合并完会把并集再推回去，所以两边都不会丢。
 */

import { apiRequest, getSession } from './api-client.js'
import { isApiConfigured } from '@/config/api-config.js'

export const SNAPSHOT_VERSION = 1

const STATE_KEY = 'fh_sync_state'
const DAILY_PREFIX = 'fh_daily_'

/** 标量键：云端为准 */
const SCALAR_KEYS = ['fh_age', 'fh_height', 'fh_weight', 'fh_body', 'fh_goals', 'fh_targets', 'fh_theme_mode']
/** 按天对象键 → 保留天数 */
const DAY_MAP_KEYS = { fh_activity_days: 90, fh_diet_days: 90, fh_water_days: 7 }
/** 数组键 → 保留天数 + 主键字段 */
const ARRAY_KEYS = {
  fh_weight_log: { days: 90, idOf: (x) => (x && (x.d || x.date)) || '' },
  fh_records: { days: 90, idOf: (x) => (x && x.id) || '' },
}
/** 三环按天统计（滚动一周） */
const DAILY_DAYS = 7

const pad = (n) => String(n).padStart(2, '0')
export function dateStr(d = new Date()) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
function cutoffOf(days, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))
  return dateStr(d)
}

/** 读一个存储键：兼容「对象 / JSON 字符串 / {type,data} 包装」三种形态 */
function readKey(key) {
  let raw
  try {
    raw = uni.getStorageSync(key)
  } catch (e) {
    return undefined
  }
  if (raw === undefined || raw === null || raw === '') return undefined
  let o = raw
  if (typeof o === 'string') {
    try {
      o = JSON.parse(o)
    } catch (e) {
      return undefined
    }
  }
  if (o && typeof o === 'object' && !Array.isArray(o) && 'type' in o && 'data' in o) o = o.data
  return o
}

function writeKey(key, value) {
  try {
    uni.setStorageSync(key, value)
    return true
  } catch (e) {
    return false
  }
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

/** 组装要上传的快照（已按各自窗口裁剪） */
export function buildSnapshot(now = new Date()) {
  const data = {}

  for (const k of SCALAR_KEYS) {
    const v = readKey(k)
    if (v !== undefined) data[k] = v
  }

  for (const [k, days] of Object.entries(DAY_MAP_KEYS)) {
    const m = readKey(k)
    if (!isObj(m)) continue
    const cut = cutoffOf(days, now)
    const kept = {}
    for (const d of Object.keys(m)) if (d >= cut) kept[d] = m[d]
    if (Object.keys(kept).length) data[k] = kept
  }

  for (const [k, cfg] of Object.entries(ARRAY_KEYS)) {
    const arr = readKey(k)
    if (!Array.isArray(arr)) continue
    const cut = cutoffOf(cfg.days, now)
    const kept = arr.filter((x) => x && (x.d || x.date || '') >= cut)
    if (kept.length) data[k] = kept
  }

  // 三环按天统计：只带最近 7 天
  const daily = {}
  for (let i = 0; i < DAILY_DAYS; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const ds = dateStr(d)
    const v = readKey(DAILY_PREFIX + ds)
    if (v !== undefined) daily[ds] = v
  }
  if (Object.keys(daily).length) data.__daily = daily

  return { version: SNAPSHOT_VERSION, exportedAt: new Date().toISOString(), data }
}

/** 把云端快照并进本地，返回实际写入的键数 */
export function applySnapshot(snapshot) {
  // ⚠️ 步数是**设备本地传感器**的数据，不是账号数据：
  // 换设备登录时，云端记着"今天在另一台设备走了 2000 步"，而这台设备只有 300 步 ——
  // 两者不能相加，也不能互相覆盖（会把基线弄乱、还会重复计）。
  // 所以：云端快照里的今日步数只作为"其他设备"的信息保留，**不写进本机当日步数**。
  const __cloudSteps = (() => {
    try {
      const d = snapshot && snapshot.data && snapshot.data.__daily
      const row = d && d[dateStr()]
      return row && typeof row.steps === 'number' ? row.steps : null
    } catch (e) {
      return null
    }
  })()
  if (!snapshot || !isObj(snapshot.data)) return 0
  const incoming = snapshot.data
  let written = 0

  for (const k of SCALAR_KEYS) {
    if (incoming[k] !== undefined && writeKey(k, incoming[k])) written++
  }

  for (const k of Object.keys(DAY_MAP_KEYS)) {
    const cloud = incoming[k]
    if (!isObj(cloud)) continue
    const local = readKey(k)
    const merged = isObj(local) ? { ...local, ...cloud } : { ...cloud }
    if (writeKey(k, merged)) written++
  }

  for (const [k, cfg] of Object.entries(ARRAY_KEYS)) {
    const cloud = incoming[k]
    if (!Array.isArray(cloud)) continue
    const local = readKey(k)
    const map = new Map()
    if (Array.isArray(local)) for (const x of local) if (x) map.set(cfg.idOf(x), x)
    for (const x of cloud) if (x) map.set(cfg.idOf(x), x) // 云端覆盖同一条
    const merged = [...map.values()].sort((a, b) => String(cfg.idOf(a)).localeCompare(String(cfg.idOf(b))))
    if (writeKey(k, merged)) written++
  }

  if (isObj(incoming.__daily)) {
    const today = dateStr()
    for (const [d, v] of Object.entries(incoming.__daily)) {
      let row = v
      if (d === today && isObj(row)) {
        // 今天的步数以**本机传感器**为准：云端那份是别的设备走的，既不能覆盖也不能相加。
        // （用户指出：换设备登录时云端 2000 步、本机 300 步，混在一起基线就乱了）
        const local = readKey(DAILY_PREFIX + d)
        if (isObj(local) && typeof local.steps === 'number') row = { ...row, steps: local.steps }
        if (__cloudSteps !== null) {
          try {
            uni.setStorageSync('fh_cloud_steps_' + d, __cloudSteps)
          } catch (e) {
            /* 记不下就算了 */
          }
        }
      }
      if (writeKey(DAILY_PREFIX + d, row)) written++
    }
  }
  return written
}

// ── 同步状态（给「我的」页显示） ────────────────────────────────────────
export function getSyncState() {
  const s = readKey(STATE_KEY)
  return isObj(s) ? s : { lastSyncAt: '', lastOk: null, lastError: '', day: '' }
}

function setSyncState(patch) {
  const next = { ...getSyncState(), ...patch }
  writeKey(STATE_KEY, next)
  return next
}

/**
 * 立即同步：拉云端 → 并进本地 → 把并集推回云端。
 * @returns {Promise<{ok:boolean, error:string, pulled:number, pushed:boolean}>}
 */
export async function syncNow() {
  if (!isApiConfigured()) return { ok: false, error: 'not_configured', pulled: 0, pushed: false }
  if (!getSession()) return { ok: false, error: 'unauthorized', pulled: 0, pushed: false }

  const pull = await apiRequest('snapshot', { method: 'GET' })
  if (!pull.ok) {
    setSyncState({ lastOk: false, lastError: pull.error })
    return { ok: false, error: pull.error, pulled: 0, pushed: false }
  }

  const pulled = pull.data && pull.data.snapshot ? applySnapshot(pull.data.snapshot) : 0

  const push = await apiRequest('snapshot', { method: 'POST', body: { snapshot: buildSnapshot() }, timeout: 30000 })
  if (!push.ok) {
    setSyncState({ lastOk: false, lastError: push.error })
    return { ok: false, error: push.error, pulled, pushed: false }
  }

  setSyncState({ lastSyncAt: new Date().toISOString(), lastOk: true, lastError: '', day: dateStr() })
  return { ok: true, error: '', pulled, pushed: true }
}

/** 每天第一次打开时同步一次（失败不打扰用户，只记状态） */
export async function maybeAutoSync() {
  const st = getSyncState()
  if (st.day === dateStr()) return { ok: true, skipped: true }
  return syncNow()
}

/** 登录成功后调用：把云端数据落到这台手机 */
export async function syncAfterLogin() {
  return syncNow()
}
