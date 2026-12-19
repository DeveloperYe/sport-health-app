<template>
  <!--
    全局轻反馈：Toast + 确认框。
    在 main.js 里全局注册，各页面模板末尾放一个 <app-feedback /> 即可。
    样式跟 App 走同一套令牌（玻璃 + 圆角 + 主题色），不再用系统白底弹窗。
  -->
  <view class="fb-root">
    <!-- Toast：顶部胶囊，带图标点 -->
    <view class="fb-toast" :class="'tone-' + fb.toast.tone" v-if="fb.toast" :key="fb.toast.id">
      <view class="fb-dot"></view>
      <text class="fb-toast-t">{{ fb.toast.text }}</text>
    </view>

    <!-- 确认框 -->
    <view class="fb-mask" v-if="fb.dialog" @click="onMask">
      <view class="fb-card glass glass--strong" @click.stop>
        <text class="fb-title" v-if="fb.dialog.title">{{ fb.dialog.title }}</text>
        <text class="fb-content" v-if="fb.dialog.content">{{ fb.dialog.content }}</text>
        <view class="fb-actions">
          <view class="fb-btn ghost glass-btn-ghost" v-if="fb.dialog.showCancel" @click="close(false)">
            {{ fb.dialog.cancelText }}
          </view>
          <view class="fb-btn primary glass-btn" @click="close(true)">{{ fb.dialog.confirmText }}</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { subscribeFeedback, getFeedbackState, closeDialog } from '@/utils/feedback.js'

export default {
  name: 'AppFeedback',
  data() {
    return { fb: getFeedbackState() }
  },
  created() {
    this._off = subscribeFeedback((s) => {
      // 换引用才会触发重渲染
      this.fb = { toast: s.toast, dialog: s.dialog }
    })
  },
  beforeUnmount() {
    if (this._off) this._off()
  },
  unmounted() {
    if (this._off) this._off()
  },
  methods: {
    close(ok) {
      closeDialog(ok)
    },
    onMask() {
      // 点遮罩等于取消
      closeDialog(false)
    },
  },
}
</script>

<style lang="scss" scoped>
.fb-root {
  /* 不占位：两个元素都是 fixed */
  position: relative;
  z-index: 1200;
}

/* ── Toast ───────────────────────────────────────────── */
.fb-toast {
  position: fixed;
  left: 50%;
  top: calc(var(--status-bar-height, 0px) + 96rpx);
  transform: translateX(-50%);
  max-width: 560rpx;
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 20rpx 32rpx;
  border-radius: 999rpx;
  /* 玻璃底：走全局令牌（不写死颜色） */
  background: var(--glass-bg-solid-strong);
  box-shadow: 0 12rpx 40rpx rgba(0, 0, 0, 0.22), inset 0 1rpx 0 var(--glass-highlight);
  border: 1rpx solid var(--glass-border);
  animation: fb-in 0.24s var(--ease);
}
.fb-dot {
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
  background: var(--accent);
  flex: none;
}
.fb-toast.tone-ok .fb-dot {
  background: var(--accent);
}
.fb-toast.tone-warn .fb-dot {
  background: var(--warm-graphic);
}
.fb-toast.tone-info .fb-dot {
  background: var(--cool-graphic);
}
.fb-toast-t {
  font-size: 26rpx;
  color: var(--text-1);
  line-height: 1.3;
}

/* ── 确认框 ─────────────────────────────────────────── */
.fb-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(8, 12, 16, 0.46);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
  animation: fb-fade 0.2s var(--ease);
}
.fb-card {
  width: 100%;
  max-width: 600rpx;
  padding: 40rpx 36rpx 32rpx;
  border-radius: var(--radius-card);
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  animation: fb-pop 0.24s var(--ease);
}
.fb-title {
  font-size: 32rpx;
  font-weight: 700;
  color: var(--text-1);
  text-align: center;
}
.fb-content {
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--text-2);
  text-align: center;
}
.fb-actions {
  display: flex;
  gap: 20rpx;
  margin-top: 14rpx;
}
.fb-btn {
  flex: 1;
  text-align: center;
  padding: 22rpx 0;
  font-size: 28rpx;
  font-weight: 700;
  border-radius: 999rpx;
}
.fb-btn.primary {
  color: var(--on-accent);
}
.fb-btn.ghost {
  color: var(--text-1);
}

@keyframes fb-in {
  from {
    opacity: 0;
    transform: translate(-50%, -16rpx);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}
@keyframes fb-fade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes fb-pop {
  from {
    opacity: 0;
    transform: scale(0.94);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .fb-toast,
  .fb-mask,
  .fb-card {
    animation: none;
  }
}
</style>
