/**
 * 主题运行时：三档（跟随系统 / 白天 / 黑夜）+ 原生导航栏与 tabBar 同步。
 *
 * 页面无需自己判断系统主题：全局 mixin 会把 `themeClass`（t-dark / t-light）注入每个页面，
 * 挂在根节点上即可让整棵子树的 CSS 变量切换。
 */

/** 定时切换的存储键：{ darkStart: 19, lightStart: 7 }（小时，0-23） */
const SCHEDULE_KEY = 'fh_theme_schedule'
const DEFAULT_SCHEDULE = { darkStart: 19, lightStart: 7 }

const KEY = 'fh_theme_mode' // auto | light | dark

let mode = 'auto'
let current = 'dark'
const subs = []

/**
 * 读 Configuration.uiMode（系统深浅的权威值）。
 *
 * 实测：直接写 cfg.uiMode 在真机上拿不到（诊断显示 cfg=n/a）——
 * plus.android 对**实例字段**不直接暴露属性，必须走反射。
 * 依次尝试：直接属性 → plus.android.getAttribute → 反射 getField('uiMode').getInt(cfg)
 */
function readUiMode(cfg) {
  if (!cfg) return null
  try {
    const v = cfg.uiMode
    if (typeof v === 'number') return v
  } catch (e) {
    /* ignore */
  }
  try {
    if (plus.android.getAttribute) {
      const v = plus.android.getAttribute(cfg, 'uiMode')
      if (typeof v === 'number') return v
    }
  } catch (e) {
    /* ignore */
  }
  try {
    const cls = plus.android.invoke(cfg, 'getClass')
    const field = plus.android.invoke(cls, 'getField', 'uiMode')
    const v = plus.android.invoke(field, 'getInt', cfg)
    if (typeof v === 'number') return v
  } catch (e) {
    /* ignore */
  }
  return null
}

function safe(fn, fallback) {
  try {
    return fn()
  } catch (e) {
    return fallback
  }
}

/**
 * 调用 uni API 并吞掉所有失败。
 * 注意：uni 的 API 在没传 success/fail 时会返回 **Promise**，只 try/catch 接不到，
 * 平台不支持时会变成 unhandled rejection（真机上表现为一串 "Object" 报错）。
 */
function callApi(fn) {
  try {
    const r = fn()
    if (r && typeof r.catch === 'function') r.catch(() => {})
    return r
  } catch (e) {
    return null
  }
}

/** 系统当前主题（拿不到就当白天，白底更常见也更安全） */
export function systemTheme() {
  // #ifdef H5
  // 实测：uni.getSystemInfoSync().theme 在 H5 恒为空 → 「跟随系统」永远不生效。
  // 浏览器环境用 prefers-color-scheme 才是准的。
  const mm = safe(() => window.matchMedia('(prefers-color-scheme: dark)'), null)
  if (mm && typeof mm.matches === 'boolean') return mm.matches ? 'dark' : 'light'
  // #endif
  // App 端按可靠度依次尝试（用户三次反馈"跟随系统是坏的"，说明前两路在真机上不可靠）：
  //   ① Android Configuration.uiMode —— 系统权威值，所有 ROM 都准
  //   ② plus.navigator.isDarkMode() —— DCloud 封装，部分 ROM 没有
  //   ③ uni.getSystemInfoSync().theme —— 不少 ROM 直接返回 'light'（不管实际深浅）
  // ⚠️ 拿不到能力时要返回 null（不是 false）：false 会被当成"系统是亮色"，
  // 在没有 plus 的环境（H5 / 单测）里就会把「跟随系统」钉死在白天。
  const cfgDark = safe(() => {
    if (typeof plus === 'undefined' || !plus.android) return null
    const main = plus.android.runtimeMainActivity()
    if (!main) return null
    const res = main.getResources()
    const cfg = res && res.getConfiguration ? res.getConfiguration() : null
    const uiMode = readUiMode(cfg)
    if (uiMode === null) return null
    // UI_MODE_NIGHT_MASK = 0x30，UI_MODE_NIGHT_YES = 0x20
    return (uiMode & 0x30) === 0x20
  }, null)
  if (cfgDark === true) return 'dark'
  if (cfgDark === false) return 'light'

  const darkMode = safe(() => {
    if (typeof plus === 'undefined' || !plus.navigator || !plus.navigator.isDarkMode) return null
    return !!plus.navigator.isDarkMode()
  }, null)
  if (darkMode === true) return 'dark'
  if (darkMode === false) return 'light'
  const t = safe(() => uni.getSystemInfoSync().theme, '')
  if (t === 'dark') return 'dark'
  if (t === 'light') return 'light'
  return 'light'
}

