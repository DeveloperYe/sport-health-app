<template>
  <!--
    自定义底部导航（液态玻璃）。
    为什么不用原生 tabBar：pages.json 的 tabBar 由系统绘制，任何 CSS 都影响不到它，
    而用户要的是玻璃质感。所以「不注册 tabBar + 每页自带这个组件」，切换用 uni.reLaunch
    （tab 之间本来就是清栈语义，与原 tabBar 行为一致）。

    与 styles/glass.scss 的职责分工（**别越界**）：
      全局 glass 层 → 提供 .glass / .glass--strong / .glass-press 与 --glass-* 令牌
      本组件      → 只提供几何（定位/尺寸/层级）、图标、文字、路由
    本文件的 scoped 样式会带 [data-v-xxx]（特异性 0,2,0），**永远赢过全局 .glass（0,1,0）**。
    所以**根元素**上绝不能声明 background / box-shadow / border-radius —— 一旦写了，
    玻璃底色会被静默吃掉（不报错、构建也不警告，只是没效果）。
    子元素（.tab-pill）不受此限。
  -->
  <view class="app-tabbar glass glass--strong">
    <view class="tab-track">
      <!-- 选中态是一枚会滑动的胶囊（而不是原来固定在图标后面的圆点）：
           滑动 + 顶部高光 + 同色柔光，切 tab 时能看出"它移动过去了"。 -->
      <view class="tab-pill" :style="{ transform: 'translateX(' + activeIndex * 100 + '%)' }"></view>
      <view
        v-for="it in items"
        :key="it.key"
        class="tab-item glass-press"
        :class="{ on: current === it.key }"
        @click="go(it)"
      >
        <!-- 图标用 CSS mask 上色：形状取自原 PNG（单色+透明通道），颜色跟随 currentColor，
             所以换配色时图标自动跟着变，不再是"蓝界面里一颗绿心"。
             不支持 mask 的老 WebView 走下面的 <image> 兜底。 -->
        <view class="tab-ico" :style="icoStyle(it.icon)"></view>
        <image class="tab-ico-png" :src="current === it.key ? it.iconOn : it.icon" mode="aspectFit" />
        <text class="tab-txt">{{ it.text }}</text>
      </view>
    </view>
  </view>
</template>

<script>
/**
 * 自定义 tabBar。
 *
 * 用法：在三个主页面模板末尾放 <app-tabbar current="health" />（sport / profile 同理）。
 * 当前页由**页面自己声明**而不是从路由反推 —— 从路由反推在 reLaunch 过程中会有一帧读到旧路径，
 * 表现为"点了没反应"或"两个都亮"。
 */
import iconHealth from '@/static/tabbar/health.png'
import iconSport from '@/static/tabbar/sport.png'
import iconMine from '@/static/tabbar/mine.png'

const TABS = [
  { key: 'health', text: '健康', url: '/pages/health/health', icon: iconHealth, iconOn: '/static/tabbar/health-active.png' },
  { key: 'sport', text: '运动', url: '/pages/sport/sport', icon: iconSport, iconOn: '/static/tabbar/sport-active.png' },
  { key: 'profile', text: '我的', url: '/pages/profile/profile', icon: iconMine, iconOn: '/static/tabbar/mine-active.png' },
]

import { markDirection, playOut } from '@/utils/page-transition.js'

export default {
  name: 'AppTabbar',
  props: {
    /** 'health' | 'sport' | 'profile' */
    current: { type: String, default: 'health' },
  },
  data() {
    return { items: TABS }
  },
  computed: {
    /** 选中项下标：胶囊按它平移（找不到就停在第一格，不会飞出容器） */
    activeIndex() {
      const i = this.items.findIndex((t) => t.key === this.current)
      return i < 0 ? 0 : i
    },
  },
  methods: {
    /** 图标 mask 样式：把 PNG 当遮罩，颜色交给 CSS 的 currentColor */
    icoStyle(src) {
      const u = `url("${src}")`
      return { '-webkit-mask-image': u, 'mask-image': u }
    },
    go(it) {
      if (!it || it.key === this.current) return
      // ⚠️ 不要给 reLaunch 传 animationType / animationDuration：uni.reLaunch **不支持**这两个参数
      // （那是 navigateTo / redirectTo 的），真机上带上去会让新页面黑屏（test-102 用户反馈）。
      // 过渡动画自己做：先给页面根节点播退场，再切页；新页在 onShow 里按方向播进场。
      const order = ['health', 'sport', 'profile']
      const cur = order.indexOf(this.current)
      const nxt = order.indexOf(it.key)
      if (cur >= 0 && nxt >= 0 && cur !== nxt) {
        const dir = nxt > cur ? 'next' : 'prev'
        markDirection(dir)
        playOut(this, dir).then(() => {
          uni.reLaunch({ url: it.url })
        })
        return
      }
      uni.reLaunch({ url: it.url })
    },
  },
}
</script>

