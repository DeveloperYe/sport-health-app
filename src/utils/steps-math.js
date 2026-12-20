/**
 * 本场步数计算（纯函数，便于单测）。
 *
 * 背景：Android 有两路计步数据
 *   - TYPE_STEP_COUNTER：开机累计值，精度高，但**很多机型息屏后会冻在旧值**；
 *   - TYPE_STEP_DETECTOR：每落一步发一个事件，实时，但可能漏计。
 * health.js 原本把两路先合并成 max(计步器增量, 检测器累计) 再减会话基线，
 * 结果一旦「数值较大的那一路卡住」，另一路的增量就被 max 整块吞掉 ——
 * 真机现象是走了 71 步、界面上步数恒为 0（测试版 47 的实测数据）。
 *
 * 正确做法：两路各记各的会话基线，再对**增量**取 max。
 * counter / det 用 -1 表示"该路不可用"。
 */

/** 单路增量：不可用、或读数回退（重启/传感器归零）时返回 -1 */
export function branchDelta(cur, base) {
  if (!Number.isFinite(cur) || !Number.isFinite(base)) return -1
  if (cur < 0 || base < 0) return -1
  if (cur < base) return -1 // 读数回退 → 该路本次不可信，交给另一路
  return cur - base
}

/**
 * 本场步数 = max(计步器增量, 检测器增量)。
 * @param {{counter:number, det:number}} cur  当前两路读数
 * @param {{counter:number, det:number}} base 会话开始时的两路基线
 * @returns {number} 步数；两路都不可用时返回 -1（调用方应保留上一次读数，别归零）
 */
export function sessionSteps(cur, base) {
  const c = cur || {}
  const b = base || {}
  const dc = branchDelta(c.counter, b.counter)
  const dd = branchDelta(c.det, b.det)
  if (dc < 0 && dd < 0) return -1
  return Math.max(dc, dd)
}

/** 基线是否可用于计算（任一路有效即可） */
export function baseUsable(base) {
  const b = base || {}
  return (Number.isFinite(b.counter) && b.counter >= 0) || (Number.isFinite(b.det) && b.det >= 0)
}


/**
 * 今日步数解算（纯函数）—— 把原来 health.js 里两个边界 bug 修掉。
 *
 * 修掉的两个 bug：
 *   ① 跨天时手机重启过 → 旧实现直接 base=昨日末值（例如 8000），而重启后 counter 只有 120，
 *      (counter - base) 恒为负 → counterDelta 一直是 0，今日步数长时间显示 0，只剩 detector 兜底。
 *   ② 隔了好几天没开 App → 旧实现同样 base=昨日末值，把这几天的步数全算成"今天"，严重虚增。
 *
 * 现在的规则（跨天分支）：
 *   首装（没有历史记录）      → base = 0（开机累计全额算今天）
 *   传感器暂无读数            → base = 上次末值
 *   隔了 >1 天                → base = 当前读数（从此刻起算，绝不把几天算成今天）
 *   隔 1 天（含手机重启过）    → base = min(上次末值, 当前读数)
 *
 * @param {object|null} rec 上次落盘的记录 {date, base, detBase, lastRaw, offset}
 * @param {{counter:number, det:number}} cur 当前两路读数（counter=-1 表示未就绪）
 * @param {string} today 'YYYY-MM-DD'
 * @returns {{rec:object, steps:number}} steps=-1 表示两路都不可用
 */
