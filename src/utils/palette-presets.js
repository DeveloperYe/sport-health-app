/**
 * 配色方案（Palette Presets）—— 双主题各一组，纯数据 + 纯函数。
 *
 * 用途：在演示页里切换「薄荷活力 / 青柠冲刺」两套气质，供用户挑选。
 * 选中哪套，就把它的变量整体替换进 theme.scss（那是**唯一**真正生效的地方）。
 *
 * 设计原则（写死，防止后面"顺手改"破坏）：
 *  1. 只给**有颜色倾向**的值：底色带青/蓝色相，不再是中性灰（现在的 #0b0d10/#f4f6f8 饱和 0，是"闷"的根因）
 *  2. 文字色（--text-1/2/3）与强调文字色（--accent-text）在各自底色上必须 ≥4.5:1（WCAG 正文）
 *  3. 图形色（--accent/--warm/--cool 及 *_graphic）对卡片底必须 ≥3:1（WCAG 1.4.11）
 *  4. 色块上的文字（--on-accent）对 --accent 必须 ≥4.5:1
 *  5. 同一组内 --accent-text 与 --accent 分开：前者用于文字（压深保对比），后者用于色块（保亮度）
 */

/** 计算相对亮度（WCAG 2.x 定义） */
export function relLum(hex) {
  const h = String(hex).replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full, 16)
  const ch = [ (n >> 16) & 255, (n >> 8) & 255, n & 255 ].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}

/** 两个 hex 的对比度（1..21） */
export function contrast(hexA, hexB) {
  const a = relLum(hexA)
  const b = relLum(hexB)
  const hi = Math.max(a, b)
  const lo = Math.min(a, b)
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100
}

/** 判断一个色相是"冷"还是"中性"：饱和度 > 0.02 才算有色相 */
export function saturation(hex) {
  const h = String(hex).replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full, 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  return mx === 0 ? 0 : (mx - mn) / mx
}

/* ================= 进度条三色推导 =================
 * 原来六套配色的 warm-graphic / cool-graphic 几乎是同一组值（#c2410c / #0369a1 反复出现），
 * 换配色时进度条不跟着变、和主题脱节。这里改成**从主色推导**：
 *   步数 = 主色本身；热量 = 主色色相 +45°；饮水 = 主色色相 −45°
 * 三个色同族但色相差 45°/90°，既统一又分得清；再按底色把亮度调到对比度 ≥3.2:1（WCAG 图形 1.4.11）。
 */

export function hexToHsl(hex) {
  const h = String(hex).replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full, 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  let hh = 0
  let ss = 0
  if (mx !== mn) {
    const d = mx - mn
    ss = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
    if (mx === r) hh = (g - b) / d + (g < b ? 6 : 0)
    else if (mx === g) hh = (b - r) / d + 2
    else hh = (r - g) / d + 4
    hh *= 60
  }
  return { h: Math.round(hh), s: Math.round(ss * 100), l: Math.round(l * 100) }
}

export function hslToHex(h, s, l) {
  const hh = ((h % 360) + 360) % 360
  const ss = Math.max(0, Math.min(100, s)) / 100
  const ll = Math.max(0, Math.min(100, l)) / 100
  const c = (1 - Math.abs(2 * ll - 1)) * ss
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1))
  const m = ll - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (hh < 60) [r, g, b] = [c, x, 0]
  else if (hh < 120) [r, g, b] = [x, c, 0]
  else if (hh < 180) [r, g, b] = [0, c, x]
  else if (hh < 240) [r, g, b] = [0, x, c]
  else if (hh < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return '#' + to(r) + to(g) + to(b)
}

/**
 * 调亮度直到对 bg 的对比度 ≥ need。
 * goDark 由底色亮度决定：白底上要压暗，深底上要提亮。
 */
