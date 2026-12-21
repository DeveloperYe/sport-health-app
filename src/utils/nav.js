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

/**
 * 切换后自检：1.2 秒后当前页不是目标页，就用 reLaunch 兜底。
 * ⚠️ 只在能**确定**当前页时才动作（getCurrentPages 有值）。H5 上它返回空数组，
 * 这时绝不兜底 —— 误判会把已经切好的页面 reLaunch 掉，比不兜底更糟。
 */
function selfHeal(url, target) {
  setTimeout(() => {
    try {
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
      if (!pages || !pages.length) return
      const cur = norm(pages[pages.length - 1].route || '')
      if (cur && cur !== target) {
        stack = [target]
        uni.reLaunch({ url })
      }
    } catch (e) {
      /* ignore */
    }
  }, 1200)
}

/**
 * 页面常驻开关：**默认开**（用户已决定走页面常驻）。
 * 只有显式存过 0 才退回 reLaunch（出问题时的逃生门：「我的 → 实验功能 → 页面常驻」关掉）。
 */
export function isStackEnabled() {
  try {
    const v = uni.getStorageSync('fh_nav_stack_enabled')
    return v === 0 || v === '0' ? false : true
  } catch (e) {
    return true
  }
}

/** 当前页 route（App 用 getCurrentPages，H5 用 location.hash；都拿不到返回空串） */
function currentRoute() {
  try {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
    if (pages && pages.length) return norm(pages[pages.length - 1].route || '')
  } catch (e) {
    /* ignore */
  }
  try {
    if (typeof location !== 'undefined' && location.hash) return norm(location.hash.replace('#', ''))
  } catch (e) {
    /* ignore */
  }
  return ''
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
    // 栈是空的（刚启动 / 刚被重置）：先把当前页补进栈底，
    // 否则第一次压栈后栈里只有目标页，之后"退回上一页"会当成新页面再压一次。
    if (!stack.length) {
      const cur = currentRoute()
      if (cur && cur !== target) stack = [cur]
    }
    const top = stack[stack.length - 1]
    if (top === target) return 'same'
    const idx = stack.indexOf(target)
    if (idx >= 0) {
      // 退栈：delta 不能超过"栈里还有几页可退"，否则会退出 App
      const delta = stack.length - 1 - idx
      if (delta > 0) {
        stack = stack.slice(0, idx + 1)
        // ⚠️ 明确关掉转场：页面栈自带的原生滑入滑出在真机上把切页动画搞坏了
        // （用户反馈），这里要的是**瞬时切换、不要动画**。
        // navigateBack / navigateTo 支持 animationType（reLaunch 不支持，别给它传）。
        uni.navigateBack({ delta, animationType: 'none', animationDuration: 0 })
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
      // 同上：不要转场
      animationType: 'none',
      animationDuration: 0,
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
