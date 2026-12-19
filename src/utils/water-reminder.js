/**
 * 喝水提醒：系统通知 + 点通知直接记一杯。
 *
 * 判断逻辑全部是纯函数（可在 node --test 覆盖），读写与通知在 impure 部分。
 *
 * 平台与限制（**界面上必须如实写，不能承诺做不到的事**）：
 *   App      —— `plus.push.createMessage()` 发**本地通知**（不经过任何服务器），
 *               点击通知 → 打开 App 并由本模块自动记一杯（等于「通知栏打卡」）。
 *   限制     —— App 进程被系统杀掉后不会再触发（真正的后台定时需要 AlarmManager + 原生
 *               通知按钮，属下一阶段）；所以文案写「App 在后台时提醒」，不写「关了也会提醒」。
 *   H5       —— 不发通知（浏览器权限与时机都不可控），只在页面内给下一步提示。
 */

import { getWater, setWater } from './diet-store.js'
import { getWaterPrefs, getLastCupAt } from './water-store.js'
import { waterPlan, inDrinkWindow, cooldownLeftMs } from './water-plan.js'

const KEY_CFG = 'fh_water_reminder'

/** 提醒配置：默认关闭（不打扰），用户自己开 */
export function getReminderCfg() {
  try {
    const o = uni.getStorageSync(KEY_CFG)
    if (o && typeof o === 'object') {
      return {
        enabled: !!o.enabled,
        silencedUntil: Number(o.silencedUntil) || 0, // 「今天不再提醒」到当天 23:59
      }
    }
  } catch (e) {
    /* ignore */
  }
  return { enabled: false, silencedUntil: 0 }
}

export function setReminderCfg(patch) {
  const next = { ...getReminderCfg(), ...(patch || {}) }
  try {
    uni.setStorageSync(KEY_CFG, next)
  } catch (e) {
    /* ignore */
  }
  return next
}

/**
 * 纯函数：现在该不该提醒。
 *
 * 抑制条件（任一成立就不提醒，且**各自有独立理由**，写在 reason 里便于调试）：
 *   - 开关关（enabled=false）
 *   - 今天被「不再提醒」静音（nowMs < silencedUntil）
 *   - 不在允许时段（startHour ≤ h < endHour）
 *   - 已达标（cups ≥ goalCups）
 *   - 距上一杯不足一个间隔（冷却中）
 *
 * @returns {{remind:boolean, reason:string, nextAtMs:number|null, leftMs:number}}
 */
export function shouldRemind(p) {
  const o = p || {}
  const nowMs = Number(o.nowMs) || Date.now()
  const intervalMin = Math.max(1, Number(o.intervalMin) || 120)
  const cups = Math.max(0, Number(o.cups) || 0)
  const goalCups = Math.max(0, Number(o.goalCups) || 0)
  const lastCupAt = Number(o.lastCupAt) || 0

  if (!o.enabled) return { remind: false, reason: 'disabled', nextAtMs: null, leftMs: 0 }
  if (Number(o.silencedUntil) > nowMs) {
    return { remind: false, reason: 'silenced', nextAtMs: Number(o.silencedUntil), leftMs: Number(o.silencedUntil) - nowMs }
  }
  const d = new Date(nowMs)
  if (!inDrinkWindow(d, Number(o.startHour), Number(o.endHour))) {
    return { remind: false, reason: 'out-of-window', nextAtMs: null, leftMs: 0 }
  }
  if (goalCups > 0 && cups >= goalCups) {
    return { remind: false, reason: 'goal-reached', nextAtMs: null, leftMs: 0 }
  }
  const leftMs = cooldownLeftMs(lastCupAt, intervalMin, nowMs)
  if (leftMs > 0) {
    return { remind: false, reason: 'cooldown', nextAtMs: nowMs + leftMs, leftMs }
  }
  return { remind: true, reason: 'due', nextAtMs: nowMs, leftMs: 0 }
}

function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}