export function getMode() {
  return mode
}

/**
 * 定时切换：auto 模式不再跟随系统（用户已放弃跟随系统），改成按时间表自动切换。
 *   · darkStart 之后到 lightStart 之前是深色，其余是浅色
 *   · 默认 19:00 → 07:00
 */
export function resolveScheduled(now = new Date()) {
  const sc = getSchedule()
  const h = now.getHours() + now.getMinutes() / 60
  const dark = sc.darkStart > sc.lightStart ? h >= sc.darkStart || h < sc.lightStart : h >= sc.darkStart && h < sc.lightStart
  return dark ? 'dark' : 'light'
}

/** 读时间表（没有就用默认 19→7） */
export function getSchedule() {
  try {
    const v = uni.getStorageSync(SCHEDULE_KEY)
    const o = typeof v === 'string' ? JSON.parse(v) : v
    if (o && typeof o === 'object') {
      const d = Number(o.darkStart)
      const l = Number(o.lightStart)
      if (Number.isFinite(d) && Number.isFinite(l)) {
        return { darkStart: Math.min(23, Math.max(0, Math.round(d))), lightStart: Math.min(23, Math.max(0, Math.round(l))) }
      }
    }
  } catch (e) {
    /* ignore */
  }
  return { ...DEFAULT_SCHEDULE }
}

/** 写时间表并立刻重算（只在 auto 模式下生效） */
export function setSchedule(next) {
  const cur = getSchedule()
  const pick = (k) => {
    const v = next && next[k] != null ? Number(next[k]) : cur[k]
    return Math.min(23, Math.max(0, Math.round(Number.isFinite(v) ? v : cur[k])))
  }
  const sc = { darkStart: pick('darkStart'), lightStart: pick('lightStart') }
  try {
    uni.setStorageSync(SCHEDULE_KEY, JSON.stringify(sc))
  } catch (e) {
    /* ignore */
  }
  if (mode === 'auto') applyTheme('auto')
  return sc
}

function resolveMode(m) {
  if (m === 'light' || m === 'dark') return m
  // auto = 定时切换（不再探测系统）
  return resolveScheduled()
}

export function getTheme() {
  return current
}

/** 当前主题下的关键色（canvas 绘图等拿不到 CSS 变量的地方用） */
export function palette() {
  const dark = current === 'dark'
  return {
    dark,
    bg: dark ? '#0b0d10' : '#f4f6f8',
    card: dark ? '#15181d' : '#ffffff',
    line: dark ? '#262c35' : '#e3e9f0',
    text1: dark ? '#f3f5f7' : '#11161c',
    text2: dark ? '#9aa3ae' : '#5b6675',
    text3: dark ? '#68717d' : '#8b96a5',
    accent: dark ? '#2bd45c' : '#12b14a',
    accentText: dark ? '#2bd45c' : '#0b7c33',
    onAccent: dark ? '#04160a' : '#06210f',
    accent2: dark ? '#7cf29d' : '#2bd45c',
    warm: dark ? '#ffb347' : '#ef8a1f',
    cool: dark ? '#4aa3ff' : '#2a7fe0',
    track: dark ? '#252b34' : '#e8eef5',
  }
}

import { PALETTES } from './palette-presets.js'
import { getPalette, onPaletteChange } from './palette-apply.js'

/** 当前配色下某主题的页面底色（原来写死 #0b0d10 / #f4f6f8，是旧配色；与页面实际底色不一致 → 切页闪一下） */
export function pageBgOf(theme) {
  const p = PALETTES[getPalette()] || PALETTES.mint
  const v = p[theme === 'dark' ? 'dark' : 'light'] || {}
  return v['--bg-page'] || (theme === 'dark' ? '#0e161c' : '#eef4f6')
}

