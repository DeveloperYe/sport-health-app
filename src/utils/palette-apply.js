/**
 * 配色方案的应用层：把 palette-presets 里的某一套**注入到真实页面**。
 *
 * 背景：六套配色原本只在演示页里可切，真实页面（含 APK）仍然写死 theme.scss 的那一套。
 * 这里补上「App 内可切换」：
 *   · 选择持久化在 fh_palette（默认 mint，与 theme.scss 一致，不选也不会变样）
 *   · 应用方式 = 往 <head> 注入一段 CSS 变量覆盖（.t-dark / .t-light / page 三个选择器）
 *     —— 不改 theme.scss，所以任何时候都能切回默认
 *
 * ⚠️ 只覆盖配色令牌，**不动玻璃令牌与圆角**（那些与主题无关，theme.scss 里已统一）。
 */

import { PALETTES } from './palette-presets.js'

const KEY = 'fh_palette'
const subs = []
const STYLE_ID = 'fh-palette-override'

/** 当前选中的配色 key（读不到/不认识时回落到 mint） */
export function getPalette() {
  try {
    const v = uni.getStorageSync(KEY)
    if (typeof v === 'string' && PALETTES[v]) return v
    // 兼容 {type,data} 包装（老数据/导入的数据可能是这种形状）
    if (v && typeof v === 'object' && typeof v.data === 'string' && PALETTES[v.data]) return v.data
  } catch (e) {
    /* ignore */
  }
  return 'mint'
}

export function setPalette(key) {
  if (!PALETTES[key]) return false
  try {
    uni.setStorageSync(KEY, key)
  } catch (e) {
    return false
  }
  applyPalette(key)
  for (const cb of subs) {
    try {
      cb && cb(key)
    } catch (e) {
      /* ignore */
    }
  }
  return true
}

/** 订阅配色变化（页面用它重渲染），返回取消函数 */
export function onPaletteChange(cb) {
  if (typeof cb !== 'function') return () => {}
  subs.push(cb)
  return () => {
    const i = subs.indexOf(cb)
    if (i >= 0) subs.splice(i, 1)
  }
}

/**
 * 生成要注入的 CSS（纯函数，可单测）。
 * @param {string} key 配色 key
 * @returns {string} 空串表示不注入（未知 key）
 */
export function buildPaletteCss(key) {
  const p = PALETTES[key]
  if (!p) return ''
  const block = (sel, vars) => {
    const body = Object.entries(vars || {})
      .map(([k, v]) => `${k}:${v}`)
      .join(';')
    return body ? `${sel}{${body}}` : ''
  }
  return [block('page', p.dark), block('.t-dark', p.dark), block('.t-light', p.light)].filter(Boolean).join('\n')
}

/**
 * 把配色注入当前文档（H5 与 App 的 webview 都有 document）。
 * 重复调用只更新同一个 <style>，不会堆一堆标签。
 */
export function applyPalette(key) {
  const k = key || getPalette()
  const css = buildPaletteCss(k)
  if (typeof document === 'undefined' || !document.head) return false
  let el = document.getElementById(STYLE_ID)
  if (!el) {
    el = document.createElement('style')
    el.id = STYLE_ID
    document.head.appendChild(el)
  }
  el.textContent = css
  return true
}

/** 启动时调用：读出上次选的配色并注入（要在首帧前跑，避免闪一下默认色） */
export function initPalette() {
  return applyPalette(getPalette())
}

/** 可选项（给界面用） */
export function paletteOptions() {
  return Object.entries(PALETTES).map(([key, p]) => ({
    key,
    label: p.label,
    dot: p.light['--accent'],
  }))
}