<style lang="scss" scoped>
.app-tabbar {
  position: fixed;
  /* 收窄成居中的椭圆胶囊：左右各留 88rpx，不再是通栏长条 */
  left: 88rpx;
  right: 88rpx;
  /* 安全区用 bottom 偏移而不是 padding-bottom：
     定高元素加 padding-bottom 会把图标+文字挤扁。 */
  bottom: calc(env(safe-area-inset-bottom, 0px) + 24rpx);
  z-index: var(--z-tabbar);
  height: 112rpx;
  /* 胶囊浮起感：比卡片更重的投影 */
  --glass-shadow: 0 8rpx 28rpx rgba(0, 0, 0, 0.22);
  display: flex;
  align-items: center;
  /* 内边距让滑动胶囊与胶囊边缘留出呼吸空间（box-sizing 让总高不变） */
  box-sizing: border-box;
  padding: 0 12rpx;
  /* 圆角也走令牌：不必依赖 .glass 与本文件的源码先后顺序 */
  --glass-radius: 999rpx;
  border-radius: 999rpx;
  /* 太透明会让页面文字从底下透上来、和图标重叠：把强档玻璃底换成"近实色"档。
     只换令牌、不重写 background —— .glass--strong 的镜面渐变与模糊都保留。 */
  --glass-bg-strong: var(--glass-bg-solid-strong);
}

/* 轨道：胶囊与三个 tab 项共用同一个定位上下文 */
.tab-track {
  position: relative;
  flex: 1;
  height: 100%;
  display: flex;
  align-items: center;
}

/* 滑动的选中胶囊：宽度 = 一格的宽度，用 translateX(下标 × 100%) 平移 */
.tab-pill {
  position: absolute;
  left: 0;
  top: 50%;
  width: 33.3333%;
  height: 80rpx;
  margin-top: -40rpx;
  border-radius: 999rpx;
  background: var(--accent-soft);
  /* 顶部一道高光（玻璃感）+ 同色柔光（选中感） */
  box-shadow: inset 0 1rpx 0 var(--glass-highlight), 0 0 20rpx var(--accent-soft-2);
  transition: transform 0.28s var(--ease);
  pointer-events: none;
}

.tab-item {
  position: relative;
  z-index: 1; /* 压在胶囊上面，否则文字会被胶囊底色盖住 */
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
  color: var(--text-3);
  transition: color 0.2s var(--ease);
}
.tab-item.on {
  color: var(--accent);
}

/* 图标：形状来自 mask，颜色来自 currentColor（未选中 --text-3 / 选中 --accent） */
.tab-ico {
  width: 40rpx;
  height: 40rpx;
  background-color: currentColor;
  -webkit-mask-size: contain;
  mask-size: contain;
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
  -webkit-mask-position: center;
  mask-position: center;
  transition: transform 0.24s var(--ease);
}
/* 选中项图标略放大：不用改 mask 尺寸，transform 走合成层不重排 */
.tab-item.on .tab-ico {
  transform: scale(1.12);
}

/* 兜底：不支持 mask 的老 WebView 用原 PNG（颜色固定，但不会看不见图标） */
.tab-ico-png {
  display: none;
  width: 40rpx;
  height: 40rpx;
}
@supports not ((-webkit-mask-image: none) or (mask-image: none)) {
  .tab-ico {
    display: none;
  }
  .tab-ico-png {
    display: block;
  }
}

.tab-txt {
  font-size: 20rpx;
  line-height: 1;
  color: var(--text-3);
  transition: color 0.2s var(--ease);
}
.tab-item.on .tab-txt {
  color: var(--accent-text);
  font-size: 22rpx;
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  .tab-pill,
  .tab-ico,
  .tab-item,
  .tab-txt {
    transition: none;
  }
}
</style>