/** 组装一次判断所需的实时参数（读存储 + 计划） */
export function buildRemindInput(nowMs = Date.now()) {
  const cfg = getReminderCfg()
  const prefs = getWaterPrefs()
  const plan = waterPlan({
    cupMl: prefs.cupMl,
    startHour: prefs.startHour,
    endHour: prefs.endHour,
    goalMlOverride: prefs.goalMlOverride,
  })
  const last = readLastCupAt(nowMs)
  return {
    enabled: cfg.enabled,
    silencedUntil: cfg.silencedUntil,
    nowMs,
    intervalMin: plan.intervalMin,
    startHour: prefs.startHour,
    endHour: prefs.endHour,
    cups: getWater(todayStr(new Date(nowMs))),
    goalCups: plan.cups,
    lastCupAt: last,
  }
}

function readLastCupAt(nowMs) {
  try {
    const d = new Date(Number(nowMs) || Date.now())
    const p = (n) => String(n).padStart(2, '0')
    const key = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
    return Number(getLastCupAt(key)) || 0
  } catch (e) {
    return 0
  }
}

/**
 * 发本地通知（App）或页面内提示（H5）。
 * 点击通知后由 installClickHandler 记一杯。
 */
const CHANNEL_ID = 'fh-water-reminder'

/**
 * 打包时没勾 Push 模块的话，**访问 plus.push 这个属性本身就会抛错**
 * （"打包时未添加push模块"），不是返回 undefined —— 所以不能写 if (plus.push)，
 * 必须 try/catch 包起来。
 */
function hasPush() {
  try {
    return typeof plus !== 'undefined' && !!plus.push && typeof plus.push.createMessage === 'function'
  } catch (e) {
    return false
  }
}

/**
 * 通知就绪检查（App 端）：
 *   ① Android 13+（API 33）必须运行时申请 POST_NOTIFICATIONS —— 只在 Manifest 声明不够
 *   ② Android 8+（API 26）必须有通知渠道，否则通知不显示
 * 返回 { ok, granted, reason }，任何一步失败都降级成 reason，绝不抛。
 */
export function ensureNotificationReady() {
  const res = { ok: false, granted: false, reason: '' }
  if (typeof plus === 'undefined' || !plus.android) {
    res.reason = 'H5 环境没有本地通知（真机才需要）'
    return res
  }
  try {
    const Build = plus.android.importClass('android.os.Build')
    const sdk = Number(plus.android.invoke(Build.VERSION, 'SDK_INT')) || 0
    const main = plus.android.runtimeMainActivity()
    if (sdk >= 33) {
      let granted = false
      try {
        // Activity.checkSelfPermission（API 23+）最稳；ContextCompat 在部分 ROM 上 import 不到
        const code = plus.android.invoke(main, 'checkSelfPermission', 'android.permission.POST_NOTIFICATIONS')
        granted = Number(code) === 0
      } catch (e) {
        try {
          const ContextCompat = plus.android.importClass('androidx.core.content.ContextCompat')
          const code = plus.android.invoke(ContextCompat, 'checkSelfPermission', main, 'android.permission.POST_NOTIFICATIONS')
          granted = Number(code) === 0
        } catch (e2) {
          /* 拿不到就当作未授权 */
        }
      }
      if (!granted) {
        try {
          plus.android.invoke(main, 'requestPermissions', ['android.permission.POST_NOTIFICATIONS'], 1001)
          res.ok = true
          res.granted = false
          res.reason = '已弹出通知权限申请，请点「允许」'
          return res
        } catch (e2) {
          // 申请失败不拦开关：提醒本身照常启动，只是发通知时再提示去系统设置开权限
          res.ok = true
          res.granted = false
          res.reason = '需要通知权限：请到系统设置 → 应用 → 通知里打开'
          return res
        }
      }
    }
    res.granted = true
    if (sdk >= 26) {
      try {
        const ch = plus.android.newObject('android.app.NotificationChannel', CHANNEL_ID, '喝水提醒', 4)
        plus.android.invoke(ch, 'setDescription', '按计划间隔提醒喝水')
        const nm = plus.android.invoke(main, 'getSystemService', 'notification')
        plus.android.invoke(nm, 'createNotificationChannel', ch)
      } catch (e) {
        /* 渠道建不出来不阻断：plus.push 可能用默认渠道 */
      }
    }
    res.ok = true
    return res
  } catch (e) {
    res.reason = (e && e.message) || String(e)
    return res
  }
}

