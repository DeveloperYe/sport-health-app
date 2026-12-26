import { createSSRApp } from 'vue'
import App from './App.vue'
import { themeMixin, initTheme } from './utils/theme.js'
import AppFeedback from './components/app-feedback.vue'
import { toast, confirm } from './utils/feedback.js'
import { swipeNavMixin } from './utils/swipe-nav.js'
import { syncStack, syncSportStack } from './utils/nav.js'

export function createApp() {
  const app = createSSRApp(App)
  // 每个页面都拿到 themeClass / isDark / themeMode，切主题时自动重渲染
  app.mixin(themeMixin)
  // 统一的轻反馈（玻璃风格 Toast / 确认框），替代原生 uni.showToast / uni.showModal。
  // 各页面模板里放一个 <app-feedback /> 即可显示；调用仍是 this.$toast / this.$confirm。
  app.component('app-feedback', AppFeedback)
  app.mixin({
    methods: {
      $toast(opt) {
        toast(opt)
      },
      $confirm(opt) {
        confirm(opt)
      },
    },
  })
  // 左右滑动切换三个主页面（页面根元素需绑 @touchstart/@touchend，并给 navKey）
  app.mixin(swipeNavMixin)
  // 页面常驻后，用自己的栈记录"当前在哪一页"（系统返回键等会让真实栈变化）
  app.mixin({
    onShow() {
      try {
        const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
        const cur = pages && pages.length ? pages[pages.length - 1] : null
        const route = cur && (cur.route || (cur.$page && cur.$page.fullPath))
        syncStack(route || (typeof location !== 'undefined' ? location.hash.replace('#/', '') : ''))
        // 运动页常驻：按真实页面栈校准（用户按系统返回键后栈会变）
        syncSportStack()
      } catch (e) {
        /* ignore */
      }
    },
  })
  // 启动即应用主题（跟随系统 / 白天 / 黑夜）
  initTheme()
  return {
    app,
  }
}
