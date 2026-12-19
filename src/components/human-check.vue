<template>
  <!--
    注册防机器人：图片滑块（拼图对齐）。
    背景图是 SVG data URL 现场生成的随机色块 + 干扰线；缺口是一块半透明暗块；
    用户把拼图块拖到缺口位置对齐即通过。判定逻辑在 utils/human-check.js（可单测）。
  -->
  <view class="hc">
    <view class="hc-head">
      <text class="hc-title">安全验证</text>
      <text class="hc-badge" v-if="passed">已通过</text>
      <text class="hc-refresh" v-else @click="refresh">换一题</text>
    </view>

    <view class="hc-stage" v-if="!passed">
      <!-- 背景 + 缺口 -->
      <view class="hc-bg" :style="{ backgroundImage: 'url(' + ch.bg + ')' }">
        <view class="hc-hole" :style="holeStyle"></view>
        <!-- 拼图块：同一张背景，按缺口位置偏移（像素级对齐） -->
        <view
          class="hc-piece"
          :style="pieceStyle"
          @touchstart="onStart"
          @touchmove="onMove"
          @touchend="onEnd"
          @touchcancel="onEnd"
        ></view>
      </view>

      <!-- 轨道 + 把手 -->
      <view class="hc-track">
        <view class="hc-fill" :style="{ width: dragX * 100 + '%' }"></view>
        <view
          class="hc-handle"
          :style="{ left: dragX * 100 + '%' }"
          @touchstart="onStart"
          @touchmove="onMove"
          @touchend="onEnd"
          @touchcancel="onEnd"
        >
          <text class="hc-arrow">›</text>
        </view>
        <text class="hc-tip" v-if="!dragging && !failed">拖动滑块，把拼图移到缺口位置</text>
      </view>

      <text class="hc-msg" :class="{ bad: failed }" v-if="msg">{{ msg }}</text>
    </view>

    <view class="hc-done" v-else @click="reset">
      <text class="hc-done-t">✓ 已通过验证</text>
      <text class="hc-done-a">重新验证</text>
    </view>
  </view>
</template>

<script>
const PIECE = 56 // 拼图块边长（px）

import {
  createChallenge,
  verifyDrag,
  attemptState,
  recordFail,
  recordSuccess,
  MAX_FAILS,
} from '@/utils/human-check.js'

export default {
  name: 'HumanCheck',
  data() {
    return {
      ch: createChallenge(),
      stageW: 300, // 舞台像素宽（挂载后实测）
      stageH: 150,
      dragX: 0, // 0..1，拼图块左边缘位置
      dragging: false,
      passed: false,
      failed: false,
      msg: '',
      startAt: 0,
      startX: 0,
      moves: 0,
      lastX: 0,
      lockTimer: null,
    }
  },
  computed: {
    holeStyle() {
      return {
        left: this.ch.tx * this.stageW + 'px',
        top: this.ch.ty * this.stageH + 'px',
        width: PIECE + 'px',
        height: PIECE + 'px',
      }
    },
    pieceStyle() {
      // 拼图块显示的是背景图里缺口那一块的像素：背景按舞台尺寸铺，再用负偏移定位
      return {
        left: this.dragX * this.stageW + 'px',
        top: this.ch.ty * this.stageH + 'px',
        width: PIECE + 'px',
        height: PIECE + 'px',
        backgroundImage: 'url(' + this.ch.bg + ')',
        backgroundSize: this.stageW + 'px ' + this.stageH + 'px',
        backgroundPosition: -this.ch.tx * this.stageW + 'px ' + -this.ch.ty * this.stageH + 'px',
      }
    },
  },
  created() {
    this.checkLock()
  },
  mounted() {
    // 舞台尺寸必须实测：rpx 在不同屏宽下像素不同，缺口与拼图块都按 px 定位才准
    try {
      uni
        .createSelectorQuery()
        .in(this)
        .select('.hc-bg')
        .boundingClientRect((r) => {
          if (r && r.width) {
            this.stageW = r.width
            this.stageH = r.height
          }
        })
        .exec()
    } catch (e) {
      /* 量不到就用默认 300×150 */
    }
  },
  beforeUnmount() {
    if (this.lockTimer) clearInterval(this.lockTimer)
  },
  unmounted() {
    if (this.lockTimer) clearInterval(this.lockTimer)
  },
  methods: {
    checkLock() {
      const st = attemptState()
      if (st.locked) {
        this.failed = true
        this.msg = `验证失败次数过多，请 ${Math.ceil(st.leftMs / 1000)} 秒后再试`
        this.lockTimer = setInterval(() => {
          const s = attemptState()
          if (!s.locked) {
            clearInterval(this.lockTimer)
            this.lockTimer = null
            this.failed = false
            this.msg = ''
            this.refresh()
          } else {
            this.msg = `验证失败次数过多，请 ${Math.ceil(s.leftMs / 1000)} 秒后再试`
          }
        }, 1000)
      }
    },
    refresh() {
      this.ch = createChallenge()
      this.dragX = 0
      this.failed = false
      this.msg = ''
      this.moves = 0
    },
    reset() {
      this.passed = false
      this.refresh()
      this.$emit('change', false)
    },
    onStart(e) {
      if (this.passed) return
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
      if (!t) return
      const st = attemptState()
      if (st.locked) {
        this.checkLock()
        return
      }
      this.dragging = true
      this.failed = false
      this.msg = ''
      this.startAt = Date.now()
      this.startX = t.clientX
      this.lastX = this.dragX
      this.moves = 0
    },
    onMove(e) {
      if (!this.dragging) return
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
      if (!t) return
      // 轨道宽度按舞台宽度算（rpx → px 交给系统，这里用 query 拿不到就用比例近似）
      const w = this.stageW || 300
      const dx = (t.clientX - this.startX) / w
      const next = Math.min(0.8, Math.max(0, this.lastX + dx))
      this.moves++
      this.dragX = next
    },
    onEnd() {
      if (!this.dragging) return
      this.dragging = false
      const durationMs = Date.now() - this.startAt
      const res = verifyDrag(this.ch, {
        finalX: this.dragX,
        durationMs,
        moves: this.moves,
        straight: this.moves <= 1,
      })
      if (res.ok) {
        recordSuccess()
        this.passed = true
        this.msg = ''
        this.$emit('change', true)
        return
      }
      const st = recordFail()
      this.failed = true
      if (st.locked) {
        this.checkLock()
        return
      }
      this.msg = res.reason === 'misaligned' ? '没对齐，再试一次' : '操作太快或不像真人，再试一次'
      this.dragX = 0
      this.refresh()
      this.failed = true
      this.msg = `${this.msg}（还剩 ${MAX_FAILS - st.fails} 次）`
    },
  },
}
</script>