function fitContrast(h, s, l, bg, need) {
  const goDark = relLum(bg) > 0.5
  for (let i = 0; i < 60; i++) {
    const c = hslToHex(h, s, l)
    if (contrast(c, bg) >= need) return c
    l = goDark ? Math.max(0, l - 1) : Math.min(100, l + 1)
  }
  return hslToHex(h, s, l)
}

/**
 * 尽量鲜亮：饱和度先拉满，再把亮度往"更亮"方向推，直到对比度刚好 ≥ need。
 * 与 fitContrast 的区别：fitContrast 从原亮度往下压（会压成棕/土黄，死气沉沉），
 * 这个从最亮处往下找**刚好达标**的那一档，保住鲜度。
 */
function vividFit(h, s, l, bg, need) {
  const goDark = relLum(bg) > 0.5
  // 饱和度拉高（上限 92，避免荧光）
  const sat = Math.min(92, Math.max(s, 70))
  let best = null
  if (goDark) {
    for (let ll = 62; ll >= 20; ll -= 1) {
      const c = hslToHex(h, sat, ll)
      if (contrast(c, bg) >= need) { best = c; break }
    }
  } else {
    for (let ll = 45; ll <= 80; ll += 1) {
      const c = hslToHex(h, sat, ll)
      if (contrast(c, bg) >= need) { best = c; break }
    }
  }
  return best || fitContrast(h, sat, l, bg, need)
}

/** 色相环上两个角度的最短距离（0..180） */
function hueDist(a, b) {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180)
}

/** "危险红"区间：数据条用它会被误读成报错/超标，必须避开（主色本身除外——那是品牌色） */
function inDanger(h) {
  const x = ((h % 360) + 360) % 360
  return x >= 340 || x <= 18
}

const WARM_ANCHOR = 30 // 热量偏暖
const COOL_ANCHOR = 200 // 饮水偏冷
const MIN_SEP = 38 // 三个指标之间的最小色相差，太近就分不清

/**
 * 在色相环上挑一个"离 target 最近"的色相，同时满足硬约束：
 *   不在危险红区间、且与 avoid 里的每个色相都至少差 MIN_SEP。
 * 网格步长 5°，确定性、无随机。
 */
function pickHue(target, avoid) {
  let best = null
  for (let h = 0; h < 360; h += 5) {
    if (inDanger(h)) continue
    if (avoid.some((a) => hueDist(h, a) < MIN_SEP)) continue
    const d = hueDist(h, target)
    if (!best || d < best.d) best = { h, d }
  }
  return best ? best.h : target
}

/**
 * 由主色推导"步数 / 热量 / 饮水"三色。
 *
 * 规则（"色调统一"和"读得懂"要同时成立）：
 *  1. 步数 = 主色本身（品牌色，即使它偏红也不改 —— 那是用户选的配色身份）
 *  2. 热量 = 离暖锚点(30°)最近的合法色相；饮水 = 离冷锚点(200°)最近的合法色相
 *  3. 硬约束：三者两两色相差 ≥38°（分得清）、且都不落在危险红区间（数据条不能像报错）
 *  4. 饱和度封顶 88，避免荧光色
 *  5. 最后按底色调亮度，保证对比度 ≥ need（WCAG 图形 1.4.11 要求 3:1）
 *
 * @param {string} accent 主色
 * @param {string} bg 所在卡片底色
 * @param {{need?:number}} opt
 */
