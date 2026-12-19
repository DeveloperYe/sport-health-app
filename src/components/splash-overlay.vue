<template>
  <!--
    开屏动画：三个同心环依次点亮 + 标题淡入，1.3 秒后整体淡出。
    只在冷启动后的第一个页面出现一次（utils/splash.js 的模块级标记控制）。
  -->
  <view class="splash" :class="{ out: leaving }">
    <view class="splash-rings">
      <view class="sp-ring r1"></view>
      <view class="sp-ring r2"></view>
      <view class="sp-ring r3"></view>
      <view class="sp-core"></view>
    </view>
    <text class="splash-title">运动健康</text>
    <text class="splash-sub">今天也要动起来</text>
  </view>
</template>

<script>
export default {
  name: 'SplashOverlay',
  data() {
    return { leaving: false }
  },
  mounted() {
    // 动画播完再淡出；淡出结束后通知父组件销毁（避免挡住触摸）
    this._t1 = setTimeout(() => {
      this.leaving = true
    }, 1300)
    this._t2 = setTimeout(() => {
      this.$emit('done')
    }, 1750)
  },
  beforeUnmount() {
    if (this._t1) clearTimeout(this._t1)
    if (this._t2) clearTimeout(this._t2)
  },
  unmounted() {
    if (this._t1) clearTimeout(this._t1)
    if (this._t2) clearTimeout(this._t2)
  },
}
</script>

<style lang="scss" scoped>
.splash {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  z-index: 2000;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20rpx;
  transition: opacity 0.42s var(--ease);
}
.splash.out {
  opacity: 0;
  pointer-events: none;
}

.splash-rings {
  position: relative;
  width: 260rpx;
  height: 260rpx;
}
.sp-ring {
  position: absolute;
  border-radius: 50%;
  /* 用 conic-gradient 画"正在填充的环"，和首页三环同一套画法 */
  -webkit-mask-image: radial-gradient(farthest-side, transparent calc(100% - 22rpx), #000 calc(100% - 22rpx));
  mask-image: radial-gradient(farthest-side, transparent calc(100% - 22rpx), #000 calc(100% - 22rpx));
  opacity: 0;
  animation: sp-show 0.2s var(--ease) forwards, sp-sweep 1s var(--ease) forwards;
}
.sp-ring.r1 {
  left: 0;
  top: 0;
  width: 260rpx;
  height: 260rpx;
  background: conic-gradient(from 0deg, var(--accent-graphic-edge), var(--accent-graphic) 300deg, transparent 300deg);
  animation-delay: 0s, 0s;
}
.sp-ring.r2 {
  left: 40rpx;
  top: 40rpx;
  width: 180rpx;
  height: 180rpx;
  background: conic-gradient(from 0deg, var(--warm-graphic-edge), var(--warm-graphic) 240deg, transparent 240deg);
  animation-delay: 0.12s, 0.12s;
}
.sp-ring.r3 {
  left: 80rpx;
  top: 80rpx;
  width: 100rpx;
  height: 100rpx;
  background: conic-gradient(from 0deg, var(--cool-graphic-edge), var(--cool-graphic) 190deg, transparent 190deg);
  animation-delay: 0.24s, 0.24s;
}
.sp-core {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 24rpx;
  height: 24rpx;
  margin: -12rpx 0 0 -12rpx;
  border-radius: 50%;
  background: var(--accent);
  opacity: 0;
  animation: sp-pop 0.5s var(--ease) 0.5s forwards;
}

.splash-title {
  margin-top: 18rpx;
  font-size: 44rpx;
  font-weight: 800;
  color: var(--text-1);
  letter-spacing: 4rpx;
  opacity: 0;
  animation: sp-rise 0.5s var(--ease) 0.35s forwards;
}
.splash-sub {
  font-size: 24rpx;
  color: var(--text-3);
  opacity: 0;
  animation: sp-rise 0.5s var(--ease) 0.5s forwards;
}

@keyframes sp-show {
  to {
    opacity: 1;
  }
}
@keyframes sp-sweep {
  from {
    transform: rotate(-90deg);
  }
  to {
    transform: rotate(0deg);
  }
}
@keyframes sp-pop {
  from {
    opacity: 0;
    transform: scale(0.4);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes sp-rise {
  from {
    opacity: 0;
    transform: translateY(14rpx);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .sp-ring,
  .sp-core,
  .splash-title,
  .splash-sub {
    animation: none;
    opacity: 1;
  }
}
</style>