/** 发一条测试通知（设置里的按钮用）：真机点一下就知道通知链路通没通 */
export function sendTestNotification() {
  const ready = ensureNotificationReady()
  if (!ready.ok) {
    uni.showModal({ title: '通知还没就绪', content: ready.reason || '未知原因', showCancel: false })
    return ready
  }
  const via = hasPush() ? 'push 模块' : 'Android 原生通知'
  const sent = notifyWater({ cupMl: Number(getWaterPrefs().cupMl) || 250, cups: 0, goalCups: 0 })
  uni.showToast({ title: sent ? '测试通知已发送（' + via + '）' : '发送失败', icon: 'none' })
  return { ok: sent, granted: true, reason: '', via }
}

/**
 * 发本地通知。
 *
 * 两条通路（自动选择）：
 *   ① plus.push.createMessage —— 需要打包时勾选 Push 模块。**本工程的 SDK 里没有 push/APS 类**
 *      （已核 lib.5plus.base-release.aar / uniapp-v8-release.aar，push 相关条目为 0），
 *      所以真机上 plus.push 不存在，调用会报「打包时未添加push模块」。
 *   ② Android 原生 NotificationManager + Notification.Builder —— 只用系统类，
 *      不依赖任何 DCloud 模块，本工程可直接用。
 */
export function notifyWater(plan = {}) {
  const title = '该喝水了'
  const body = plan.cupMl
    ? `已喝 ${plan.cups || 0}/${plan.goalCups || 0} 杯 · 点这里记一杯（${plan.cupMl} ml）`
    : `已喝 ${plan.cups || 0}/${plan.goalCups || 0} 杯 · 点这里记一杯`
  const payload = { fhWater: 1, date: todayStr() }

  if (hasPush()) {
    try {
      plus.push.createMessage(body, JSON.stringify(payload), { title, cover: false, delay: 0 })
      return true
    } catch (e) {
      /* 落到下面的原生通路 */
    }
  }
  if (typeof plus !== 'undefined' && plus.android) {
    if (notifyViaAndroid(title, body, payload)) return true
  }
  uni.showToast({ title: '该喝水了', icon: 'none' })
  return false
}

/** Android 原生通知（不依赖 push 模块） */
function notifyViaAndroid(title, body, payload) {
  try {
    const main = plus.android.runtimeMainActivity()
    const Build = plus.android.importClass('android.os.Build')
    const sdk = Number(plus.android.invoke(Build.VERSION, 'SDK_INT')) || 0
    const nm = plus.android.invoke(main, 'getSystemService', 'notification')
    if (sdk >= 26) {
      const ch = plus.android.newObject('android.app.NotificationChannel', CHANNEL_ID, '喝水提醒', 4)
      plus.android.invoke(ch, 'setDescription', '按计划间隔提醒喝水')
      plus.android.invoke(nm, 'createNotificationChannel', ch)
    }
    const builder =
      sdk >= 26
        ? plus.android.newObject('android.app.Notification$Builder', main, CHANNEL_ID)
        : plus.android.newObject('android.app.Notification$Builder', main)
    plus.android.invoke(builder, 'setContentTitle', title)
    plus.android.invoke(builder, 'setContentText', body)
    plus.android.invoke(builder, 'setAutoCancel', true)
    // 小图标：优先用应用自带 icon，找不到就用系统自带提醒图标
    let iconId = 0
    try {
      const pkg = plus.android.invoke(main, 'getPackageName')
      const res = plus.android.invoke(main, 'getResources')
      iconId = Number(plus.android.invoke(res, 'getIdentifier', 'icon', 'drawable', pkg)) || 0
      if (!iconId) iconId = Number(plus.android.invoke(res, 'getIdentifier', 'ic_popup_reminder', 'drawable', 'android')) || 0
    } catch (e) {
      iconId = 0
    }
    if (iconId) plus.android.invoke(builder, 'setSmallIcon', iconId)
    // 点击通知 → 打开 App，并把「记一杯」参数带进去（App onShow 里读 plus.runtime.arguments）
    try {
      const pkg = plus.android.invoke(main, 'getPackageName')
      const pm = plus.android.invoke(main, 'getPackageManager')
      const intent = plus.android.invoke(pm, 'getLaunchIntentForPackage', pkg)
      if (intent) {
        plus.android.invoke(intent, 'putExtra', 'fhWater', 1)
        plus.android.invoke(intent, 'putExtra', 'fhDate', payload.date)
        const PendingIntent = plus.android.importClass('android.app.PendingIntent')
        // FLAG_IMMUTABLE(67108864) | FLAG_UPDATE_CURRENT(134217728)
        const pi = plus.android.invoke(PendingIntent, 'getActivity', main, 1001, intent, 67108864 | 134217728)
        plus.android.invoke(builder, 'setContentIntent', pi)
      }
    } catch (e) {
      /* 拿不到 PendingIntent 就只是普通通知，点它只会打开 App */
    }
    const n = plus.android.invoke(builder, 'build')
    plus.android.invoke(nm, 'notify', 1001, n)
    return true
  } catch (e) {
    return false
  }
}

