/**
 * 开屏动画：整个 App 生命周期只播一次。
 *
 * 为什么用模块级标记而不是存储：开屏是"每次冷启动一次"，不是"每天一次"，
 * 用存储会跨启动残留；模块级变量在 App 进程内存活，reLaunch 切页不会重置。
 */
let shown = false

export function shouldShowSplash() {
  if (shown) return false
  shown = true
  return true
}
