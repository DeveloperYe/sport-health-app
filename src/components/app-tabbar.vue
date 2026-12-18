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
    所以这里**绝不能**声明 background / box-shadow / border-radius —— 一旦写了，
    玻璃底色会被静默吃掉（不报错、构建也不警告，只是没效果）。
  -->
  <view class="app-tabbar glass glass--strong">
    <view
      v-for="it in items"
      :key="it.key"
      class="tab-item glass-press"
      :class="{ on: current === it.key }"
      @click="go(it)"
    >
      <view class="tab-glow" v-if="current === it.key"></view>
      <!-- 图标用 CSS mask 上色：形状取自原 PNG（单色+透明通道），颜色跟随 currentColor，
           所以换配色时图标自动跟着变，不再是"蓝界面里一颗绿心"。
           不支持 mask 的老 WebView 走下面的 <image> 兜底。 -->
      <view class="tab-ico" :style="icoStyle(it.icon)"></view>
      <image class="tab-ico-png" :src="current === it.key ? it.iconOn : it.icon" mode="aspectFit" />
      <text class="tab-txt">{{ it.text }}</text>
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

export default {
  name: 'AppTabbar',
  props: {
    /** 'health' | 'sport' | 'profile' */
    current: { type: String, default: 'health' },
  },
  data() {
    return { items: TABS }
  },
  methods: {
    /** 图标 mask 样式：把 PNG 当遮罩，颜色交给 CSS 的 currentColor */
    icoStyle(src) {
      const u = `url("${src}")`
      return { '-webkit-mask-image': u, 'mask-image': u }
    },
    go(it) {
      if (!it || it.key === this.current) return
      // 关键：**关掉切页动画**。App 端默认是 slide-in-right / pop-in，
      // 切换时整屏滑动 + 新页面首帧还没渲染，看起来就像"闪一下 / 在加载资源"。
      // animationType: 'none' + animationDuration: 0 让切换变成瞬切。
      uni.reLaunch({ url: it.url, animationType: 'none', animationDuration: 0 })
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
  /* 安全区用 bottom 偏移而不是 padding：
     112rpx 是定高，加 padding-bottom 会把图标+文字挤扁；
     而且模板内联 :style 的优先级最高，之后再想用 CSS 改就改不回来。 */
  bottom: calc(env(safe-area-inset-bottom, 0px) + 24rpx);
  z-index: var(--z-tabbar);
  height: 112rpx;
  /* 胶囊浮起感：比卡片更重的投影 */
  --glass-shadow: 0 8rpx 28rpx rgba(0, 0, 0, 0.22);
  display: flex;
  align-items: center;
  /* 圆角也走令牌：不必依赖 .glass 与本文件的源码先后顺序 */
  --glass-radius: 999rpx;
  border-radius: 999rpx;
  /* 太透明会让页面文字从底下透上来、和图标重叠：把强档玻璃底换成"近实色"档。
     只换令牌、不重写 background —— .glass--strong 的镜面渐变与模糊都保留。 */
  --glass-bg-strong: var(--glass-bg-solid-strong);
}

.tab-item {
  position: relative;
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
}

/* 图标：形状来自 mask，颜色来自 currentColor（未选中 --text-3 / 选中 --accent） */
.tab-item {
  color: var(--text-3);
}
.tab-item.on {
  color: var(--accent);
}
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
  font-size: 22rpx;
  line-height: 1;
  color: var(--text-3);
}

.tab-item.on .tab-txt {
  color: var(--accent-text);
  font-weight: 600;
}

/* 选中项的光块：不用 filter（会额外开合成层）、不用 transparent 收尾（会插出灰边），
   改用 accent-soft-2 作底色 + 外发光阴影，顺手叠一道顶部高光，更像"玻璃光块"。 */
.tab-glow {
  position: absolute;
  width: 76rpx;
  height: 76rpx;
  border-radius: 50%;
  background: var(--accent-soft-2);
  box-shadow: 0 0 24rpx var(--accent-soft-2), inset 0 1rpx 0 var(--glass-highlight);
  pointer-events: none;
}
</style>