export function deriveDataColors(accent, bg, opt = {}) {
  const need = Number(opt.need) > 0 ? Number(opt.need) : 3.2
  const fillNeed = Number(opt.fillNeed) > 0 ? Number(opt.fillNeed) : 2.0
  const base = hexToHsl(accent)
  const sat = Math.min(88, base.s)
  const warmH = pickHue(WARM_ANCHOR, [base.h])
  const coolH = pickHue(COOL_ANCHOR, [base.h, warmH])
  // 填充色：尽量鲜亮（对比度 ≥2.0 即可，边界由 edge 承担 3:1）
  const steps = vividFit(base.h, sat, base.l, bg, fillNeed)
  const calorie = vividFit(warmH, sat, base.l, bg, fillNeed)
  const water = vividFit(coolH, sat, base.l, bg, fillNeed)
  // 边界色：从填充色出发往"更深/更亮"推至少 6 个亮度点，且对底色 ≥3.2:1（WCAG 1.4.11）。
  // 显式要求"比填充深一档"，否则主色本身就达标时会返回同一个值（珊瑚实测踩到）。
  const goDark = relLum(bg) > 0.5
  const edgeOf = (fillHex) => {
    const c = hexToHsl(fillHex)
    let l = goDark ? Math.max(0, c.l - 6) : Math.min(100, c.l + 6)
    for (let i = 0; i < 60; i++) {
      const hex = hslToHex(c.h, c.s, l)
      if (contrast(hex, bg) >= need) return hex
      l = goDark ? Math.max(0, l - 1) : Math.min(100, l + 1)
    }
    return hslToHex(c.h, c.s, l)
  }
  const edges = { steps: edgeOf(steps), calorie: edgeOf(calorie), water: edgeOf(water) }
  return { steps, calorie, water, edges, hues: { steps: base.h, calorie: warmH, water: coolH } }
}

/** 给一套配色补齐"进度条/三环"相关的全部令牌（由主色推导，不手写） */
export function withDataColors(p) {
  const out = { ...p }
  for (const mode of ['light', 'dark']) {
    const v = { ...p[mode] }
    const bg = v['--bg-card']
    const accent = v['--accent']
    const { steps, calorie, water, edges } = deriveDataColors(accent, bg)
    const dark = mode === 'dark'
    const trackA = dark ? 0.12 : 0.1
    const rgb = (hex) => {
      const h = String(hex).replace('#', '')
      const n = parseInt(h, 16)
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    }
    const rgba = (hex, a) => {
      const [r, g, b] = rgb(hex)
      return `rgba(${r}, ${g}, ${b}, ${a})`
    }
    // 文字版再压一档，保证 4.5:1
    const textOf = (hex) => fitContrast(hexToHsl(hex).h, hexToHsl(hex).s, hexToHsl(hex).l, bg, 4.6)
    // 柔和底色（选中光斑 / 选中胶囊底）：必须从主色派生，
    // 否则换配色后会出现"蓝图标 + 绿光斑"这种错色（实测踩到）。
    v['--accent-soft'] = rgba(v['--accent'], dark ? 0.12 : 0.1)
    v['--accent-soft-2'] = rgba(v['--accent'], dark ? 0.24 : 0.2)
    v['--accent-graphic'] = steps
    v['--warm-graphic'] = calorie
    v['--cool-graphic'] = water
    // 边界色：进度条用鲜亮填充 + 同色深描边，既清新又满足图形对比度
    v['--accent-graphic-edge'] = edges.steps
    v['--warm-graphic-edge'] = edges.calorie
    v['--cool-graphic-edge'] = edges.water
    v['--warm'] = calorie
    v['--cool'] = water
    v['--warm-text'] = textOf(calorie)
    v['--cool-text'] = textOf(water)
    // 三环渐变终点：暗色给略亮的版本（渐变可见），亮色与起点相同（退化为单色）
    const endOf = (hex) => {
      if (!dark) return hex
      const c = hexToHsl(hex)
      return hslToHex(c.h, c.s, Math.min(92, c.l + 14))
    }
    v['--accent-ring-2'] = endOf(steps)
    v['--warm-ring-2'] = endOf(calorie)
    v['--cool-ring-2'] = endOf(water)
    // 轨道：各自主色的极淡版（让"没走完的部分"也有颜色倾向）
    v['--accent-track'] = rgba(steps, trackA)
    v['--warm-track'] = rgba(calorie, trackA)
    v['--cool-track'] = rgba(water, trackA)
    // 0% 专用的深轨道：这时**没有弧**，不存在"弧 vs 轨道"的对比度问题，
    // 所以可以放心加深到 30%，让空环也一眼看得出是哪一项。
    // （之前用"彩色描边 rim"解决同一问题，但它就是用户看到的"细线"，已撤掉。）
    v['--accent-track-empty'] = rgba(edges.steps, 0.3)
    v['--warm-track-empty'] = rgba(edges.calorie, 0.3)
    v['--cool-track-empty'] = rgba(edges.water, 0.3)
    out[mode] = v
  }
  return out
}

