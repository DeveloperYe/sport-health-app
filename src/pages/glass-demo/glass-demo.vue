<template>
  <!--
    液态玻璃演示页（仅用于调参与看图，不是正式功能页）。
    - 所有玻璃元素都用**项目真实的全局类**（.glass / .glass--strong / .glass-card / .glass-press），
      不另写一套 CSS，否则调出来的参数搬回真实页面会变样。
    - 参数通过 CSS 变量在根节点覆盖，改了多少、当前值多少，页面上直接显示，方便截图回传。
  -->
  <view class="page" :class="themeClass" :style="rootVars">
    <view class="hd">
      <text class="hd-t">液态玻璃 · 参数演示</text>
      <text class="hd-s">改参数 → 看效果 → 把「当前参数」那一行发我</text>
    </view>

    <!-- 主题切换 -->
    <view class="seg">
      <view
        v-for="o in themeOptions"
        :key="o.value"
        class="seg-i"
        :class="{ on: themeMode === o.value }"
        @click="pickTheme(o.value)"
      >{{ o.label }}</view>
    </view>

    <!-- 配色方案 -->
    <view class="seg palette-seg">
      <view
        v-for="o in paletteOptions"
        :key="o.key"
        class="seg-i"
        :class="{ on: paletteKey === o.key }"
        @click="paletteKey = o.key"
      >
        <view class="sw" :style="{ background: o.dot }"></view>{{ o.label }}
      </view>
    </view>
    <text class="audit-warn" v-if="auditProblems.length">⚠️ 这套配色有对比度问题：{{ auditProblems.join('；') }}</text>
    <text class="audit-ok" v-else>✅ 这套配色双主题对比度均达标（正文 ≥4.5:1 / 图形 ≥3:1）</text>

    <!-- 六套并排：不用来回切，一屏看全（每格是一套配色的迷你界面） -->
    <view class="cmp-wrap">
      <text class="cmp-title">六套并排对比</text>
      <view class="cmp-grid">
        <view
          v-for="p in paletteOptions"
          :key="'c' + p.key"
          class="cmp-cell"
          :class="{ on: paletteKey === p.key }"
          :style="miniVars(p.key)"
          @click="paletteKey = p.key"
        >
          <view class="cmp-head">
            <view class="cmp-dot" :style="{ background: p.dot }"></view>
            <text class="cmp-name">{{ p.label }}</text>
          </view>
          <!-- 迷你界面：卡片 + 主按钮 + 次按钮 + 三环色条 -->
          <view class="cmp-card">
            <text class="cmp-num">5,200</text>
            <text class="cmp-unit">步</text>
            <view class="cmp-bars">
              <view class="cmp-bar" style="width: 65%"></view>
              <view class="cmp-bar warm" style="width: 80%"></view>
              <view class="cmp-bar cool" style="width: 63%"></view>
            </view>
          </view>
          <view class="cmp-btn">开始运动</view>
          <view class="cmp-btn ghost">记录饮食</view>
        </view>
      </view>
      <text class="cmp-hint">点任意一格即选中它；下方「当前参数」区可继续调玻璃</text>
    </view>

    <!-- 参数 -->
    <view class="panel">
      <view class="row">
        <text class="k">模糊 blur</text>
        <slider class="s" :value="blur" :min="0" :max="40" :step="1" activeColor="#2bd45c" @changing="blur = $event.detail.value" @change="blur = $event.detail.value" />
        <text class="v">{{ blur }}rpx</text>
      </view>
      <view class="row">
        <text class="k">饱和 saturate</text>
        <slider class="s" :value="satPct" :min="100" :max="250" :step="5" activeColor="#2bd45c" @changing="satPct = $event.detail.value" @change="satPct = $event.detail.value" />
        <text class="v">{{ (satPct / 100).toFixed(2) }}</text>
      </view>
      <view class="row">
        <text class="k">透明度</text>
        <slider class="s" :value="alphaPct" :min="20" :max="95" :step="1" activeColor="#2bd45c" @changing="alphaPct = $event.detail.value" @change="alphaPct = $event.detail.value" />
        <text class="v">{{ (alphaPct / 100).toFixed(2) }}</text>
      </view>
      <view class="row">
        <text class="k">无模糊（模拟老 WebView 降级）</text>
        <switch :checked="noBlur" color="#2bd45c" @change="noBlur = $event.detail.value" />
      </view>
      <text class="cur">当前参数：模糊 {{ blur }}rpx · 饱和 {{ (satPct / 100).toFixed(2) }} · 透明 {{ (alphaPct / 100).toFixed(2) }}{{ noBlur ? ' · 已关闭模糊' : '' }}</text>
    </view>

    <!-- 背景：玻璃要有东西可透才看得出效果 -->
    <view class="stage">
      <view class="grid"></view>
      <view class="stage-bg">
        <text class="stage-bg-t">背景内容（用来检验玻璃）</text>
        <text class="stage-bg-l">今天走了 5,200 步 · 消耗 240 kcal · 喝了 5 杯水</text>
        <text class="stage-bg-l">如果玻璃生效，这行字在玻璃后面会变模糊</text>
        <text class="stage-bg-l">对比：没有玻璃的地方，这行字是清楚的</text>
      </view>

      <view class="demo">
        <text class="demo-t">① tabBar（强档，真模糊）</text>
        <view class="fake-tabbar glass glass--strong">
          <view class="ft-item" :class="{ on: tab === 0 }" @click="tab = 0">
            <view class="ft-glow" v-if="tab === 0"></view>
            <image class="ft-ico" :src="tab === 0 ? '/static/tabbar/health-active.png' : '/static/tabbar/health.png'" mode="aspectFit" />
            <text class="ft-txt">健康</text>
          </view>
          <view class="ft-item" :class="{ on: tab === 1 }" @click="tab = 1">
            <view class="ft-glow" v-if="tab === 1"></view>
            <image class="ft-ico" :src="tab === 1 ? '/static/tabbar/sport-active.png' : '/static/tabbar/sport.png'" mode="aspectFit" />
            <text class="ft-txt">运动</text>
          </view>
          <view class="ft-item" :class="{ on: tab === 2 }" @click="tab = 2">
            <view class="ft-glow" v-if="tab === 2"></view>
            <image class="ft-ico" :src="tab === 2 ? '/static/tabbar/mine-active.png' : '/static/tabbar/mine.png'" mode="aspectFit" />
            <text class="ft-txt">我的</text>
          </view>
        </view>
      </view>

      <view class="demo">
        <text class="demo-t">② 浮层（强档，页面底部面板）</text>
        <view class="fake-sheet glass glass--strong">
          <text class="fs-t">喝水设置</text>
          <text class="fs-l">杯子容量</text>
          <view class="fs-chips">
            <text class="fs-chip">200 ml</text>
            <text class="fs-chip on">250 ml</text>
            <text class="fs-chip">300 ml</text>
          </view>
          <view class="fs-actions">
            <text class="fs-btn">取消</text>
            <text class="fs-btn primary">保存</text>
          </view>
        </view>
      </view>

      <view class="demo">
        <text class="demo-t">③ 普通玻璃卡（弱档，真模糊）</text>
        <view class="glass fake-card">
          <text class="fc-t">今日步数</text>
          <text class="fc-n">5200 / 8000</text>
        </view>
      </view>

      <view class="demo">
        <text class="demo-t">④ 卡片变体（glass-card：只半透明 + 高光，不求模糊）</text>
        <view class="glass-card fake-card">
          <text class="fc-t">健康减脂</text>
          <text class="fc-n">75 → 70 kg</text>
        </view>
      </view>

      <view class="demo">
        <text class="demo-t">⑤ 主按钮（按住不放看扫光）</text>
        <view class="fake-btn glass glass-press">
          <text class="fb-t">开始运动</text>
        </view>
        <view class="fake-btn ghost glass glass-press">
          <text class="fb-t ghost-t">记录饮食</text>
        </view>
      </view>

      <view class="demo">
        <text class="demo-t">⑥ 对比：同位置不玻璃（实色卡片）</text>
        <view class="solid-card">
          <text class="fc-t">实色对照</text>
          <text class="fc-n">没有玻璃，只作参照</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { themeMixin, THEME_OPTIONS, setThemeMode } from '@/utils/theme.js'
