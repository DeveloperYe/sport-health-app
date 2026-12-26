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
 * 页面常驻开关：**默认关**。
 * 页面栈在真机上还没验证通过（出过黑屏），所以默认走原来稳定的 reLaunch；
 * 只有在「我的 → 实验功能 → 页面常驻」里显式打开（存 1）才启用页面常驻。
 */
export function isStackEnabled() {
  try {
    const v = uni.getStorageSync('fh_nav_stack_enabled')
    return v === 1 || v === '1'
  } catch (e) {
    return false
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
  // 完整页面栈（三个页面全常驻）优先；默认关
  if (!isStackEnabled()) {
    // 运动页常驻（默认关；显式存 fh_nav_sport_stack=1 才开）
    if (isSportStackEnabled()) return switchSportStack(url, target)
  }
  if (!isStackEnabled()) {
    // 默认路径：最原始的 reLaunch，不带任何额外动作
    // （旧页快照遮罩已撤：它是全屏 fixed 遮罩，真机上盖住新页面就是"黑屏"，
    //   而且用户早就反馈过"快照盖白屏没用"）
    stack = [target]
    uni.reLaunch({ url })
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
        // ⚠️ 绝对不要给 navigateTo / navigateBack 传 animationType / animationDuration：
        //    真机上会直接黑屏（2026-12-19 给 reLaunch 传这两个参数也是同样事故）。
        uni.navigateBack({ delta })
        selfHeal(url, target)
        return 'back'
      }
      return 'same'
    }
    stack = [...stack, target]
    uni.navigateTo({
      url,
      // ⚠️ 同上：不要传动画参数（会黑屏）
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

/* ════════════════════════════════════════════════════════════════════════
 * 运动页常驻（用户选定方案）：只让运动页留在页面栈里继续运行
 *   · 从运动页切走 → navigateTo 压栈（运动页的 webview 不销毁，地图/轨迹继续渲染）
 *   · 从别的页切回运动页 → navigateBack 退栈（运动页原样回来）
 *   · 其他页面之间 → 仍然 reLaunch（风险面只覆盖运动页这一条链路）
 *   · 完整页面栈（三个页面全常驻）仍可用 fh_nav_stack_enabled=1 打开
 * ════════════════════════════════════════════════════════════════════════ */

const SPORT = 'pages/sport/sport'

/** 运动页是否还在栈里；上面压了几页 */
let sportAlive = false
let above = 0

/**
 * 运动页常驻开关：**默认关**（行为回到 test-138 的纯 reLaunch，用户确认那版切页没问题）。
 * 上一版默认开导致「按了切页闪一下又弹回当前页」—— 根因是我自己缓存的 above 计数
 * 和真实页面栈对不上（连点 / 切换中途 onShow 时），navigateBack 的 delta 算错。
 * 要开：uni.setStorageSync('fh_nav_sport_stack', 1)
 */
export function isSportStackEnabled() {
  try {
    const v = uni.getStorageSync('fh_nav_sport_stack')
    return v === 1 || v === '1'
  } catch (e) {
    return false
  }
}

/**
 * 用真实页面栈校准我们的记录（App 上 getCurrentPages 可靠；H5 返回空数组就沿用自己的记录）。
 * 页面 onShow 时调用 —— 用户按系统返回键后栈会变，必须重新对齐。
 */
export function syncSportStack() {
  try {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
    if (!pages || !pages.length) return
    const routes = pages.map((p) => norm((p && p.route) || ''))
    const i = routes.indexOf(SPORT)
    sportAlive = i >= 0
    above = sportAlive ? routes.length - 1 - i : 0
  } catch (e) {
    /* ignore */
  }
}

/** 切换后自检：只在能确定当前页时动作（App 上 getCurrentPages 有值） */
function sportSelfHeal(url, target) {
  setTimeout(() => {
    try {
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
      if (!pages || !pages.length) return
      const cur = norm(pages[pages.length - 1].route || '')
      if (cur && cur !== target) {
        sportAlive = false
        above = 0
        uni.reLaunch({ url })
      }
    } catch (e) {
      /* ignore */
    }
  }, 1200)
}

/** 运动页常驻版的切换 */
function switchSportStack(url, target) {
  // ⚠️ 决策前先按**真实页面栈**重算，不吃缓存 —— 缓存和真实栈对不上时
  //    navigateBack 的 delta 会算错，表现就是「闪一下又弹回当前页」。
  syncSportStack()
  const from = currentRoute()
  if (from === SPORT) {
    if (target === SPORT) return 'same'
    // 从运动页切走：压栈，运动页留着继续跑
    // ⚠️ 绝不传 animationType / animationDuration（真机上会黑屏）
    sportAlive = true
    above = 1
    uni.navigateTo({
      url,
      fail: () => {
        sportAlive = false
        above = 0
        try {
          uni.reLaunch({ url })
        } catch (e) {
          /* ignore */
        }
      },
      complete: () => sportSelfHeal(url, target),
    })
    return 'push'
  }
  if (target === SPORT && sportAlive && above > 0) {
    // 切回运动页：退栈，运动页原样回来
    const delta = above
    sportAlive = false
    above = 0
    uni.navigateBack({ delta })
    sportSelfHeal(url, target)
    return 'back'
  }
  // 其他页面之间（或运动页不在栈里）：照旧 reLaunch
  sportAlive = false
  above = 0
  uni.reLaunch({ url })
  return 'relaunch'
}
