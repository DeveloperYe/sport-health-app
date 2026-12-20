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

/** 给页面根节点播放退场动画（返回动画时长 ms） */
export function playOut(vm, dir, ms = 160) {
  const el = rootOf(vm)
  if (!el) return Promise.resolve()
  el.classList.add(dir === 'prev' ? 'fh-out-right' : 'fh-out-left')
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 新页面进场：返回动画时长 ms（没记方向就不播） */
export function playIn(vm, ms = 260) {
  const dir = consumeDirection()
  if (!dir) return
  const el = rootOf(vm)
  if (!el) return
  const cls = dir === 'prev' ? 'fh-in-right' : 'fh-in-left'
  el.classList.add(cls)
  setTimeout(() => {
    try {
      el.classList.remove(cls)
    } catch (e) {
      /* 页面可能已经销毁 */
    }
  }, ms)
}

function rootOf(vm) {
  try {
    // 优先取页面根节点：从 tabbar 调用时 vm.$el 是 tabbar 自己，不是页面
    if (typeof document !== 'undefined') {
      const el = document.querySelector('.page')
      if (el) return el
    }
    if (vm && vm.$el) return vm.$el
  } catch (e) {
    /* ignore */
  }
  return null
}