import { PALETTES, paletteVars, auditPalette } from '@/utils/palette-presets.js'

export default {
  mixins: [themeMixin],
  data() {
    return {
      blur: 22,
      satPct: 160,
      alphaPct: 80,
      noBlur: false,
      tab: 0,
      themeOptions: THEME_OPTIONS,
      paletteKey: 'mint',
      paletteOptions: [
        { key: 'mint', label: '薄荷活力', dot: PALETTES.mint.light['--accent'] },
        { key: 'lime', label: '青柠冲刺', dot: PALETTES.lime.light['--accent'] },
        { key: 'glacier', label: '冰川蓝', dot: PALETTES.glacier.light['--accent'] },
        { key: 'onyx', label: '曜岩黑金', dot: PALETTES.onyx.light['--accent'] },
        { key: 'coral', label: '活力珊瑚', dot: PALETTES.coral.light['--accent'] },
        { key: 'aurora', label: '极光紫', dot: PALETTES.aurora.light['--accent'] },
      ],
    }
  },
  computed: {
    /** 当前方案的对比度自检（有不合格项会在顶部提示） */
    auditProblems() {
      return auditPalette(this.paletteKey)
    },
    /** 把参数写进 CSS 变量：所有玻璃类都读 var(--glass-*)，所以一处改动全场生效 */
    rootVars() {
      const a = (this.alphaPct / 100).toFixed(2)
      const dark = this.themeClass === 't-dark'
      // 强档色：暗色冷灰 / 亮色白；弱档在此基础上再透明一点
      const strong = dark ? `rgba(22,27,33,${a})` : `rgba(255,255,255,${a})`
      const weakA = Math.max(0.20, (this.alphaPct - 20) / 100).toFixed(2)
      const weak = dark ? `rgba(32,38,46,${weakA})` : `rgba(255,255,255,${weakA})`
      const vars = {
        '--glass-blur': this.blur + 'rpx',
        '--glass-saturate': (this.satPct / 100).toFixed(2),
        '--glass-bg': weak,
        '--glass-bg-strong': strong,
        // 配色方案：整套变量铺到根节点，覆盖主题类自带的取值
        ...paletteVars(this.paletteKey, this.themeClass === 't-dark' ? 'dark' : 'light'),
      }
      // 模拟降级：直接禁掉 backdrop-filter（@supports 分支在支持的环境里不会自己走到）
      vars.backdropFilter = this.noBlur ? 'none' : ''
      vars.webkitBackdropFilter = this.noBlur ? 'none' : ''
      return vars
    },
  },
  methods: {
    /**
     * 并排对比里每一格铺自己的配色变量（互不干扰，所以能一屏看全六套）。
     * ⚠️ 必须放 methods 而不是 computed：computed 的 getter 不能带参数，
     * Vue 初始化时会以内部对象调用它，PALETTES[key] 直接抛
     * "Cannot convert object to primitive value"（实测踩到）。
     */
    miniVars(key) {
      return paletteVars(String(key), this.themeClass === 't-dark' ? 'dark' : 'light')
    },
    pickTheme(v) {
      setThemeMode(v)
    },
  },
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  padding: calc(var(--status-bar-height) + 20rpx) 24rpx 60rpx;
  background: $bg-page;
}

