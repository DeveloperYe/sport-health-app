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
    // 同一天内手机重启：counter 归零。
    // ⚠️ 只能补「重启前**今天**已经走的部分」= lastRaw − base，并把 base 归零
    //   （重启后 counter 从 0 重新累计）。
    //   原来写的是 offset += lastRaw（把**开机以来的累计值**整个当成今天的），
    //   而后面还有 counter >= base 的守卫（重启后 counter 远小于 base），
    //   于是 cDelta = offset = 开机累计值 —— 比真实值多出 base（实测能虚增几千步）。
    if (counter >= 0 && lastRaw >= 0 && counter < lastRaw) {
      if (lastRaw > base) offset += lastRaw - base
      base = 0
    }
    if (counter >= 0) lastRaw = counter
    // 检测器计数回退（进程/系统清零）→ 重设基线
    if (det < detBase) detBase = det
  }

  const nextRec = { date: today, base, detBase, lastRaw, offset }
  if (counter < 0 && det <= 0) return { rec: nextRec, steps: -1 }

  const cDelta = offset + (counter >= base ? counter - base : 0)
  const dDelta = det >= detBase ? det - detBase : 0
  // 单日上限：基线错乱时宁可截断，也不要把「开机累计」当成今天（用户反馈几十万步）
  const steps = Math.min(DAILY_CAP, Math.max(cDelta, dDelta))
  return { rec: nextRec, steps }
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
