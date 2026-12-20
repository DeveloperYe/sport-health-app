/**
 * 主页面切换：页面常驻（页面栈），不再 reLaunch 销毁重建。
 *
 * 为什么必须常驻：App 端每个页面是**独立 webview**，reLaunch 会把旧 webview 销毁、
 * 新建一个 —— 新页要重新解析/执行整页脚本，中间是白屏；而且我们在旧 webview 里
 * 盖的"旧页快照"会随旧 webview 一起销毁，等于没盖（用户实测"还是会闪"）。
 * 页面常驻后切换是瞬时的，运动页也能在后台继续渲染与采集（用户要求轨迹连续）。
 *
 * 栈由**我们自己维护**（不用 getCurrentPages()：H5 上它返回空数组，
 * App 上才可靠，自己维护两边行为一致）。
 *
 *   · 目标页已在栈里且不是栈顶 → navigateBack 退回去
 *   · 目标页是栈顶 → 什么都不做
 *   · 不在栈里 → navigateTo 压栈（第一次进某页才创建，之后常驻）
 *   · 栈最多 3 页（健康 / 运动 / 我的）
 *
 * 兜底：任何异常退回 reLaunch（并把栈重置成目标页），保证可用性。
 */
import { snapshot, clearSnapshot } from './page-transition.js'

/** 我们的页面栈（route 列表，栈顶在最后） */
let stack = []

function norm(u) {
  return String(u || '').replace(/^\//, '').split('?')[0]
}

/** 页面 onShow 时同步一次：把栈修正成"当前页在栈顶"（用户按了系统返回键等情况） */
export function syncStack(currentUrl) {
  const cur = norm(currentUrl)
  if (!cur) return
  const i = stack.indexOf(cur)
  if (i >= 0) stack = stack.slice(0, i + 1)
  else stack = [cur]
}

/** 切换后自检：800ms 后当前页不是目标页，就用 reLaunch 兜底（页面栈方案在某些端不稳时自愈） */
function selfHeal(url, target) {
  setTimeout(() => {
    try {
      let cur = ''
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
      if (pages && pages.length) cur = norm(pages[pages.length - 1].route || '')
      if (!cur && typeof location !== 'undefined' && location.hash) cur = norm(location.hash.replace('#', ''))
      if (cur && cur !== target) {
        stack = [target]
        uni.reLaunch({ url })
      }
    } catch (e) {
      /* ignore */
    }
  }, 800)
}

/** 实验开关：默认关。打开后三个主页面常驻（页面栈），关掉就是原来的 reLaunch */
export function isStackEnabled() {
  try {
    return uni.getStorageSync('fh_nav_stack_enabled') === 1 || uni.getStorageSync('fh_nav_stack_enabled') === '1'
  } catch (e) {
    return false
  }
}

export function setStackEnabled(on) {
  try {
    uni.setStorageSync('fh_nav_stack_enabled', on ? 1 : 0)
  } catch (e) {
    /* ignore */
  }
  stack = []
}

export function switchPage(url) {
  const target = norm(url)
  if (!target) return 'error'
  if (!isStackEnabled()) {
    // 默认路径：reLaunch（销毁重建）+ 旧页快照挡白屏
    stack = [target]
    snapshot()
    uni.reLaunch({
      url,
      complete: () => {
        setTimeout(clearSnapshot, 1500)
      },
    })
    return 'relaunch'
  }
  try {
    const top = stack[stack.length - 1]
    if (top === target) return 'same'
    const idx = stack.indexOf(target)
    if (idx >= 0) {
      // 退栈：delta 不能超过"栈里还有几页可退"，否则会退出 App
      const delta = stack.length - 1 - idx
      if (delta > 0) {
        stack = stack.slice(0, idx + 1)
        uni.navigateBack({ delta })
        selfHeal(url, target)
        return 'back'
      }
      return 'same'
    }
    // 第一次进这个页面：先盖一层旧页快照挡住它挂载期间的白屏
    snapshot()
    stack = [...stack, target]
    uni.navigateTo({
      url,
      fail: () => {
        // 压栈失败就退回 reLaunch，并把栈重置成目标页
        stack = [target]
        try {
          uni.reLaunch({ url })
        } catch (e) {
          /* ignore */
        }
      },
      complete: () => {
        setTimeout(clearSnapshot, 1500)
        selfHeal(url, target)
      },
    })
    return 'push'
  } catch (e) {
    stack = [target]
    try {
      uni.reLaunch({ url })
      return 'relaunch'
    } catch (e2) {
      return 'error'
    }
  }
}