/**
 * 方案 A：薄荷活力（Mint）—— 最"清新"
 *  主色青绿偏薄荷，底色带青蓝；暗色是"墨蓝"而不是黑。
 */
export const MINT = {
  key: 'mint',
  label: '薄荷活力',
  light: {
    '--bg-page': '#eef4f6',
    '--bg-page-2': '#e3edf0',
    '--bg-card': '#ffffff',
    '--bg-card-2': '#f2f7f9',
    '--bg-card-3': '#e6eef2',
    '--line': '#dde7ec',
    '--line-strong': '#c6d6dd',
    '--text-1': '#0f1b21',
    '--text-2': '#4a5f6b',
    '--text-3': '#5b7280',
    '--accent': '#0bbf9a',
    '--accent-2': '#4fe0c0',
    '--accent-deep': '#0a9c80',
    '--accent-text': '#0a7f68',
    '--on-accent': '#05231d',
    '--warm': '#ff9f4a',
    '--cool': '#38bdf8',
    '--warm-text': '#b45f12',
    '--cool-text': '#0e7490',
    '--warm-graphic': '#c2720f',
    '--cool-graphic': '#0e7490',
    '--danger': '#e05656',
    '--danger-text': '#c62828',
  },
  dark: {
    '--bg-page': '#0e161c',
    '--bg-page-2': '#121e26',
    '--bg-card': '#16222b',
    '--bg-card-2': '#1c2c37',
    '--bg-card-3': '#243846',
    '--line': '#22323e',
    '--line-strong': '#2f4553',
    '--text-1': '#eef5f8',
    '--text-2': '#9db3bf',
    '--text-3': '#8ba2b0',
    '--accent': '#22d3ab',
    '--accent-2': '#5ee6c6',
    '--accent-deep': '#12b391',
    '--accent-text': '#22d3ab',
    '--on-accent': '#05231d',
    '--warm': '#ffb86b',
    '--cool': '#5cd0f7',
    '--warm-text': '#ffb86b',
    '--cool-text': '#5cd0f7',
    '--warm-graphic': '#ffb86b',
    '--cool-graphic': '#5cd0f7',
    '--danger': '#ff8080',
    '--danger-text': '#ff8080',
  },
}

/**
 * 方案 B：青柠冲刺（Lime）—— 最"运动感"
 *  主色青柠偏荧光，辅色珊瑚橙 + 电光蓝；深色底带橄榄绿相。
 */
