/**
 * 同心环的几何计算（纯函数，供健康页 rings() / ringCaps() 共用）。
 *
 * 为什么抽到这里：
 *   ① 端帽圆心必须落在环带中线上，若 rings() 与 ringCaps() 各算一遍 band/gap，
 *      以后改一处忘另一处，端帽就会偏离环带——很难查的视觉 bug；
 *   ② 放 utils 才能在 node --test 里覆盖（SFC 里的导出 node 读不到）。
 *
 * 注意：不能写成组件 computed。实测 computed 版本在运行时解析不到
 * （this.ringGeometry is not a function），Vue 会把整棵 .ring-box 丢弃、页面只剩图例。
 */

/** 环带宽度：容器宽度的 6.2%，最小 9px（390px 屏 → 17px，430px → 18px，320px → 14px） */
export function ringBand(size) {
  return Math.max(9, Math.round(size * 0.062))
}

/** 环间距：环带的 0.85 倍 */
export function ringGap(band) {
  return Math.round(band * 0.85)
}

/**
 * @param {number} size 环盒边长（px）
 * @returns {{size:number,band:number,gap:number,rOuter:number,rMid:number,rInner:number,cx:number}|null}
 */
export function ringGeometryOf(size) {
  if (!size) return null
  const band = ringBand(size)
  const gap = ringGap(band)
  const rOuter = size / 2 - 2
  const rMid = rOuter - band - gap
  const rInner = rMid - band - gap
  return { size, band, gap, rOuter, rMid, rInner, cx: size / 2 }
}

/**
 * 端帽几何：每条弧两端各一个圆，圆心落在环带中线上（R = r − band/2）。
 * 三态边界（缺一个都是视觉 bug）：
 *   ratio <= 0     → 不画，否则"今天还没动却有个绿点"
 *   ratio >= 0.999 → 不画，满环时两端重合在 12 点会多出一个疙瘩
 * @param {{r:number,ratio:number,key:string,band:number,cx:number,capD:number}} p
 * @returns {Array<{key:string,x:number,y:number}>}
 */
export function capCenters({ r, ratio, key, band, cx, capD, minStartRatio }) {
  const k = Math.min(1, Math.max(0, Number(ratio) || 0))
  if (k <= 0 || k >= 0.999) return []
  const R = r - band / 2
  const th = ((-90 + k * 360) * Math.PI) / 180
  const end = { key: key + '-end', x: cx + R * Math.cos(th), y: cx + R * Math.sin(th) }
  // 进度很小时起点与终点端帽几乎重合，两个叠起来像个偏大的圆点（真机看着"端点偏大"），
  // 这时只画终点端帽。
  const minStart = Number(minStartRatio) >= 0 ? Number(minStartRatio) : 0
  if (k < minStart) return [end]
  return [{ key: key + '-start', x: cx, y: cx - R }, end]
}

/**
 * 手指落在哪个环上（"拖到哪个环，中间就显示哪一项"）。
 *
 * 判定口径：
 *   - 只认**落在环带上**的点（到圆心距离 r ∈ [r_i − band/2, r_i + band/2]），
 *     落在三环之间的空隙或圆心区域返回 null（不切换，避免手指划过时乱跳）
 *   - 命中时返回该环的 key（'steps' | 'calorie' | 'water'）
 *   - 由外向内检查：外环 rOuter > 中环 rMid > 内环 rInner，先匹配到就返回
 *
 * @param {number} x 相对环盒左上角的 px
 * @param {number} y 同上
 * @param {{rOuter:number,rMid:number,rInner:number,band:number,cx:number}} geo 由 ringGeometryOf 给出
 * @returns {'steps'|'calorie'|'water'|null}
 */
export function pickRingByPoint(x, y, geo, opt = {}) {
  if (!geo) return null
  const { rOuter, rMid, rInner, band, cx } = geo
  const d = Math.hypot(x - cx, y - cx)
  const half = band / 2
  const slack = Number(opt.slack) >= 0 ? Number(opt.slack) : 0
  const rings = [
    ['steps', rOuter],
    ['calorie', rMid],
    ['water', rInner],
  ]
  // 先精确命中
  for (const [key, r] of rings) {
    if (d >= r - half && d <= r + half) return key
  }
  if (!slack) return null
  // 再看"离哪条环带最近"，在容差内就算点中（手指不精确，容差 10px 左右合适）
  let best = null
  for (const [key, r] of rings) {
    const gap = Math.abs(d - r) - half
    if (gap <= slack && (!best || gap < best.gap)) best = { key, gap }
  }
  return best ? best.key : null
}

/**
 * 选中环的"凸起"几何：环带加粗并向外扩，让它明显高过另外两环。
 *
 * 为什么向外扩而不是向内：三条环的间距只有 gap（≈14px），向内加粗会挤到内圈那条，
 * 视觉上变成"糊在一起"；向外扩则有充足空间，且外环本身外面就是卡片留白。
 *
 * @param {{size:number,band:number,gap:number,rOuter:number,rMid:number,rInner:number,cx:number}} geo
 * @param {'steps'|'calorie'|'water'|null} key 选中的环
 * @param {{grow?:number}} opt grow = 环带加粗量（px），默认 5
 * @returns {{steps:{r:number,band:number},calorie:{r:number,band:number},water:{r:number,band:number}}}
 */
export function activeRingGeometry(geo, key, opt = {}) {
  if (!geo) {
    return {
      steps: { r: 0, band: 0 },
      calorie: { r: 0, band: 0 },
      water: { r: 0, band: 0 },
    }
  }
  const grow = Number(opt.grow) >= 0 ? Number(opt.grow) : 5
  const base = {
    steps: { r: geo.rOuter, band: geo.band },
    calorie: { r: geo.rMid, band: geo.band },
    water: { r: geo.rInner, band: geo.band },
  }
  if (!key || !base[key]) return base
  // 半径 +grow/2、环带 +grow ⇒ 环带外沿外扩 grow/2、内沿内扩 grow/2，
  // 内外各占一半，凸起感均匀且不会顶到相邻环
  base[key] = { r: geo[key === 'steps' ? 'rOuter' : key === 'calorie' ? 'rMid' : 'rInner'] + grow / 2, band: geo.band + grow }
  return base
}