/** 同步原生壳（状态栏 / 导航栏 / tabBar / 窗口底色），否则切了主题刘海和底栏还是旧色 */
function applyNative(theme) {
  const dark = theme === 'dark'
  const bg = pageBgOf(theme)
  const front = dark ? '#ffffff' : '#000000'
  callApi(() => uni.setNavigationBarColor({ frontColor: front, backgroundColor: bg }))
  callApi(() =>
    uni.setBackgroundColor({ backgroundColor: bg, backgroundColorTop: bg, backgroundColorBottom: bg })
  )
  callApi(() =>
    uni.setTabBarStyle({
      backgroundColor: bg,
      borderStyle: dark ? 'black' : 'white',
      color: dark ? '#68717d' : '#8b96a5',
      selectedColor: dark ? '#2bd45c' : '#12b14a',
    })
  )
  // App：状态栏文字颜色（去掉导航栏后，状态栏是唯一还在的原生元素）
  safe(() => {
    if (typeof plus !== 'undefined' && plus.navigator) {
      // setStatusBarStyle 的入参是"文字颜色"：dark=黑字（用于亮背景），light=白字（用于暗背景）
      plus.navigator.setStatusBarStyle(dark ? 'light' : 'dark')
      if (plus.navigator.setStatusBarBackground) plus.navigator.setStatusBarBackground(bg)
    }
  }, null)
  // App：page 元素是透明的，WebView 自身底色也要跟着改，
  // 否则深色主题下可能闪白（原生窗口底色 + WebView 底色双保险）
  safe(() => {
    if (typeof plus !== 'undefined' && plus.webview && plus.webview.currentWebview) {
      const wv = plus.webview.currentWebview()
      if (wv && wv.setStyle) wv.setStyle({ background: bg })
    }
  }, null)
  // H5：把页面底色同步给 body，避免切主题后边缘露旧色
  // #ifdef H5
  safe(() => {
    document.body.style.backgroundColor = bg
    document.documentElement.style.backgroundColor = bg
    // H5 的导航栏 / tabBar 由框架渲染，改不了原生 API，用 data-theme 让 CSS 接手
    document.body.setAttribute('data-theme', theme)
  }, null)
  // #endif
}

function notify() {
  const st = { mode: mode, theme: current }
  for (let i = 0; i < subs.length; i++) {
    try {
      subs[i] && subs[i](st)
    } catch (e) {
      /* ignore */
    }
  }
}

/** 应用当前模式（读持久化 → 解析 → 同步原生 → 通知页面） */
export function applyTheme(nextMode) {
  if (nextMode === 'auto' || nextMode === 'light' || nextMode === 'dark') mode = nextMode
  current = resolveMode(mode)
  safe(() => uni.setStorageSync(KEY, mode), null)
  applyNative(current)
  notify()
  return current
}

/** 设置模式并持久化 */
export function setThemeMode(nextMode) {
  return applyTheme(nextMode)
}

/** 订阅主题变化，返回取消函数 */
export function onThemeChange(cb) {
  if (typeof cb !== 'function') return () => {}
  subs.push(cb)
  return () => {
    const i = subs.indexOf(cb)
    if (i >= 0) subs.splice(i, 1)
  }
}

let autoWatchTimer = null

/** 初始化：读持久化 + 监听系统主题变化 */
export function initTheme() {
  const saved = safe(() => uni.getStorageSync(KEY), '')
  mode = saved === 'light' || saved === 'dark' || saved === 'auto' ? saved : 'auto'
  // 系统主题变化（用户在设置里切深色模式）：只有 auto 才跟随
  safe(() => {
    if (uni.onThemeChange) {
      uni.onThemeChange(() => {
        if (mode === 'auto') applyTheme('auto')
      })
    }
  }, null)
  // #ifdef H5
  safe(() => {
    const mm = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (mode === 'auto') applyTheme('auto')
    }
    if (mm && mm.addEventListener) mm.addEventListener('change', onChange)
    else if (mm && mm.addListener) mm.addListener(onChange)
  }, null)
  // #endif
  // 「跟随系统」在 App 端没有可靠的变更事件（uni.onThemeChange 是小程序 API），
  // 原来只在 onShow 重算 —— 用户在 App 前台切系统深色时界面不会变（用户反馈"跟随系统是坏的"）。
  // 这里加一个轻量轮询：只在 mode === 'auto' 时每 2 秒比对一次，变了才重算。
  if (!autoWatchTimer) {
    autoWatchTimer = setInterval(() => {
      if (mode !== 'auto') return
      const next = resolveMode('auto')
      if (next !== current) applyTheme('auto')
    }, 2000)
    // Node（单测）里不能让常驻定时器吊住事件循环；浏览器没有 unref，用可选链
    if (autoWatchTimer && typeof autoWatchTimer.unref === 'function') autoWatchTimer.unref()
  }
  return applyTheme(mode)
}