export const LIME = {
  key: 'lime',
  label: '青柠冲刺',
  light: {
    '--bg-page': '#f2f5ee',
    '--bg-page-2': '#e8eddf',
    '--bg-card': '#ffffff',
    '--bg-card-2': '#f5f8f0',
    '--bg-card-3': '#eaf0e2',
    '--line': '#e0e7d6',
    '--line-strong': '#ccd7bd',
    '--text-1': '#161c12',
    '--text-2': '#4c5a44',
    '--text-3': '#5e6d55',
    '--accent': '#7cc51f',
    '--accent-2': '#a3e635',
    '--accent-deep': '#5a9411',
    '--accent-text': '#4d7c0f',
    '--on-accent': '#1a2605',
    '--warm': '#fb8c6b',
    '--cool': '#38bdf8',
    '--warm-text': '#b4491f',
    '--cool-text': '#0e7490',
    '--warm-graphic': '#c2551f',
    '--cool-graphic': '#0e7490',
    '--danger': '#e05656',
    '--danger-text': '#c62828',
  },
  dark: {
    '--bg-page': '#14180f',
    '--bg-page-2': '#1a2014',
    '--bg-card': '#1d2416',
    '--bg-card-2': '#252e1c',
    '--bg-card-3': '#2f3b24',
    '--line': '#2b3520',
    '--line-strong': '#3b4a2c',
    '--text-1': '#f0f5e8',
    '--text-2': '#b0bd9e',
    '--text-3': '#9cab89',
    '--accent': '#a3e635',
    '--accent-2': '#bef264',
    '--accent-deep': '#84cc16',
    '--accent-text': '#a3e635',
    '--on-accent': '#1a2605',
    '--warm': '#ffa888',
    '--cool': '#5cd0f7',
    '--warm-text': '#ffa888',
    '--cool-text': '#5cd0f7',
    '--warm-graphic': '#ffa888',
    '--cool-graphic': '#5cd0f7',
    '--danger': '#ff8080',
    '--danger-text': '#ff8080',
  },
}


/** 冰川蓝：冷、干净、科技感（Nike Run Club 方向） */
export const GLACIER = {
  key: 'glacier',
  label: '冰川蓝',
  light: {
    '--bg-page': '#f0f7ff', '--bg-page-2': '#e3efff', '--bg-card': '#ffffff', '--bg-card-2': '#f2f7ff', '--bg-card-3': '#e6efff',
    '--line': '#d5e4f5', '--line-strong': '#bcd3ec',
    '--text-1': '#0c1a2a', '--text-2': '#3d5268', '--text-3': '#5b7186',
    '--accent': '#0ea5e9', '--accent-2': '#38bdf8', '--accent-deep': '#0284c7', '--accent-text': '#0369a1',
    '--on-accent': '#06202e',
    '--warm': '#fb923c', '--cool': '#38bdf8',
    '--warm-text': '#b45309', '--cool-text': '#0369a1',
    '--warm-graphic': '#c2410c', '--cool-graphic': '#0369a1',
    '--danger': '#ef4444', '--danger-text': '#b91c1c',
  },
  dark: {
    '--bg-page': '#0c1520', '--bg-page-2': '#12202e', '--bg-card': '#14202e', '--bg-card-2': '#1c2c3e', '--bg-card-3': '#263a4e',
    '--line': '#1e2e40', '--line-strong': '#2e4258',
    '--text-1': '#e8f2ff', '--text-2': '#9db8d0', '--text-3': '#8ba4bc',
    '--accent': '#38bdf8', '--accent-2': '#7dd3fc', '--accent-deep': '#0ea5e9', '--accent-text': '#38bdf8',
    '--on-accent': '#06202e',
    '--warm': '#fdba74', '--cool': '#7dd3fc',
    '--warm-text': '#fdba74', '--cool-text': '#7dd3fc',
    '--warm-graphic': '#fdba74', '--cool-graphic': '#7dd3fc',
    '--danger': '#f87171', '--danger-text': '#f87171',
  },
}