.hd { display: flex; flex-direction: column; gap: 6rpx; margin-bottom: 20rpx; }
.hd-t { font-size: 34rpx; font-weight: 700; color: $text-main; }
.hd-s { font-size: 22rpx; color: $text-muted; }

.seg { display: flex; gap: 12rpx; margin-bottom: 18rpx; }
.palette-seg { margin-bottom: 10rpx; }
.sw { display: inline-block; width: 18rpx; height: 18rpx; border-radius: 9rpx; margin-right: 8rpx; vertical-align: middle; }
.audit-ok { display: block; font-size: 21rpx; color: var(--accent-text); margin-bottom: 12rpx; }
.audit-warn { display: block; font-size: 21rpx; color: var(--danger-text, #c62828); margin-bottom: 12rpx; line-height: 1.5; }
.seg-i {
  flex: 1;
  text-align: center;
  padding: 14rpx 0;
  font-size: 24rpx;
  color: $text-secondary;
  background: $bg-card;
  border: 1rpx solid $border-subtle;
  border-radius: 999rpx;
  &.on { color: $on-accent; background: $brand-primary; border-color: $brand-primary; font-weight: 600; }
}

/* ===== 六套并排对比 ===== */
.cmp-wrap { margin-bottom: 20rpx; }
.cmp-title { display: block; font-size: 24rpx; font-weight: 600; color: $text-main; margin-bottom: 12rpx; }
.cmp-grid { display: flex; flex-wrap: wrap; gap: 12rpx; }
.cmp-cell {
  width: calc(50% - 6rpx);
  box-sizing: border-box;
  padding: 14rpx;
  border-radius: 20rpx;
  background: var(--bg-page);
  border: 2rpx solid transparent;
  /* 每格内部都用它自己的 --bg-card 等令牌，所以一屏里能看出六种底色 */
}
.cmp-cell.on { border-color: var(--accent); }
.cmp-head { display: flex; align-items: center; margin-bottom: 10rpx; }
.cmp-dot { width: 16rpx; height: 16rpx; border-radius: 8rpx; margin-right: 8rpx; }
.cmp-name { font-size: 22rpx; font-weight: 600; color: var(--text-1); }
.cmp-card {
  padding: 12rpx;
  border-radius: 14rpx;
  background: var(--bg-card);
  border: 1rpx solid var(--line);
  margin-bottom: 10rpx;
}
.cmp-num { font-size: 32rpx; font-weight: 800; color: var(--text-1); }
.cmp-unit { font-size: 20rpx; color: var(--text-3); margin-left: 6rpx; }
.cmp-bars { margin-top: 8rpx; }
.cmp-bar { height: 10rpx; border-radius: 5rpx; background: var(--accent-graphic); box-shadow: inset 0 0 0 1rpx var(--accent-graphic-edge); margin-bottom: 5rpx; }
.cmp-bar.warm { background: var(--warm-graphic); box-shadow: inset 0 0 0 1rpx var(--warm-graphic-edge); }
.cmp-bar.cool { background: var(--cool-graphic); box-shadow: inset 0 0 0 1rpx var(--cool-graphic-edge); }
.cmp-btn {
  padding: 12rpx 0;
  text-align: center;
  font-size: 22rpx;
  font-weight: 700;
  color: var(--on-accent);
  background: var(--accent);
  border-radius: 999rpx;
  margin-bottom: 8rpx;
}
.cmp-btn.ghost {
  color: var(--text-1);
  background: transparent;
  border: 1rpx solid var(--line-strong);
  font-weight: 600;
}
.cmp-hint { display: block; margin-top: 10rpx; font-size: 20rpx; color: $text-muted; }

.panel {
  background: $bg-card;
  border: 1rpx solid $border-subtle;
  border-radius: 24rpx;
  padding: 20rpx 22rpx;
  margin-bottom: 20rpx;
}
.row { display: flex; align-items: center; gap: 12rpx; padding: 10rpx 0; }
.k { width: 220rpx; font-size: 23rpx; color: $text-secondary; }
.s { flex: 1; }
.v { width: 110rpx; text-align: right; font-size: 22rpx; color: $text-main; font-variant-numeric: tabular-nums; }
.cur { display: block; margin-top: 10rpx; font-size: 21rpx; color: $accent-text; line-height: 1.5; }

/* 舞台：彩色斑块 + 网格，让"模糊"有东西可糊 */
.stage {
  position: relative;
  border-radius: 24rpx;
  overflow: hidden;
  padding: 20rpx;
  background: $bg-page;
  min-height: 900rpx;
}




.grid {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(rgba(127, 127, 127, 0.16) 1rpx, rgba(127, 127, 127, 0) 1rpx),
    linear-gradient(90deg, rgba(127, 127, 127, 0.16) 1rpx, rgba(127, 127, 127, 0) 1rpx);
  background-size: 60rpx 60rpx;
}
.stage-bg { position: absolute; left: 24rpx; right: 24rpx; top: 60rpx; padding: 20rpx; background: var(--bg-card); border-radius: 16rpx; border: 1rpx solid var(--line); }
.stage-bg-t { display: block; font-size: 26rpx; font-weight: 700; color: $text-main; margin-bottom: 10rpx; }
.stage-bg-l { display: block; font-size: 23rpx; color: $text-secondary; line-height: 1.8; }
.stage-t { position: relative; display: block; text-align: center; font-size: 20rpx; color: $text-muted; margin-bottom: 10rpx; }

.demo { position: relative; margin-top: 26rpx; }
.demo-t { display: block; font-size: 22rpx; color: $text-secondary; margin-bottom: 10rpx; }

/* ① tabBar 复刻（几何与真实组件一致，只少路由） */
.fake-tabbar {
  height: 112rpx;
  display: flex;
  align-items: center;
  --glass-radius: 999rpx;
  border-radius: 999rpx;
}
.ft-item {
  position: relative;
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
}
.ft-ico { width: 40rpx; height: 40rpx; }
.ft-txt { font-size: 22rpx; line-height: 1; color: $text-muted; }
.ft-item.on .ft-txt { color: $accent-text; font-weight: 600; }
.ft-glow {
  position: absolute;
  width: 76rpx;
  height: 76rpx;
  border-radius: 50%;
  background: var(--accent-soft-2);
  box-shadow: 0 0 24rpx var(--accent-soft-2), inset 0 1rpx 0 var(--glass-highlight);
  pointer-events: none;
}

/* ② 浮层复刻 */
.fake-sheet {
  --glass-radius: 32rpx;
  border-radius: 32rpx;
  padding: 24rpx 22rpx;
}
.fs-t { display: block; font-size: 30rpx; font-weight: 700; color: $text-main; margin-bottom: 12rpx; }
.fs-l { display: block; font-size: 22rpx; color: $text-secondary; margin-bottom: 10rpx; }
.fs-chips { display: flex; gap: 12rpx; }
.fs-chip {
  padding: 12rpx 20rpx;
  font-size: 23rpx;
  color: $text-main;
  background: $bg-card;
  border: 1rpx solid $border-subtle;
  border-radius: 999rpx;
  &.on { color: $accent-text; border-color: $accent-text; font-weight: 600; }
}
.fs-actions { display: flex; gap: 16rpx; margin-top: 20rpx; }
.fs-btn {
  flex: 1;
  text-align: center;
  padding: 16rpx 0;
  font-size: 26rpx;
  color: $text-main;
  background: $bg-card;
  border: 1rpx solid $border-subtle;
  border-radius: 16rpx;
  &.primary { color: $on-accent; background: $brand-primary; border-color: $brand-primary; }
}

/* ③④ 卡片 */
.fake-card { padding: 22rpx; }
.fc-t { display: block; font-size: 24rpx; color: $text-secondary; }
.fc-n { display: block; margin-top: 8rpx; font-size: 34rpx; font-weight: 700; color: $text-main; }

/* ⑤ 按钮 */
.fake-btn {
  --glass-radius: 999rpx;
  border-radius: 999rpx;
  margin-top: 14rpx;
  padding: 26rpx 0;
  text-align: center;
}
.fb-t { font-size: 30rpx; font-weight: 700; color: $on-accent; }
.fake-btn { background-color: $brand-primary; }
.fake-btn.ghost { background-color: transparent; }
.ghost-t { color: $text-main; }

/* ⑥ 实色对照 */
.solid-card {
  padding: 22rpx;
  border-radius: 28rpx;
  background: $bg-card;
  border: 1rpx solid $border-subtle;
}
</style>
