/**
 * 三个主页面切换时的过渡动画（左右滑动 / 点 tab 共用）。
 *
 * 背景：tab 之间用 uni.reLaunch，页面是「销毁 → 新建」，切换没有动画衔接，
 * 用户反馈"切换不够平滑、没有动画衔接"。
 *
 * 做法（不改成 navigateTo，避免页面栈与返回键语义变化）：
 *   1. 离开前：给当前页根节点加 .fh-out-left / .fh-out-right 播 160ms 退场动画
 *   2. 记下方向（模块级），reLaunch 之后
 *   3. 新页 onShow：读回方向，给根节点加 .fh-in-left / .fh-in-right 播 240ms 进场动画
 *
 * 动画类与关键帧定义在 theme.scss（全局，scoped 里写会被 [data-v] 特异性压住）。
 */

let pending = ''

/** 记下"下一个页面该从哪边进来"：'next' = 从右边进（当前页往左退） */
export function markDirection(dir) {
  pending = dir === 'prev' ? 'prev' : 'next'
}

/** 取走方向（只取一次） */
export function consumeDirection() {
  const d = pending
  pending = ''
  return d
}

/** 给页面根节点播放退场动画（返回动画时长 ms）；退场后盖一层旧页快照挡住白屏 */
export function playOut(vm, dir, ms = 200) {
  const el = rootOf(vm)
  if (!el) return Promise.resolve()
  el.classList.add(dir === 'prev' ? 'fh-out-right' : 'fh-out-left')
  return new Promise((resolve) =>
    setTimeout(() => {
      snapshot(el)
      resolve()
    }, ms)
  )
}

/**
 * 旧页快照：新页面挂载要重新解析/执行整页脚本（运动页最大），实测这段时间 DOM 里
 * 一个 .page 都没有 —— 屏幕是白的，任何进出场动画都盖不住（用户两次反馈切换不平滑）。
 * 这里把旧页克隆成一层全屏遮罩，等新页根节点出现后淡出移除。
 * 兜底：1.2 秒后无条件移除，绝不留死遮罩。
 */
let overlay = null

export function snapshot(el) {
  try {
    if (typeof document === 'undefined') return
    if (overlay && overlay.isConnected) overlay.remove()
    const src = el || realPages()[realPages().length - 1]
    if (!src) return
    const clone = src.cloneNode(true)
    clone.setAttribute('data-fh-snap', '1')
    const ov = document.createElement('div')
    ov.setAttribute('data-fh-snap', '1')
    ov.style.cssText =
      'position:fixed;left:0;top:0;right:0;bottom:0;z-index:99999;overflow:hidden;pointer-events:none;background:var(--bg-page,#fff)'
    ov.appendChild(clone)
    document.body.appendChild(ov)
    overlay = ov
    const t0 = Date.now()
    const tick = () => {
      if (!ov.isConnected) return
      const ready = realPages().length > 0
      if (ready || Date.now() - t0 > 1200) {
        ov.style.transition = 'opacity 0.18s ease'
        ov.style.opacity = '0'
        setTimeout(() => {
          try {
            ov.remove()
          } catch (e) {
            /* ignore */
          }
          if (overlay === ov) overlay = null
        }, 200)
        return
      }
      setTimeout(tick, 30)
    }
    setTimeout(tick, 30)
  } catch (e) {
    /* 快照失败不影响切页 */
  }
}

/** 真正的页面根节点（排除快照层里的克隆） */
function realPages() {
  try {
    return [...document.querySelectorAll('.page')].filter((e) => !e.closest('[data-fh-snap]'))
  } catch (e) {
    return []
  }
}

/**
 * 新页面进场。
 * 找不到根节点时不消费方向（留给 onReady 再试一次）：
 * onShow 触发时新页面的 DOM 可能还没挂上，方向被吃掉就彻底没动画了。
 * @returns {boolean} 是否真的播了
 */
export function playIn(vm, ms = 280) {
  const el = rootOf(vm)
  if (!el) return false
  const dir = consumeDirection()
  if (!dir) return false
  const cls = dir === 'prev' ? 'fh-in-right' : 'fh-in-left'
  el.classList.add(cls)
  setTimeout(() => {
    try {
      el.classList.remove(cls)
    } catch (e) {
      /* 页面可能已经销毁 */
    }
  }, ms)
  return true
}

function rootOf(vm) {
  try {
    // 页面实例：直接用它的根节点。切换过程中 DOM 里同时有旧页和新页，
    // document.querySelector('.page') 拿到的是旧页 —— 进场动画就播在了正在销毁的页面上。
    const el = vm && vm.$el
    if (el && el.classList && el.classList.contains('page')) return el
    // 组件（如 tabbar）调用：退回文档里最后一个 .page（切换时最新的那个）
    if (typeof document !== 'undefined') {
      const all = realPages()
      if (all.length) return all[all.length - 1]
    }
  } catch (e) {
    /* ignore */
  }
  return null
}

/** 兜底：立刻移除快照遮罩（正常情况下它会在新页根节点出现后自动淡出） */
export function clearSnapshot() {
  try {
    if (overlay && overlay.isConnected) overlay.remove()
  } catch (e) {
    /* ignore */
  }
  overlay = null
}