/** 曜岩黑金：高级、健身房、力量感 */
export const ONYX = {
  key: 'onyx',
  label: '曜岩黑金',
  light: {
    '--bg-page': '#f5f3ee', '--bg-page-2': '#ebe6da', '--bg-card': '#ffffff', '--bg-card-2': '#f5f1e8', '--bg-card-3': '#ece5d5',
    '--line': '#e0d9c8', '--line-strong': '#cfc4a8',
    '--text-1': '#1a150a', '--text-2': '#4a3f28', '--text-3': '#6b5d42',
    '--accent': '#d4af37', '--accent-2': '#facc15', '--accent-deep': '#a16207', '--accent-text': '#a16207',
    '--on-accent': '#1a150a',
    '--warm': '#fb923c', '--cool': '#60a5fa',
    '--warm-text': '#b45309', '--cool-text': '#1d4ed8',
    '--warm-graphic': '#c2410c', '--cool-graphic': '#1d4ed8',
    '--danger': '#ef4444', '--danger-text': '#b91c1c',
  },
  dark: {
    '--bg-page': '#12100c', '--bg-page-2': '#1a1610', '--bg-card': '#1e1a12', '--bg-card-2': '#2a2418', '--bg-card-3': '#3a3222',
    '--line': '#2e2618', '--line-strong': '#423624',
    '--text-1': '#f5f0e0', '--text-2': '#c4b898', '--text-3': '#a89a7a',
    '--accent': '#facc15', '--accent-2': '#fde047', '--accent-deep': '#d4af37', '--accent-text': '#facc15',
    '--on-accent': '#1a150a',
    '--warm': '#fdba74', '--cool': '#93c5fd',
    '--warm-text': '#fdba74', '--cool-text': '#93c5fd',
    '--warm-graphic': '#fdba74', '--cool-graphic': '#93c5fd',
    '--danger': '#f87171', '--danger-text': '#f87171',
  },
}

/** 活力珊瑚：暖、能量、年轻 */
export const CORAL = {
  key: 'coral',
  label: '活力珊瑚',
  light: {
    '--bg-page': '#fff5f2', '--bg-page-2': '#ffe8e0', '--bg-card': '#ffffff', '--bg-card-2': '#fff0eb', '--bg-card-3': '#ffe4dc',
    '--line': '#f5d8cf', '--line-strong': '#ecc0b0',
    '--text-1': '#1f0f0a', '--text-2': '#5a3a30', '--text-3': '#7a5246',
    '--accent': '#f97066', '--accent-2': '#ff9a8a', '--accent-deep': '#d92d20', '--accent-text': '#d92d20',
    '--on-accent': '#2a0a06',
    '--warm': '#fb923c', '--cool': '#38bdf8',
    '--warm-text': '#b45309', '--cool-text': '#0369a1',
    '--warm-graphic': '#c2410c', '--cool-graphic': '#0369a1',
    '--danger': '#ef4444', '--danger-text': '#b91c1c',
  },
  dark: {
    '--bg-page': '#1c1210', '--bg-page-2': '#261a16', '--bg-card': '#2a1c18', '--bg-card-2': '#3a2620', '--bg-card-3': '#4a322a',
    '--line': '#3a2620', '--line-strong': '#4e342a',
    '--text-1': '#ffe8e0', '--text-2': '#d4a898', '--text-3': '#b88a7a',
    '--accent': '#ff8a80', '--accent-2': '#ffb3a8', '--accent-deep': '#f97066', '--accent-text': '#ff8a80',
    '--on-accent': '#2a0a06',
    '--warm': '#fdba74', '--cool': '#7dd3fc',
    '--warm-text': '#fdba74', '--cool-text': '#7dd3fc',
    '--warm-graphic': '#fdba74', '--cool-graphic': '#7dd3fc',
    '--danger': '#f87171', '--danger-text': '#f87171',
  },
}