/** 给所有页面注入的主题 mixin */
export const themeMixin = {
  data() {
    return { themeMode: mode, theme: current, paletteKey: getPalette() }
  },
  computed: {
    themeClass() {
      return 't-' + this.theme
    },
    isDark() {
      return this.theme === 'dark'
    },
    /**
     * 配色变量，绑在页面根元素上。
     * 为什么不能只靠"往 document.head 注入 <style>"：App 端 App.vue 的 onLaunch 跑在逻辑层，
     * 那里没有 document；而且每个页面是独立 webview，注入到 A 页的样式不会带到 B 页
     * ⇒ 换配色后别的页面仍是默认色，切页时先闪一下默认色。绑在根元素上则每页都跟着走。
     */
    paletteStyle() {
      const p = PALETTES[this.paletteKey] || PALETTES.mint
      return p[this.theme === 'dark' ? 'dark' : 'light'] || {}
    },
  },
  created() {
    this.__offPalette = onPaletteChange((k) => {
      this.paletteKey = k
    })
    this.__offTheme = onThemeChange((st) => {
      this.themeMode = st.mode
      this.theme = st.theme
    })
    // 别的页面切过主题后再进本页，直接对齐
    if (this.theme !== current) this.theme = current
    if (this.themeMode !== mode) this.themeMode = mode
  },
  // 每页进页/回前台都把原生窗口底色对齐一次：新页面是新建的 webview，
  // 不对齐就会先露出 pages.json 里那个写死的深色底（#101014）→ 切页闪一下。
  onLoad() {
    applyNative(current)
  },
  onShow() {
    applyNative(current)
  },
  beforeUnmount() {
    if (this.__offTheme) this.__offTheme()
    if (this.__offPalette) this.__offPalette()
  },
  unmounted() {
    if (this.__offTheme) this.__offTheme()
    if (this.__offPalette) this.__offPalette()
  },
}

/** 中文标签，给设置项用 */
export const THEME_OPTIONS = [
  { value: 'auto', label: '定时切换', icon: '🕗' },
  { value: 'light', label: '白天', icon: '☀️' },
  { value: 'dark', label: '黑夜', icon: '🌙' },
]

/**
 * 诊断用：把三路系统深浅取值的**原始值**都返回，方便真机定位「跟随系统」到底卡在哪。
 * 形如：cfg=0x20(dark) nav=n/a uni=light
 */
export function systemThemeProbe() {
  let cfg = 'n/a'
  let nav = 'n/a'
  let uniTheme = 'n/a'
  try {
    if (typeof plus === 'undefined' || !plus.android) {
      cfg = 'no-plus'
    } else {
      const main = plus.android.runtimeMainActivity()
      if (!main) cfg = 'no-activity'
      else {
        const res = main.getResources ? main.getResources() : null
        if (!res) cfg = 'no-resources'
        else {
          const c = res.getConfiguration ? res.getConfiguration() : null
          if (!c) cfg = 'no-config'
          else {
            const uiMode = readUiMode(c)
            if (uiMode === null) cfg = 'no-uiMode'
            else cfg = '0x' + uiMode.toString(16) + ((uiMode & 0x30) === 0x20 ? '(dark)' : '(light)')
          }
        }
      }
    }
  } catch (e) {
    cfg = 'err:' + String((e && e.message) || e).slice(0, 40)
  }
  try {
    if (typeof plus !== 'undefined' && plus.navigator && plus.navigator.isDarkMode) {
      nav = plus.navigator.isDarkMode() ? 'dark' : 'light'
    }
  } catch (e) {
    nav = 'err'
  }
  try {
    const t = uni.getSystemInfoSync().theme
    uniTheme = t || 'empty'
  } catch (e) {
    uniTheme = 'err'
  }
  return `cfg=${cfg} nav=${nav} uni=${uniTheme}`
}