/** App 启动/回前台时读「点通知记一杯」的参数；读到就记一杯并返回 true */
export function consumeWaterLaunchArgs() {
  try {
    if (typeof plus === 'undefined' || !plus.runtime) return false
    const args = plus.runtime.arguments
    if (!args) return false
    const hit = typeof args === 'string' ? /fhWater/.test(args) : !!args.fhWater
    if (!hit) return false
    const date = (typeof args === 'string' && /fhDate=([\d-]+)/.exec(args)) ? RegExp.$1 : args.fhDate
    logCupFromNotification({ date })
    return true
  } catch (e) {
    return false
  }
}

/** 点通知 → 记一杯（幂等：同一条通知只加一次由调用方保证） */
export function logCupFromNotification(payload) {
  const date = (payload && payload.date) || todayStr()
  const cur = getWater(date)
  setWater(date, cur + 1)
  uni.showToast({ title: '已记录 1 杯', icon: 'none' })
  return cur + 1
}

let timer = null
let clickBound = false

/** 装上通知点击监听（App 端只装一次） */
export function installClickHandler() {
  if (clickBound) return
  if (!hasPush()) return
  clickBound = true
  try {
    plus.push.addEventListener('click', (msg) => {
      try {
        const payload = typeof msg.payload === 'string' ? JSON.parse(msg.payload) : msg.payload
        if (payload && payload.fhWater) logCupFromNotification(payload)
      } catch (e) {
        /* 不是我们的通知，忽略 */
      }
    })
  } catch (e) {
    clickBound = false
  }
}

/** 启动轮询（每分钟检查一次；只在 App 进程存活时有效） */
export function startWaterReminder(opt = {}) {
  stopWaterReminder()
  const everyMs = Number(opt.everyMs) > 0 ? Number(opt.everyMs) : 60000
  installClickHandler()
  timer = setInterval(() => {
    const input = buildRemindInput()
    const r = shouldRemind(input)
    if (!r.remind) return
    notifyWater({ cupMl: Number(getWaterPrefs().cupMl) || 250, cups: input.cups, goalCups: input.goalCups })
    // 记下"提醒过了"：把 lastAt 推到冷却点，避免同一分钟内连发
    bumpCooldown()
  }, everyMs)
  return true
}

export function stopWaterReminder() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function bumpCooldown() {
  // 只把"最近一杯时间"推到现在（用于冷却），**不加杯数** ——
  // water-store 的 drinkOneCup 会真的 +1 杯，那是用户动作，不能被提醒逻辑冒用。
  try {
    const d = new Date()
    const p = (n) => String(n).padStart(2, '0')
    const key = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
    let all = {}
    try {
      const v = uni.getStorageSync('fh_water_last')
      all = v && typeof v === 'object' ? v : {}
    } catch (e) {
      all = {}
    }
    all[key] = Date.now()
    uni.setStorageSync('fh_water_last', all)
  } catch (e) {
    /* ignore */
  }
}

/** 供测试/调试：把内部计时器状态暴露出来 */
export function isReminderRunning() {
  return !!timer
}