/** 极光紫：未来、科技、独特 */
export const AURORA = {
  key: 'aurora',
  label: '极光紫',
  light: {
    '--bg-page': '#f5f3ff', '--bg-page-2': '#ece6ff', '--bg-card': '#ffffff', '--bg-card-2': '#f2edff', '--bg-card-3': '#e8dfff',
    '--line': '#ddd2f5', '--line-strong': '#c8b6ec',
    '--text-1': '#1a0f2a', '--text-2': '#4a3a68', '--text-3': '#6a5286',
    '--accent': '#8b5cf6', '--accent-2': '#a78bfa', '--accent-deep': '#6d28d9', '--accent-text': '#6d28d9',
    '--on-accent': '#1a0f2a',
    '--warm': '#fb923c', '--cool': '#38bdf8',
    '--warm-text': '#b45309', '--cool-text': '#0369a1',
    '--warm-graphic': '#c2410c', '--cool-graphic': '#0369a1',
    '--danger': '#ef4444', '--danger-text': '#b91c1c',
  },
  dark: {
    '--bg-page': '#150f1e', '--bg-page-2': '#1e162a', '--bg-card': '#1e1830', '--bg-card-2': '#2a2240', '--bg-card-3': '#3a3050',
    '--line': '#2e2442', '--line-strong': '#423258',
    '--text-1': '#ece6ff', '--text-2': '#b0a0d0', '--text-3': '#9a86bc',
    '--accent': '#a78bfa', '--accent-2': '#c4b5fd', '--accent-deep': '#8b5cf6', '--accent-text': '#a78bfa',
    '--on-accent': '#1a0f2a',
    '--warm': '#fdba74', '--cool': '#7dd3fc',
    '--warm-text': '#fdba74', '--cool-text': '#7dd3fc',
    '--warm-graphic': '#fdba74', '--cool-graphic': '#7dd3fc',
    '--danger': '#f87171', '--danger-text': '#f87171',
  },
}

const RAW = { mint: MINT, lime: LIME, glacier: GLACIER, onyx: ONYX, coral: CORAL, aurora: AURORA }
/** 全部方案都过一遍"进度条三色推导" —— 换配色时进度条自动跟着变同族色 */
export const PALETTES = Object.fromEntries(Object.entries(RAW).map(([k, p]) => [k, withDataColors(p)]))

/** 取一套的扁平变量（light|dark），供演示页直接铺到根节点 */
export function paletteVars(key, mode) {
  const p = PALETTES[key]
  if (!p) return {}
  return { ...(p[mode === 'dark' ? 'dark' : 'light'] || {}) }
}

/**
 * 自检一套配色是否达标（返回问题列表；空数组 = 通过）。
 * 演示页切换时会调用，若有不合格项直接在界面上提示 —— 防止"看着好看但读不清"。
 */
export function auditPalette(key) {
  const p = PALETTES[key]
  if (!p) return ['未知方案']
  const problems = []
  for (const mode of ['light', 'dark']) {
    const v = p[mode]
    const page = v['--bg-page']
    const card = v['--bg-card']
    const text1 = contrast(v['--text-1'], card)
    const text2 = contrast(v['--text-2'], card)
    const text3 = contrast(v['--text-3'], card)
    const accentText = contrast(v['--accent-text'], card)
    const onAccent = contrast(v['--on-accent'], v['--accent'])
    const warmG = contrast(v['--warm-graphic-edge'], card)
    const coolG = contrast(v['--cool-graphic-edge'], card)
    if (text1 < 4.5) problems.push(`${mode} --text-1 对卡片仅 ${text1}:1`)
    if (text2 < 4.5) problems.push(`${mode} --text-2 对卡片仅 ${text2}:1`)
    if (text3 < 4.5) problems.push(`${mode} --text-3 对卡片仅 ${text3}:1`)
    if (accentText < 4.5) problems.push(`${mode} --accent-text 对卡片仅 ${accentText}:1`)
    if (onAccent < 4.5) problems.push(`${mode} --on-accent 对 --accent 仅 ${onAccent}:1`)
    if (warmG < 3.2) problems.push(`${mode} --warm-graphic-edge 对卡片仅 ${warmG}:1（图形边界需 ≥3）`)
    if (coolG < 3.2) problems.push(`${mode} --cool-graphic-edge 对卡片仅 ${coolG}:1（图形边界需 ≥3）`)
    // 底色必须有色相（这是"清新/不闷"的关键）
    if (saturation(page) < 0.02) problems.push(`${mode} 页面底色饱和度 ${Math.round(saturation(page) * 100)}%，仍是中性灰（不清新）`)
  }
  return problems
}