/** 陈旧读数时沿用上次算出来的值（没有就 0） */
function prevStepsOf(prev) {
  const n = Number(prev && prev.steps)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

export function resolveTodaySteps(rec, cur, today) {
  const c = Number(cur && cur.counter)
  const d0 = Number(cur && cur.det)
  const counter = Number.isFinite(c) ? c : -1
  const det = Number.isFinite(d0) ? d0 : 0
  const prev = rec && typeof rec === 'object' ? rec : null
  const sameDay = !!(prev && prev.date === today)

  let base
  let detBase
  let lastRaw
  let offset

  if (!sameDay) {
    const prevLast =
      prev && typeof prev.lastRaw === 'number'
        ? prev.lastRaw
        : prev && typeof prev.base === 'number'
          ? prev.base
          : null
    const gap = prev && prev.date ? daysBetween(prev.date, today) : 999
    // 首装：**从此刻起算**，不把「开机以来的累计」算成今天。
    // 原来 base = 0 → 今日 = 开机累计；手机开机几周就是几十万步（用户反馈"步数取到几十万"）。
    // 首装当天靠检测器（带时间戳）从安装那一刻开始记，不会是 0。
    if (prevLast === null || prevLast < 0) base = counter >= 0 ? counter : 0
    else if (counter < 0) base = prevLast
    else if (gap > 1) base = counter
    else base = Math.min(prevLast, counter)
    detBase = det
    offset = 0
    lastRaw = counter >= 0 ? counter : prevLast === null ? -1 : prevLast
  } else {
    base = typeof prev.base === 'number' ? prev.base : 0
    detBase = typeof prev.detBase === 'number' ? prev.detBase : 0
    lastRaw = typeof prev.lastRaw === 'number' ? prev.lastRaw : base
    offset = typeof prev.offset === 'number' ? prev.offset : 0
    // 同一天内读数回退：**不再累加 offset**（虚增根源：一次误判就把开机累计整段算进今天）。
    //   · 掉到接近 0 → 判定真重启：基线重设为当前读数（丢掉重启前那部分，宁可少算）
    //   · 只是变小（陈旧读数）→ 这次读数作废，沿用上次值
    if (counter >= 0 && lastRaw >= 0 && counter < lastRaw) {
      if (counter < REBOOT_MAX) {
        base = counter
        offset = 0
        lastRaw = counter
      } else {
        return { rec: { date: today, base, detBase, lastRaw, offset }, steps: prevStepsOf(prev) }
      }
    }
    if (counter >= 0) lastRaw = counter
    // 检测器计数回退（进程/系统清零）→ 重设基线
    if (det < detBase) detBase = det
  }

  const nextRec = { date: today, base, detBase, lastRaw, offset }
  if (counter < 0 && det <= 0) return { rec: nextRec, steps: -1 }

  // ⚠️ 不再叠加 offset：老版本累加的脏值会让今日步数一进来就多出几万
  const cDelta = counter >= base ? counter - base : 0
  const dDelta = det >= detBase ? det - detBase : 0
  // 交叉校验：计步器算出来的比检测器多 3 倍以上 → 几乎一定是基线错乱
  // （检测器只会漏计，不会虚高）。取检测器，别把几万步的假数字显示出去。
  let steps = Math.max(cDelta, dDelta)
  if (dDelta > 0 && cDelta > dDelta * 3 + 5000) steps = dDelta
  // 单日上限：基线错乱时宁可截断，也不要把「开机累计」当成今天
  return { rec: nextRec, steps: Math.min(DAILY_CAP, steps) }
}

/** 'YYYY-MM-DD' 相差天数；解析失败返回 1（按"隔一天"最保守） */
export function daysBetween(from, to) {
  const p = String(from || '').split('-')
  const q = String(to || '').split('-')
  if (p.length !== 3 || q.length !== 3) return 1
  const a = Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]))
  const b = Date.UTC(Number(q[0]), Number(q[1]) - 1, Number(q[2]))
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 1
  const days = Math.round((b - a) / 86400000)
  return days < 0 ? 1 : days
}

/** 单日步数上限：正常一天到不了 8 万，超过就说明基线错了，宁可截断也别显示几十万 */
/** 读数回退到这么小才认为是「手机重启」（开机后计步器从 0 开始）；更像是陈旧读数 */
export const REBOOT_MAX = 3000

/** 单日步数上限：正常一天到不了 8 万，超过就说明基线错了，宁可截断也别显示几十万 */
export const DAILY_CAP = 80000

/** 计步器"新鲜"窗口：这么久之内还收到过 counter 事件，就认为它没冻结 */
export const COUNTER_FRESH_MS = 20000

/**
 * 两路传感器融合（替代原来的无条件 max）。
 *
 * 原来：今日 = max(计步器增量, 检测器增量)
 *   问题：检测器会**虚增**（有些机型把非走路的摆动也当成一步），
 *   只要它比计步器高就一直取它 → 系统性偏高。
 *
 * 现在：看计步器新不新鲜
 *   · 新鲜（20s 内还收到过 counter 事件）→ **只信计步器**
 *     （硬件累计值最准；检测器只用来判断"人是不是在走"，不参与取值）
 *   · 冻结 / 未知（息屏后很多机型不再投递事件）→ 用检测器补上，取 max
 *
 * @param {{cDelta:number, dDelta:number, counterAgeMs:number}} p
 *   cDelta / dDelta：两路今日增量；<0 表示该路不可用
 *   counterAgeMs：距上一次收到 counter 事件的毫秒数；负数/非数字表示未知
 * @returns {number} 今日步数；两路都不可用返回 -1
 */
export function fuseSteps(p = {}) {
  const c = Number(p.cDelta)
  const d = Number(p.dDelta)
  const cOk = Number.isFinite(c) && c >= 0
  const dOk = Number.isFinite(d) && d >= 0
  if (!cOk && !dOk) return -1
  if (!cOk) return d
  if (!dOk) return c
  const age = Number(p.counterAgeMs)
  const fresh = Number.isFinite(age) && age >= 0 && age <= COUNTER_FRESH_MS
  return fresh ? c : Math.max(c, d)
}
