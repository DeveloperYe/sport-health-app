/**
 * 运动会话的全局暂存（内存级）。
 *
 * 背景：`uni.reLaunch` 切 tab 会**销毁页面**，原来 sport.vue 的 onUnload 直接
 * `stopTrack()` + 清定时器 —— 用户切到「健康」再回来，运动就重置了
 * （用户反馈："理论上运动页面切到别的界面也要照常运行，现在切走再切回来就重置了"）。
 *
 * 现在：运动进行中离开页面时**不结束采集**（track.js 的会话是模块级的，GPS 继续跑），
 * 只把 UI 状态存进这里；页面重建时在 created() 里读回来，重新订阅轨迹、重启定时器。
 *
 * 为什么只放内存：进程被杀后 GPS 会话本身也没了，存盘也恢复不了；内存足够覆盖"切页"场景。
 */

let trackSession = null
let otSession = null

export function saveTrackSession(s) {
  trackSession = s || null
}
export function getTrackSession() {
  return trackSession
}
export function clearTrackSession() {
  trackSession = null
}

export function saveOtSession(s) {
  otSession = s || null
}
export function getOtSession() {
  return otSession
}
export function clearOtSession() {
  otSession = null
}