<style lang="scss" scoped>
.hc {
  margin-top: 8rpx;
}
.hc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}
.hc-title {
  font-size: 26rpx;
  font-weight: 600;
  color: $text-main;
}
.hc-badge {
  font-size: 22rpx;
  color: var(--accent-text);
}
.hc-refresh {
  font-size: 22rpx;
  color: var(--accent-text);
}

.hc-stage {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
.hc-bg {
  position: relative;
  width: 100%;
  height: 260rpx;
  border-radius: var(--radius-ctl);
  background-size: cover;
  background-position: center;
  overflow: hidden;
  border: 1rpx solid $border-subtle;
}
.hc-hole {
  position: absolute;
  background: rgba(16, 24, 40, 0.42);
  border: 2rpx dashed rgba(255, 255, 255, 0.7);
  border-radius: 10rpx;
}
.hc-piece {
  position: absolute;
  border-radius: 10rpx;
  box-shadow: 0 6rpx 18rpx rgba(0, 0, 0, 0.3);
  border: 2rpx solid rgba(255, 255, 255, 0.9);
}

.hc-track {
  position: relative;
  height: 76rpx;
  border-radius: 999rpx;
  background: $bg-card;
  border: 1rpx solid $border-subtle;
}
.hc-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 999rpx;
  background: var(--accent-soft);
}
.hc-handle {
  position: absolute;
  top: 50%;
  width: 88rpx;
  height: 64rpx;
  margin: -32rpx 0 0 -44rpx;
  border-radius: 999rpx;
  background: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6rpx 16rpx rgba(0, 0, 0, 0.22);
}
.hc-arrow {
  color: var(--on-accent);
  font-size: 34rpx;
  font-weight: 700;
}
.hc-tip {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  text-align: center;
  font-size: 22rpx;
  color: $text-muted;
  pointer-events: none;
}
.hc-msg {
  font-size: 22rpx;
  color: $text-muted;
}
.hc-msg.bad {
  color: var(--warm-text);
}

.hc-done {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20rpx 24rpx;
  border-radius: var(--radius-ctl);
  background: var(--accent-soft);
}
.hc-done-t {
  font-size: 26rpx;
  color: var(--accent-text);
  font-weight: 600;
}
.hc-done-a {
  font-size: 22rpx;
  color: $text-muted;
}
</style>
