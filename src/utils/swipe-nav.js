/**
 * 左右滑动切换三个主页面（健康 / 运动 / 我的）。
 *
 * 判定口径（都满足才切）：
 *   · 横向位移 ≥ 70px、纵向位移 ≤ 45px（否则是滚动）
 *   · 时长 ≤ 500ms（慢慢拖不算）
 *   · 起点不在横向可滚区域里（类别条 / 地图 / scroll-view），否则会和它们抢手势
 *
 * 页面需要在根元素上绑 @touchstart="onSwipeStart" @touchend="onSwipeEnd"，
 * 并在 data 里给出 navKey（'health' | 'sport' | 'profile'）。
 * 切换仍然用 uni.reLaunch（与点 tabBar 同一路径）。
 */

import { markDirection, playOut } from './page-transition.js'

const ORDER = ['health', 'sport', 'profile']
const URLS = {
  health: '/pages/health/health',
  sport: '/pages/sport/sport',
  profile: '/pages/profile/profile',
}

/** 起点落在这些元素里就不算滑动切页 */
const BLOCK_SELECTOR = '.cat-bar, .map-wrap, scroll-view, .no-swipe, .wb-chart, .trend-box'

export const swipeNavMixin = {
  methods: {
    onSwipeStart(e) {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
      if (!t) return
      let blocked = false
      try {
        const el = e.target
        blocked = !!(el && el.closest && el.closest(BLOCK_SELECTOR))
      } catch (err) {
        blocked = false
      }
      this._sw = { x: t.clientX, y: t.clientY, at: Date.now(), blocked }
    },
    onSwipeEnd(e) {
      const s = this._sw
      this._sw = null
      if (!s || s.blocked) return
      const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0])
      if (!t) return
      const dx = t.clientX - s.x
      const dy = t.clientY - s.y
      const dt = Date.now() - s.at
      if (dt > 500 || Math.abs(dx) < 70 || Math.abs(dy) > 45) return
      const key = this.navKey
      const idx = ORDER.indexOf(key)
      if (idx < 0) return
      const next = dx < 0 ? idx + 1 : idx - 1 // 左滑 → 下一页
      if (next < 0 || next >= ORDER.length) return
      // 先播退场动画，再切页；新页面在 onShow 里按记下的方向播进场动画
      const dir = dx < 0 ? 'next' : 'prev'
      markDirection(dir)
      playOut(this, dir).then(() => {
        uni.reLaunch({ url: URLS[ORDER[next]] })
      })
    },
  },
}
