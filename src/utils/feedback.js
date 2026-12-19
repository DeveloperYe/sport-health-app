/**
 * 统一的轻反馈（Toast / 确认框）—— 替代原生 uni.showToast / uni.showModal。
 *
 * 为什么：原生弹窗是系统控件，样式跟 App 完全割裂（白底直角、系统字号），
 * 用户反馈"弹出来的窗口没有优化，画面割裂"。
 *
 * 用法（与 uni 的 API 同形，方便整页替换）：
 *   this.$toast({ title: '已保存', icon: 'success' })
 *   this.$confirm({ title, content, success: (m) => { if (!m.confirm) return; ... } })
 *
 * 渲染由 <app-feedback /> 负责（在 main.js 里全局注册，页面模板里放一个标签即可）。
 */

const state = {
  toast: null, // { text, tone, id }
  dialog: null, // { title, content, confirmText, cancelText, showCancel, onSuccess }
}
const subs = new Set()
let seq = 0

function emit() {
  for (const fn of subs) {
    try {
      fn(state)
    } catch (e) {
      /* ignore */
    }
  }
}

export function subscribeFeedback(fn) {
  subs.add(fn)
  return () => subs.delete(fn)
}

export function getFeedbackState() {
  return state
}

let toastTimer = null

/** 与 uni.showToast 同形：{ title, icon: 'success'|'none'|'error', duration } */
export function toast(opt = {}) {
  const text = String(opt.title || '')
  if (!text) return
  const tone = opt.icon === 'success' ? 'ok' : opt.icon === 'error' ? 'warn' : 'info'
  state.toast = { text, tone, id: ++seq }
  emit()
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    state.toast = null
    emit()
  }, Number(opt.duration) || 1800)
}

/** 与 uni.showModal 同形：{ title, content, confirmText, cancelText, showCancel, success } */
export function confirm(opt = {}) {
  state.dialog = {
    title: String(opt.title || ''),
    content: String(opt.content || ''),
    confirmText: String(opt.confirmText || '确定'),
    cancelText: String(opt.cancelText || '取消'),
    showCancel: opt.showCancel !== false,
    onSuccess: typeof opt.success === 'function' ? opt.success : null,
  }
  emit()
}

export function closeDialog(ok) {
  const d = state.dialog
  if (!d) return
  state.dialog = null
  emit()
  if (d.onSuccess) {
    try {
      d.onSuccess({ confirm: !!ok, cancel: !ok })
    } catch (e) {
      /* ignore */
    }
  }
}

export function hideToast() {
  state.toast = null
  emit()
}
