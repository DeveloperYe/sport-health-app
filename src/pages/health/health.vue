<template>
  <view
    class="page"
    :class="themeClass"
    :style="paletteStyle"
    @touchstart="onSwipeStart"
    @touchend="onSwipeEnd"
  >
    <!-- 首次进入：一次性把权限配齐 -->
    <permissions-gate />

    <!-- 顶部问候 -->
    <view class="hello">
      <text class="hello-main">{{ greeting }}</text>
      <text class="hello-sub">{{ dateText }}</text>
    </view>

    <!-- ===== 三个同心圆环：步数 / 热量消耗 / 饮水 ===== -->
    <view class="ring-card" @click="onRingClick">
      <view
        class="ring-box"
        :data-sel="selRing"
        :data-ring-size="ringSize"
        @touchstart="onRingTouch"
        @touchmove="onRingTouch"
        @touchend="onRingTouchEnd"
        @touchcancel="onRingTouchEnd"
      >
        <!-- 用 CSS conic-gradient + mask 画环：不用 canvas。
             uni.createCanvasContext 在 H5 上会静默失败（实测画布像素为 0，环画不出来），
             而 conic-gradient 在 Chromium 内核 WebView 里稳定可用。 -->
        <!-- 选中环的光晕层：**不能用 mask**（外发光会被 mask 裁掉），
             所以单独一层用 border 画环带，box-shadow 画外发光 -->
        <view
          class="ring-halo"
          :class="{ on: focusRing === ring.key }"
          v-for="ring in rings"
          :key="'h' + ring.key"
          :style="ring.haloStyle"
        ></view>
        <!-- 轨道层：单独一层（端帽要夹在轨道与弧之间） -->
        <view class="ring-track" v-for="ring in rings" :key="'t' + ring.key" :style="ring.trackStyle"></view>
        <!-- 弧两端的圆头：整圆，画在轨道之上、弧之下 —— 压在弧上的那一半被弧盖住，
             露出来的正好是伸出弧外的半圆（不用 clip-path，也没有接缝细线） -->
        <view class="ring-cap" :class="{ active: focusRing && cap.key.startsWith(focusRing) }" v-for="cap in ringCaps" :key="cap.key" :style="cap.style"></view>
        <view class="ring-layer" :class="{ active: focusRing === ring.key }" v-for="ring in rings" :key="ring.key" :style="ring.style"></view>
        <view class="ring-center">
          <text class="ring-center-num">{{ centerValue }}</text>
          <text class="ring-center-unit">{{ centerUnit }}</text>
          <text class="ring-center-label">{{ centerLabel }}</text>
        </view>
      </view>

      <!-- 图例：环的颜色 → 指标达成 -->
      <view class="legend">
        <view class="legend-item">
          <view class="dot steps"></view>
          <view class="legend-main">
            <text class="legend-label">今日步数</text>
            <text class="legend-value">{{ steps }}<text class="legend-goal"> / {{ stepGoal }}</text></text>
          </view>
          <text class="legend-pct">{{ pct(steps, stepGoal) }}%</text>
        </view>
        <view class="legend-item">
          <view class="dot calorie"></view>
          <view class="legend-main">
            <text class="legend-label">热量消耗（运动）</text>
            <text class="legend-value">{{ exercise }}<text class="legend-goal"> / {{ calorieGoal }}</text></text>
          </view>
          <text class="legend-pct">{{ pct(exercise, calorieGoal) }}%</text>
        </view>
        <view class="legend-item">
          <view class="dot water"></view>
          <view class="legend-main">
            <text class="legend-label">今日饮水</text>
            <text class="legend-value">{{ water }}<text class="legend-goal"> / {{ waterGoal }} 杯</text></text>
          </view>
          <text class="legend-pct">{{ pct(water, waterGoal) }}%</text>
        </view>
      </view>
    </view>

    <!-- ===== 板块：近 7 天数据看板（三环口径：步数 / 消耗 / 饮水） ===== -->
    <view class="card">
      <view class="card-head">
        <text class="card-title">近 7 天数据</text>
        <text class="card-tag">{{ weekBoard ? weekBoard.recordedDays : 0 }} / 7 天有记录</text>
      </view>

      <template v-if="weekBoard && !weekBoard.allEmpty">
        <!-- 三序列共用一张图：横轴 7 天，每天 3 根细柱；高度 = 占各自目标的百分比（单位不同不能直接比高度） -->
        <view class="wb-legend">
          <view class="wb-lg" v-for="s in weekBoard.series" :key="s.key" :class="'wb-' + s.key">
            <view class="wb-dot"></view>
            <text class="wb-lg-k">{{ s.label }}</text>
            <text class="wb-lg-v">{{ s.avgText }}</text>
          </view>
        </view>

        <view class="wb-chart">
          <view class="wb-group" v-for="(grp, i) in weekBoard.groups" :key="i">
            <view class="wb-bwrap">
              <view
                class="wb-b"
                v-for="bar in grp.bars"
                :key="bar.key"
                :class="['wb-b-' + bar.key, { empty: bar.empty }]"
                :style="{ height: bar.pct + '%' }"
              ></view>
            </view>
            <text class="wb-x">{{ grp.label }}</text>
          </view>
        </view>
        <view class="wb-legend-note">
          <text class="wb-note">虚线 = 目标线（100%），对三根柱都成立</text>
        </view>
        <text class="card-hint">柱高是「占各自目标的百分比」；没记录的那天不画柱、也不计入日均。</text>
      </template>
      <text class="card-hint" v-else>最近 7 天还没有记录：走几步、记一次运动或喝一杯水就会出现在这里。</text>
    </view>


    <!-- ===== 板块：热量管理（体重 + 体重趋势 + 近 7 天缺口 三卡合并；紧邻下面的喝水打卡） ===== -->
    <view class="card heat-card">
      <view class="card-head">
        <text class="card-title">热量管理</text>
      <text class="card-tag" v-if="gap7 !== null">近 7 天日均 {{ gap7 > 0 ? '+' : '' }}{{ gap7 }} kcal</text>
      </view>

      <view class="sec-head first">
        <text class="sec-title">体重</text>
      </view>
      <view class="fat-row">
        <view class="fat-cell">
          <text class="fat-num">{{ weight || '—' }}</text>
          <text class="fat-label">当前体重 kg</text>
        </view>
        <text class="fat-arrow">→</text>
        <view class="fat-cell">
          <text class="fat-num goal">{{ goalWeight || '—' }}</text>
          <text class="fat-label">目标体重 kg</text>
        </view>
        <view class="fat-cell">
          <text class="fat-num">{{ bmi || '—' }}</text>
          <text class="fat-label">BMI{{ bmiTag }}</text>
        </view>
      </view>

      <view class="gap-strip">
        <text class="gap-k">今日热量缺口</text>
        <text class="gap-v" :class="{ over: todayGap > 0 }">{{ todayGapText }}</text>
      </view>

      <!-- 卡片内直接记体重，不用跳页 -->
      <view class="weigh-row">
        <input
          class="wi-input"
          type="digit"
          v-model="weightInput"
          placeholder="今天的体重（kg）"
          placeholder-class="wi-ph"
        />
        <view class="wi-btn glass-btn" @click="saveWeight">记下</view>
      </view>


      <view class="sec-head">
        <text class="sec-title">体重趋势</text>
      <text class="sec-tag" v-if="weightMeta.last">{{ weightMeta.last }} kg</text>
      </view>

      <!-- 体重趋势（近 30 天）：纯 CSS 折线，避免 canvas 在 WebView 上的坑 -->
      <view class="trend">
        <view class="trend-head">
          <!-- 标题由小节标题承担，这里只留区间 -->
          <text class="trend-tag" v-if="weightLog.length > 1">{{ minWeight }} – {{ maxWeight }} kg</text>
        </view>
        <view class="trend-box">
          <template v-if="chart.ok">
            <view
              class="trend-seg"
              v-for="(s, i) in chart.segments"
              :key="'s' + i"
              :style="{ left: s.x + 'px', top: s.y + 'px', width: s.len + 'px', transform: 'rotate(' + s.angle + 'deg)' }"
            ></view>
            <view
              class="trend-dot"
              v-for="(p, i) in chart.points"
              :key="'d' + i"
              :style="{ left: p.x + 'px', top: p.y + 'px' }"
            ></view>
          </template>
          <text class="trend-empty" v-else>{{ trendEmptyText }}</text>
        </view>
      </view>

      <!-- 体重管理：最近一次 / 趋势 / 按趋势预测 / 空态（原「我的」页那四项搬过来，录入与折线上面已有） -->
      <view class="wm-row" v-if="weightMeta.last">
        <text class="wm-k">最近一次</text>
        <text class="wm-v">{{ weightMeta.last }} kg · {{ weightMeta.lastDateLabel }}</text>
      </view>
      <view class="wm-row" v-if="weightMeta.slopeText">
        <text class="wm-k">趋势</text>
        <text class="wm-v">{{ weightMeta.slopeText }}</text>
      </view>
      <view class="wm-row" v-if="weightMeta.forecastText">
        <text class="wm-k">按当前趋势</text>
        <text class="wm-v">{{ weightMeta.forecastText }}</text>
      </view>
      <text class="card-hint" v-if="!weightMeta.count">还没有体重记录；建议每周固定时间称一次，趋势才准。</text>

      <!-- 删除某个历史记录：removeWeight 之前是死接口，这里接上 -->
      <view class="wl-list" v-if="weightRecent.length">
        <view class="wl-item" v-for="w in weightRecent" :key="w.date">
          <text class="wl-date">{{ w.label }}</text>
          <text class="wl-kg">{{ w.kg }} kg</text>
          <text class="wl-del" @click="delWeight(w.date)">删除</text>
        </view>
      </view>

      <!-- 目标进度 -->
      <view class="goal-bar" v-if="goalProgress !== null">
        <view class="goal-bar-head">
          <text class="goal-bar-k">{{ goalDeltaText }}</text>
          <text class="goal-bar-v">{{ goalProgress }}%</text>
        </view>
        <view class="goal-track">
          <view class="goal-fill" :style="{ width: goalProgress + '%' }"></view>
        </view>
      </view>


      <template v-if="weekBars.length">
        <view class="sec-head">
          <text class="sec-title">近 7 天缺口</text>
        <text class="sec-tag">{{ weekCutDays }} 天有缺口</text>
        </view>
        <view class="weekg-bars">
          <view class="weekg-col" v-for="b in weekBars" :key="b.date">
            <view class="weekg-bar" :class="b.neg ? 'neg' : 'pos'" :style="{ height: b.h + 'rpx' }"></view>
            <text class="weekg-day">{{ b.label }}</text>
          </view>
        </view>
        <text class="card-hint">缺口 = 摄入 −（基础消耗 + 运动消耗）。</text>
        <view class="card-actions">
          <view class="mini-btn primary glass-btn" @click="goDiet">记录饮食</view>
          <view class="mini-btn ghost glass-btn-ghost" @click="goProfile">完善身体信息</view>
        </view>
      </template>
    </view>

    <!-- ===== 板块二：喝水打卡（科学饮水：容量 / 时段 / 间隔 / 冷却） ===== -->
    <view class="card">
      <view class="card-head">
        <text class="card-title">喝水打卡</text>
        <view class="wt-gear" @click="openWaterSet">
          <text class="wt-gear-ico">⚙</text>
          <text class="wt-gear-txt">设置</text>
        </view>
      </view>

      <view class="wt-nums">
        <text class="wt-big">{{ water }}</text>
        <text class="wt-of">/ {{ waterGoal }} 杯</text>
        <text class="wt-ml">{{ waterMl }} / {{ waterGoalMl }} ml</text>
      </view>
      <view class="wt-bar">
        <view class="wt-bar-in" :style="{ width: waterPct + '%' }"></view>
      </view>

      <view class="wt-actions">
        <view class="wt-btn glass-btn" :class="{ cooling: cooling }" @click="drinkWater">
          <text class="wt-btn-main">{{ cooling ? cdText : '喝水' }}</text>
          <text class="wt-btn-sub">{{ cooling ? '冷却中' : '+' + plan.cupMl + ' ml' }}</text>
        </view>
        <view class="wt-side">
          <text class="wt-side-main">{{ nextCupText }}</text>
          <text class="wt-side-sub">{{ planText }}</text>
        </view>
      </view>

      <text class="card-hint">{{ waterHint }}</text>
    </view>

    <!-- 喝水设置浮层 -->
    <view class="mask" v-if="showWaterSet" @click="closeWaterSet">
      <view class="wt-sheet glass glass--strong" @click.stop>
        <text class="wt-sheet-title">喝水设置</text>

        <text class="wt-label">杯子容量</text>
        <view class="wt-chips">
          <view
            v-for="v in cupOptions"
            :key="v"
            class="wt-chip"
            :class="{ on: Number(cupSel) === v && !cupCustomOn }"
            @click="pickCup(v)"
          >{{ v }} ml</view>
          <view class="wt-chip" :class="{ on: cupCustomOn }" @click="cupCustomOn = true">自定义</view>
        </view>
        <input
          v-if="cupCustomOn"
          class="wt-inp"
          type="number"
          v-model="cupCustom"
          placeholder="150 – 500 ml"
          placeholder-class="ph"
        />

        <text class="wt-label">喝水时段</text>
        <view class="wt-times">
          <picker mode="time" :value="setStart" @change="onStartPick">
            <view class="wt-time">{{ setStart }}</view>
          </picker>
          <text class="wt-dash">—</text>
          <picker mode="time" :value="setEnd" @change="onEndPick">
            <view class="wt-time">{{ setEnd }}</view>
          </picker>
        </view>

        <view class="wt-calc">
          <text class="wt-calc-line">体重 {{ bodyForPlan.weight || 60 }} kg × 30 ml = {{ preview.byWeight }} ml</text>
          <text class="wt-calc-line">指南基准（{{ bodyForPlan.sex === 'female' ? '女 1500' : '男 1700' }} ml）取较大者 → {{ preview.base }} ml</text>
          <text class="wt-calc-line" v-if="preview.bonus > 0">今日运动 {{ exerciseMin }} 分钟，额外 +{{ preview.bonus }} ml</text>
          <text class="wt-calc-line strong">每日目标 {{ previewPlan.goalMl }} ml ÷ 每杯 {{ previewPlan.cupMl }} ml = {{ previewPlan.cups }} 杯</text>
          <text class="wt-calc-line">喝完一杯要等 {{ previewPlan.intervalMin }} 分钟才能喝下一杯</text>
          <text class="wt-calc-line sub" v-if="preview.capped">已按单日 4000 ml 封顶（过量饮水有低钠风险）</text>
        </view>

        <!-- 喝水提醒：独立一段，放在底部按钮行之上。
             之前它被写进 .wt-sheet-actions（一个 flex 行），结果和 取消/保存 挤在同一行重叠。 -->
        <view class="wt-remind">
          <view class="wt-remind-row" @click="toggleReminder">
            <text class="wt-remind-k">喝水提醒</text>
            <view class="wt-switch" :class="{ on: reminderOn }"><view class="wt-switch-dot"></view></view>
          </view>
          <text class="wt-remind-hint">{{ reminderHint }}</text>
          <view class="wt-remind-test" @click="testWaterNotification">发送测试通知</view>
        </view>

        <view class="wt-sheet-actions">
          <view class="mini-btn ghost glass-btn-ghost" @click="closeWaterSet">取消</view>
          <view class="mini-btn primary glass-btn" @click="saveWaterSet">保存</view>
        </view>
      </view>
    </view>

    <splash-overlay v-if="splashOn" @done="splashOn = false" />

    <!-- 首次安装校准：系统计步只给"开机累计"，让用户报一次今日步数就能对齐 -->
    <view class="calib-mask" v-if="showCalib" @click="skipCalib">
      <view class="calib-card" @click.stop>
        <text class="calib-title">校准今日步数</text>
        <text class="calib-desc">系统计步器只记录"开机以来的总步数"，不会告诉我们今天从哪开始。{{ '\n' }}请看一下手机自带的计步/健康 App 显示的**今日步数**，填进来我们就能对齐。</text>
        <input class="calib-inp" type="number" v-model="calibText" placeholder="例如 3500" placeholder-class="ph" />
        <text class="calib-msg" v-if="calibMsg">{{ calibMsg }}</text>
        <view class="calib-actions">
          <view class="calib-btn ghost" @click="skipCalib">以后再说</view>
          <view class="calib-btn primary" @click="confirmCalib">{{ calibBusy ? '读取中…' : '校准' }}</view>
        </view>
      </view>
    </view>
    <app-feedback />

    <app-tabbar current="health" />  </view>
</template>

<script>
import AppTabbar from '@/components/app-tabbar.vue'
import SplashOverlay from '@/components/splash-overlay.vue'
import { shouldShowSplash } from '@/utils/splash.js'
import { ringGeometryOf, capCenters, pickRingByPoint, activeRingGeometry } from '@/utils/ring-geometry.js'
import { PALETTES } from '@/utils/palette-presets.js'
import PermissionsGate from '@/components/permissions-gate.vue'
import { getTodayData, getTargets } from '@/utils/storage.js'
import { getTodaySteps } from '@/utils/health.js'
import { nativeCalibrate, nativeStepsAvailable, nativeBranches, nativeStepsEnsure, nativeForceRefresh } from '@/utils/native-steps.js'

/** 是否已拿到「身体活动 / 运动健康」权限（Android 10+ 是运行时权限） */
function hasActivityPermission() {
  try {
    // #ifdef APP-PLUS
    if (typeof plus === 'undefined' || !plus.android) return false
    const main = plus.android.runtimeMainActivity()
    if (!main) return false
    const code = Number(plus.android.invoke(main, 'checkSelfPermission', 'android.permission.ACTIVITY_RECOGNITION'))
    return code === 0
    // #endif
  } catch (e) {
    return false
  }
  // #ifndef APP-PLUS
  return false
  // #endif
}
import { getWater, setWater } from '@/utils/diet-store.js'
import { getReminderCfg, setReminderCfg, startWaterReminder, stopWaterReminder, ensureNotificationReady, sendTestNotification } from '@/utils/water-reminder.js'
import { getBody, getGoals, saveGoals, today, getWeightLog, upsertWeight, saveBody } from '@/utils/body-store.js'
import { dayCalories, recentAverages } from '@/utils/day-summary.js'
import { buildWeekBoard } from '@/utils/week-board.js'
import { getDailyByDate } from '@/utils/storage.js'
import { calcWeightSlope, forecastDaysToGoal } from '@/utils/body-calc.js'
import { removeWeight } from '@/utils/body-store.js'
import { calcBMI, bmiLabel } from '@/utils/body-calc.js'
import {
  getWaterPrefs,
  saveWaterPrefs,
  drinkOneCup,
  getLastCupAt,
  setCupsOf,
} from '@/utils/water-store.js'
import {
  waterPlan,
  waterTargetMl,
  cooldownLeftMs,
  formatLeft,
  nextCupAt,
  inDrinkWindow,
  hhmm,
} from '@/utils/water-plan.js'

export default {
  components: { SplashOverlay, AppTabbar, PermissionsGate },
  data() {
    return {
      navKey: 'health',
      showCalib: false, // 首次安装的步数校准框
      calibBusy: false,
      calibMsg: '',
      calibText: '',
      splashOn: shouldShowSplash(),
      ringSize: 0,
      // 手指正落在哪个环上（null = 没碰 / 落在空隙）—— 中心显示跟随它
      // activeRing：手指**正在**碰的环（拖动跟随时临时用）
      // selRing：点击**选中**的环（保持，直到点别处或再点一次）
      activeRing: null,
      selRing: null,
      // 端帽直径 = 环带宽度 + 本值（px）。0 = 与环带齐平（390px 屏上 17px）；2 = 更饱满（19px）
      ringCapBoost: 0,
      retry: 0,
      dateText: '',
      greeting: '你好',
      // 三项指标
      steps: 0,
      stepGoal: 8000,
      exercise: 0,
      calorieGoal: 300,
      water: 0,
      waterGoal: 8,
      // ===== 科学饮水 =====
      plan: { cupMl: 250, cups: 8, goalMl: 2000, intervalMin: 105, startHour: 8, endHour: 22 },
      exerciseMin: 0,
      cdLeft: 0, // 冷却剩余毫秒
      cdTimer: null,
      // 设置浮层
      showWaterSet: false,
      cupOptions: [200, 250, 300, 350, 400],
      cupSel: 250,
      cupCustom: '',
      cupCustomOn: false,
      setStart: '08:00',
      setEnd: '22:00',
      bodyForPlan: { weight: '', sex: 'male' }, // 设置面板算目标用
      // 中心数字
      burned: 0,
      // 减脂板块
      weight: '',
      goalWeight: '',
      bmi: 0,
      bmiTag: '',
      todayGap: 0,
      hasIntake: false,
      gap7: null,
      // 减脂板块：体重趋势 / 目标进度 / 近 7 天缺口
      weightLog: [],
      // 近 7 天看板（三环口径）与体重历史（可删）
      weekBoard: null,
      reminderOn: false,
      goalsWeight: 0,
      weightInput: '',
      weekDays: [],
      chartW: 0,
      chartH: 0,
      timer: null,
    }
  },
  computed: {
    waterMl() {
      return Math.round(this.water * this.plan.cupMl)
    },
    /** 目标 ml：按 杯数 × 每杯容量 显示，和左边「N / M 杯」自洽 */
    waterGoalMl() {
      return Math.round((Number(this.plan.cups) || 0) * (Number(this.plan.cupMl) || 250))
    },
    /** 今日完成度（封顶 100%，喝超了进度条也不溢出） */
    waterPct() {
      const goal = Number(this.plan.cups) || 0
      if (!goal) return 0
      return Math.min(100, Math.round((this.water / goal) * 100))
    },
    /** 冷却中 = 还没到下一杯的时间 */
    cooling() {
      return this.cdLeft > 0
    },
    cdText() {
      return formatLeft(this.cdLeft)
    },
    nextCupText() {
      if (this.water >= this.waterGoal) return '今天已喝满 🎉'
      if (this.cooling) {
        const at = nextCupAt(getLastCupAt(today()), this.plan.intervalMin)
        return '下一杯 ' + hhmm(at) + ' 开启'
      }
      return '现在可以喝一杯'
    },
    planText() {
      const p = this.plan
      return p.startHour + ':00–' + p.endHour + ':00 · 每 ' + p.intervalMin + ' 分钟一杯 · 共 ' + p.cups + ' 杯'
    },
    waterHint() {
      if (this.water >= this.waterGoal) return '今天的目标完成了，别硬撑着多喝。'
      const inWin = inDrinkWindow(new Date(), this.plan.startHour, this.plan.endHour)
      if (!inWin) {
        return '当前不在饮水时段（' + this.plan.startHour + ':00–' + this.plan.endHour + ':00），想补一杯也可以。'
      }
      return '按体重 ' + (this.bodyForPlan.weight || 60) + ' kg 算出需 ' + this.plan.goalMl + ' ml，凑整为 ' + this.plan.cups + ' 杯 × ' + this.plan.cupMl + ' ml。'
    },
    /** 设置浮层实时预览：目标水量 */
    preview() {
      return waterTargetMl({
        weightKg: Number(this.bodyForPlan.weight) || 60,
        sex: this.bodyForPlan.sex,
        exerciseMin: this.exerciseMin,
      })
    },
    /** 设置浮层实时预览：杯数与间隔 */
    previewPlan() {
      return waterPlan({
        cupMl: this.cupCustomOn ? Number(this.cupCustom) || this.cupSel : this.cupSel,
        startHour: this.hmToHour(this.setStart),
        endHour: this.hmToHour(this.setEnd),
        goalMlOverride: 0,
        weightKg: Number(this.bodyForPlan.weight) || 60,
        sex: this.bodyForPlan.sex,
        exerciseMin: this.exerciseMin,
      })
    },
    todayGapText() {
      if (!this.hasIntake) return '还没记录饮食'
      const g = this.todayGap
      return g < 0 ? `缺口 ${Math.abs(g)} kcal` : `盈余 ${g} kcal`
    },
    /**
     * 三个同心环：外=步数(绿) 中=热量(橙) 内=饮水(蓝)
     * 每环是一个圆盘，用 radial-gradient 的 mask 挖掉中心，留下环带；
     * conic-gradient 的 from -90deg 让进度从 12 点方向开始。
     */
    /**
     * 三环渐变的"头部高光色"：在鲜亮填充色上再混白提亮一档。
     * 为什么不用 CSS 令牌 / color-mix：令牌缺失会让整条 conic-gradient 失效（环直接消失），
     * color-mix 在老 Android WebView 上不支持 —— 用 JS 算成 hex 最稳。
     */
    ringHead() {
      const p = PALETTES[this.paletteKey] || PALETTES.mint
      const v = p[this.theme === 'dark' ? 'dark' : 'light'] || {}
      const k = this.isDark ? 0.2 : 0.3
      const mix = (hex) => {
        const h = String(hex || '#ffffff').replace('#', '')
        const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16)
        const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.round(x + (255 - x) * k))
        return '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('')
      }
      return {
        steps: mix(v['--accent-graphic']),
        calorie: mix(v['--warm-graphic']),
        water: mix(v['--cool-graphic']),
      }
    },
    rings() {
      const g = ringGeometryOf(this.ringSize)
      if (!g) return []
      const { size } = g
      // 选中的环加粗外扩（凸起）；其余保持原样
      const ag = activeRingGeometry(g, this.focusRing, { grow: 6 })
      const rOuter = ag.steps.r
      const rMid = ag.calorie.r
      const rInner = ag.water.r

      // 三环颜色必须走令牌：原来写死的 '#2bd45c/#ffb347/#4aa3ff' 是「暗色主题」的取值，
      // 白天模式下既与图例不同色，作为图形对比度也只有 1.5–2.5:1（WCAG 1.4.11 要求 3:1）。
      // var() 在 conic-gradient 里合法：字符串最终落进元素 inline style，由浏览器在元素作用域解析。
      const defs = [
        // color = 鲜亮填充色（清新）；color2 = 同色相的深边界色（承担 WCAG 图形 3:1）
        { key: 'steps', r: rOuter, band: ag.steps.band, color: 'var(--accent-graphic)', color2: 'var(--accent-graphic-edge)', head: this.ringHead.steps, track: 'var(--accent-track)', trackEmpty: 'var(--accent-track-empty)', p: this.pct(this.steps, this.stepGoal) },
        { key: 'calorie', r: rMid, band: ag.calorie.band, color: 'var(--warm-graphic)', color2: 'var(--warm-graphic-edge)', head: this.ringHead.calorie, track: 'var(--warm-track)', trackEmpty: 'var(--warm-track-empty)', p: this.pct(this.exercise, this.calorieGoal) },
        { key: 'water', r: rInner, band: ag.water.band, color: 'var(--cool-graphic)', color2: 'var(--cool-graphic-edge)', head: this.ringHead.water, track: 'var(--cool-track)', trackEmpty: 'var(--cool-track-empty)', p: this.pct(this.water, this.waterGoal) },
      ]

      return defs.map((d) => {
        const diameter = Math.round(d.r * 2)
        const offset = Math.round((size - diameter) / 2)
        const ratio = Math.min(1, Math.max(0, d.p / 100))
        const deg = ratio * 360
        // 端帽半径对应的张角（度）：端帽压住弧的最后一小段，那段必须已是终点色
        const capHalfDeg = d.r > 0 ? ((d.band / 2) / d.r) * (180 / Math.PI) : 0
        // 令牌缺失时退回灰轨道（读不到 var() 时整条 background 会失效，环直接消失）
        // 0% 没有弧 → 用更深的空态轨道，让空环也看得出是哪一项；有弧时用浅轨道保对比度
        const track = ratio <= 0 ? d.trackEmpty || 'var(--bg-card-3)' : d.track || 'var(--bg-card-3)'
        const maskFor = `radial-gradient(farthest-side, transparent calc(100% - ${d.band}px), #000 calc(100% - ${d.band}px))`
        // 光晕层：用 border 画环带（不被 mask 裁），外发光用 box-shadow。
        // ⚠️ 必须与弧**完全同半径同带宽**：原来写成 (d.r + 3) * 2，光晕整体外移 3px，
        // 聚焦时弧外面会多出一圈错位的柔光环（用户反馈"点击放大就出问题"）。
        const haloD = Math.round(d.r * 2)
        const haloOff = Math.round((size - haloD) / 2)
        return {
          key: d.key,
          haloStyle: {
            position: 'absolute',
            left: haloOff + 'px',
            top: haloOff + 'px',
            width: haloD + 'px',
            height: haloD + 'px',
            borderRadius: '50%',
            borderWidth: d.band + 'px',
            borderStyle: 'solid',
            borderColor: d.color,
            boxShadow: `0 0 22rpx ${d.color}, inset 0 0 14rpx ${d.color}`,
          },
          // 轨道层：与弧同几何同遮罩，只画轨道色（端帽要夹在它和弧之间）
          trackStyle: {
            position: 'absolute',
            left: offset + 'px',
            top: offset + 'px',
            width: diameter + 'px',
            height: diameter + 'px',
            borderRadius: '50%',
            background: track,
            WebkitMaskImage: maskFor,
            maskImage: maskFor,
          },
          style: {
            position: 'absolute',
            left: offset + 'px',
            top: offset + 'px',
            width: diameter + 'px',
            height: diameter + 'px',
            borderRadius: '50%',
            // 底色轨道也走主题变量，否则白天模式下白环看不见
              // ⚠️ 必须 from 0deg：CSS conic-gradient 的 0deg 就是 12 点方向。
              // 老代码写的 from -90deg 会把起点转到「9 点方向」，于是进度弧整段偏了 90°
              // （像素采样实测：0%..130% 之外 275°..360° 也是彩色），0% 时看不出来、
              // 加了端帽后表现为「起点端帽落在弧中间像疙瘩、终点端帽落在轨道上像孤立圆点」。
              // 满环（>=99.9%）必须用单色：渐变从起点色到终点色，闭合处要浅色直接接回深色，
              // 12 点位置会留下一个明显的色阶断口（实测截图可见）。中间态没有这个问题，
              // 因为弧末端接的是轨道色、起点前也是轨道色，只有两端"内部过渡"。
              // 渐变三段：**起点深（边界色）→ 中段鲜亮 → 头部更亮**。
              // 之前只有两段（深→鲜亮），用户反馈"渐变不明显"；加一段头部高光后，
              // 弧从 12 点到进度头是一路变亮的渐变，一眼能看出来。
              // 弧在端帽"前沿"（deg - 半个端帽张角）就到达头部色，端帽内沿才不会有色阶台阶。
              background:
                ratio >= 0.999
                  ? d.color
                  : `conic-gradient(from 0deg, ${d.color2} 0deg, ${d.color} ${Math.min(deg * 0.55, Math.max(0, deg - capHalfDeg))}deg, ${d.head} ${Math.max(0, deg - capHalfDeg)}deg, ${d.head} ${deg}deg, transparent ${deg}deg 360deg)`,
            WebkitMaskImage: maskFor,
            maskImage: maskFor,
          },
        }
      })
    },
    /**
     * 弧端圆头：每条弧两端各一个直径 = band + ringCapBoost 的圆，圆心落在环带中线上。
     * 平切的端头是"塑料感"的主要来源（成熟健身环都是圆头），这一步是观感收益的主体。
     *
     * 三态边界（缺一个都是视觉 bug）：
     *   ratio <= 0     → 不画，否则"今天还没动却有个绿点"
     *   ratio >= 0.999 → 不画，满环时两端重合在 12 点会多出一个疙瘩
     *   0 < ratio < 1  → 两端都画；ratio 极小时两端自然重叠，形成圆润的起点，观感正确
     *
     * 副作用（可接受）：端帽沿弧向外延伸 band/2，视觉进度多读约 2–3%，不值得为此修正角度。
     */
    ringCaps() {
      const g = ringGeometryOf(this.ringSize)
      if (!g) return []
      const { cx } = g
      // ⚠️ 必须与 rings() 用同一份"凸起几何"，否则端帽会落在没加粗的环带中线上、
      // 看起来偏离弧末端（上次漏了这一行，导致 ag 未定义、端帽全部消失）
      const ag = activeRingGeometry(g, this.focusRing, { grow: 6 })
      const defs = [
        { key: 'steps', r: ag.steps.r, band: ag.steps.band, color: 'var(--accent-graphic)', color2: 'var(--accent-graphic-edge)', head: this.ringHead.steps, p: this.pct(this.steps, this.stepGoal) },
        { key: 'calorie', r: ag.calorie.r, band: ag.calorie.band, color: 'var(--warm-graphic)', color2: 'var(--warm-graphic-edge)', head: this.ringHead.calorie, p: this.pct(this.exercise, this.calorieGoal) },
        { key: 'water', r: ag.water.r, band: ag.water.band, color: 'var(--cool-graphic)', color2: 'var(--cool-graphic-edge)', head: this.ringHead.water, p: this.pct(this.water, this.waterGoal) },
      ]
      const caps = []
      defs.forEach((d) => {
        const capD = d.band + this.ringCapBoost
        const ratio = Math.min(1, Math.max(0, d.p / 100))
        // 起点端帽**始终要画**：原来按 6% 门槛跳过，进度很小时起点就是一道平切口
        // （用户截图：外环 3% 时 12 点位置是平的）。两个端帽在极小进度下会重叠成一个小圆点，
        // 那也比平切口好看。
        const pts = capCenters({ r: d.r, ratio, key: d.key, band: d.band, cx, capD }).map((p) => {
          const isStart = p.key.endsWith('-start')
          return {
            ...p,
            bg: isStart ? d.color2 : d.head, // 起点端帽=深色起点、终点端帽=头部高光（与渐变方向一致，接缝才自然）
          }
        })
        if (!pts.length) return
        pts.forEach((pt) => {
          caps.push({
            key: pt.key,
            style: {
              left: pt.x + 'px',
              top: pt.y + 'px',
              width: capD + 'px',
              height: capD + 'px',
              marginLeft: -capD / 2 + 'px',
              marginTop: -capD / 2 + 'px',
              background: pt.bg,
            },
          })
        })
      })
      return caps
    },

    minWeight() {
      const ws = this.weightLog.map((p) => Number(p.w) || 0).filter((w) => w > 0)
      return ws.length ? Math.min.apply(null, ws) : 0
    },
    maxWeight() {
      const ws = this.weightLog.map((p) => Number(p.w) || 0).filter((w) => w > 0)
      return ws.length ? Math.max.apply(null, ws) : 0
    },
    trendEmptyText() {
      if (this.weightLog.length === 1) return '再记一次就能连成趋势线'
      return '还没有体重记录：在上面填一个，或用「我的」页记录'
    },
    /**
     * 体重折线：把记录点映射到容器像素坐标，再用旋转的细条画线段。
     * 不用 canvas（uni.createCanvasContext 在 H5 上静默失败，前面吃过这个亏），
     * 也不用 SVG（uni-app 模板里不是一等公民），纯 view + transform 最稳。
     */
    chart() {
      const log = this.weightLog
      const w = this.chartW
      const h = this.chartH
      if (!w || !h || log.length < 2) return { ok: false, points: [], segments: [] }

      const ws = log.map((p) => Number(p.w) || 0)
      const min = Math.min.apply(null, ws)
      const max = Math.max.apply(null, ws)
      const span = max - min || 1
      const padX = 10
      const padY = 12
      const innerW = Math.max(1, w - padX * 2)
      const innerH = Math.max(1, h - padY * 2)

      const points = log.map((p, i) => ({
        x: padX + (i / (log.length - 1)) * innerW,
        y: padY + (1 - ((Number(p.w) || 0) - min) / span) * innerH,
      }))

      const segments = []
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]
        const b = points[i]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const len = Math.sqrt(dx * dx + dy * dy)
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI
        segments.push({ x: a.x, y: a.y, len: len, angle: angle })
      }
      return { ok: true, points: points, segments: segments }
    },
    // 目标进度：起点取 30 天内最早一条，当前取最新一条
    goalProgress() {
      const goal = Number(this.goalsWeight) || 0
      if (!goal || this.weightLog.length < 2) return null
      const start = Number(this.weightLog[0].w) || 0
      const cur = Number(this.weightLog[this.weightLog.length - 1].w) || 0
      if (!start || !cur) return null
      if (Math.abs(start - goal) < 0.05) return Math.abs(cur - goal) < 0.05 ? 100 : 0
      const p = ((start - cur) / (start - goal)) * 100
      return Math.max(0, Math.min(100, Math.round(p)))
    },
    goalDeltaText() {
      const goal = Number(this.goalsWeight) || 0
      const cur = Number(this.weight) || 0
      if (!goal || !cur) return '还没设目标体重'
      const d = Math.round((cur - goal) * 10) / 10
      if (Math.abs(d) < 0.05) return '已达成目标体重'
      return d > 0 ? `还需减 ${d} kg` : `还可增 ${Math.abs(d)} kg`
    },
    // 近 7 天缺口柱：高度按本周最大绝对值归一
    /** 高亮哪个环：手指正碰着的优先，其次是点击选中的 */
    focusRing() {
      return this.activeRing || this.selRing
    },
    /** 环中心显示：默认今日总消耗；手指落在某环上时显示那一项 */
    centerValue() {
      if (this.focusRing === 'steps') return String(this.steps)
      if (this.focusRing === 'calorie') return String(this.exercise)
      if (this.focusRing === 'water') return String(this.water)
      return String(this.burned)
    },
    centerUnit() {
      if (this.focusRing === 'steps') return '步'
      if (this.focusRing === 'calorie') return 'kcal'
      if (this.focusRing === 'water') return '杯'
      return 'kcal'
    },
    centerLabel() {
      if (this.focusRing === 'steps') return '今日步数'
      if (this.focusRing === 'calorie') return '热量消耗（运动）'
      if (this.focusRing === 'water') return '今日饮水'
      return '今日总消耗'
    },
    /** 体重管理的四项：最近一次 / 趋势 / 预测（录入与折线本页已有，不重复实现） */
    weightMeta() {
      const log = this.weightLog || []
      const withKg = log.filter((p) => p && Number(p.w) > 0 && (p.d || p.date))
      // 体重日志的字段是 {d, w}（body-store.js:15）；早期版本用过 date，这里两个都认
      const count = withKg.length
      if (!count) return { count: 0, last: '', lastDateLabel: '', slopeText: '', forecastText: '' }
      const last = withKg[withKg.length - 1]
      const lastKg = Number(last.w)
      const target = Number(this.goalWeight) || 0
      const slope = count >= 2 ? calcWeightSlope(withKg) : 0
      let slopeText = ''
      if (count < 2) slopeText = '再记一次就能算出趋势'
      else if (Math.abs(slope) < 0.005) slopeText = '基本持平'
      else {
        const perWeek = Math.abs(slope * 7)
        slopeText = (slope > 0 ? '每周约 +' : '每周约 −') + perWeek.toFixed(2) + ' kg'
      }
      let forecastText = ''
      if (target > 0 && count >= 2 && Math.abs(slope) > 0.005) {
        const days = forecastDaysToGoal(lastKg, slope, target)
        if (days !== null && days > 0 && days < 3650) forecastText = '约 ' + days + ' 天到 ' + target + ' kg'
        else if (days !== null && days <= 0) forecastText = '当前趋势偏离目标'
      }
      return { count, last: String(lastKg), lastDateLabel: this.dateWord(last.d || last.date), slopeText, forecastText }
    },
    /** 最近几条体重日志（带可删的日期），最新的在前 */
    weightRecent() {
      const log = (this.weightLog || []).filter((p) => p && Number(p.w) > 0).slice(-6).reverse()
      return log.map((p) => ({ date: p.d || p.date, kg: Math.round(Number(p.w) * 10) / 10, label: this.dateWord(p.d || p.date) }))
    },
    /** 提醒开关的说明：把能力边界写清楚，不承诺做不到的事 */
    reminderHint() {
      if (!this.reminderOn) return '开启后按计划间隔用系统通知提醒你喝水'
      return 'App 在后台时会提醒；被系统清理后不再响（点通知可直接记一杯）'
    },
    weekBars() {
      const days = this.weekDays || []
      if (!days.length) return []
      const absList = days.filter((d) => d.hasRecord).map((d) => Math.abs(d.gap))
      const absMax = Math.max.apply(null, absList.concat([1]))
      return days.map((d) => {
        const has = !!d.hasRecord
        return {
          date: d.date,
          label: String(d.date).slice(8),
          neg: has && d.gap < 0,
          h: has ? Math.max(6, Math.round((Math.abs(d.gap) / absMax) * 96)) : 4,
        }
      })
    },
    weekCutDays() {
      return (this.weekDays || []).filter((d) => d.hasRecord && d.gap < 0).length
    },
  },
  onShow() {
    this.maybeAskCalib()
    this.refresh()
    this.startTimer()
    this.recomputePlan()
  },
  onHide() {
    this.stopTimer()
    this.stopCdLoop()
  },
  onUnload() {
    this.stopTimer()
    this.stopCdLoop()
  },
  mounted() {
    this.buildDateText()
    this.measure()
  },
  methods: {
    buildDateText() {
      const d = new Date()
      const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
      this.dateText = `${d.getMonth() + 1}月${d.getDate()}日 ${week}`
      const h = d.getHours()
      this.greeting = h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好'
    },
    // 量容器（不能量自身：尺寸由量到的宽度反推，会自举成 0）
    measure() {
      uni
        .createSelectorQuery()
        .in(this)
        .select('.ring-box')
        .boundingClientRect((r) => {
          if (r && r.width) {
            this.ringSize = Math.round(r.width)
      // 环盒在视口中的位置要跟着量一次：点击判定要用它换算坐标
      this.ensureRingRect()
          } else if (this.retry < 10) {
            this.retry++
            setTimeout(() => this.measure(), 120)
          }
        })
        .exec()
      this.measureChart()
    },
    // 折线画布尺寸（要 px，才能算旋转角度）
    measureChart() {
      uni
        .createSelectorQuery()
        .in(this)
        .select('.trend-box')
        .boundingClientRect((r) => {
          if (r && r.width && r.height) {
            this.chartW = Math.round(r.width)
            this.chartH = Math.round(r.height)
          } else if (this.chartRetry === undefined || this.chartRetry < 10) {
            this.chartRetry = (this.chartRetry || 0) + 1
            setTimeout(() => this.measureChart(), 120)
          }
        })
        .exec()
    },
    // 首页直接记体重：同时更新身体信息里的当前体重，保证各处口径一致
    saveWeight() {
      const w = Number(this.weightInput)
      if (!(w > 0)) {
        this.$toast({ title: '填一下体重', icon: 'none' })
        return
      }
      upsertWeight(today(), w)
      saveBody({ weight: w })
      this.weightInput = ''
      this.refresh()
      this.$toast({ title: '已记录', icon: 'success' })
    },
    /** 一次性刷新全部指标 */
    /**
     * 手指落在哪个环 → 中心显示那一项。
     * 用 touches[0] 的 clientX/Y 减去环盒在视口中的位置，得到环盒内坐标；
     * 再交给 pickRingByPoint 判定（纯函数，可单测）。
     */
    /** 量一次环盒在视口中的位置并缓存（点击/触摸判定都要用它换算坐标） */
    ensureRingRect() {
      try {
        uni.createSelectorQuery().in(this).select('.ring-box').boundingClientRect((r) => {
          if (r) this._ringRect = { left: r.left, top: r.top }
        }).exec()
      } catch (err) {
        /* 量不到就不切换 */
      }
    },
    onRingTouch(e) {
      if (!this._ringRect) this.ensureRingRect()
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
      if (!t) return
      // this.$el 在 App 端是 undefined（uni-app 的 App 端不是真实 DOM），
      // 必须用 uni.createSelectorQuery；且 rect 在 touchstart 时测一次缓存起来，
      // 不要每次 touchmove 都查（一次查询约 10–30ms，频繁查会掉帧）。
      if (!this._ringRect) return
      const x = t.clientX - this._ringRect.left
      const y = t.clientY - this._ringRect.top
      this.activeRing = pickRingByPoint(x, y, ringGeometryOf(this.ringSize), { slack: 10 })
    },
    onRingTouchEnd() {
      // 手指离开：临时高亮撤掉，但**点击选中的环保持**（activeRing 回到 selRing）
      this.activeRing = null
    },
    /** 点击：选中/取消选中一个环（桌面鼠标也走这里，App 端触摸由 touch 序列覆盖） */
    onRingClick(e) {
      // 每次点击都**现量**环盒位置：缓存的 rect 会陈旧（实测曾差 16px，
      // 页面布局在权限闸门关闭/内容变化后会移位），用陈旧 rect 判定会点不中。
      try {
        uni.createSelectorQuery().in(this).select('.ring-box').boundingClientRect((r) => {
          if (!r) return
          this._ringRect = { left: r.left, top: r.top }
          const hit = this.pickRingFromEvent(e)
          this.selRing = hit && hit === this.selRing ? null : hit
        }).exec()
      } catch (err) {
        /* ignore */
      }
    },
    /** 从事件里取坐标并判定落在哪个环（touch 与 click 两种事件都兼容） */
    pickRingFromEvent(e) {
      if (!this._ringRect) return null
      const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0])
      let cx = null
      let cy = null
      if (t) {
        cx = t.clientX
        cy = t.clientY
      } else if (typeof e.clientX === 'number') {
        // 桌面鼠标：H5 的 click 事件就是原生 MouseEvent
        cx = e.clientX
        cy = e.clientY
      } else if (e.detail && typeof e.detail.x === 'number') {
        // uni 的 tap 事件（App 端）把坐标放在 detail 里
        cx = e.detail.x
        cy = e.detail.y
      }
      if (cx === null || cy === null) return null
      return pickRingByPoint(cx - this._ringRect.left, cy - this._ringRect.top, ringGeometryOf(this.ringSize), { slack: 10 })
    },
    /** 日期 → 今天/昨天/11月19日/2025年12月31日 */
    dateWord(date) {
      const d = String(date || '')
      const t = today()
      if (d === t) return '今天'
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d)
      if (!m) return d
      const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      const now = new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8, 10)))
      const diff = Math.round((now - dt) / 86400000)
      if (diff === 1) return '昨天'
      if (dt.getFullYear() === now.getFullYear()) return Number(m[2]) + '月' + Number(m[3]) + '日'
      return m[1] + '年' + Number(m[2]) + '月' + Number(m[3]) + '日'
    },
    /** 读最近 7 天：步数/消耗取当日统计，饮水取 diet-store；没记录的日子带 hasAny=false */
    loadWeek() {
      const n = 7
      const base = new Date()
      const days = []
      for (let i = n - 1; i >= 0; i--) {
        const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i)
        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
        const daily = getDailyByDate(key)
        const cups = Number(getWater(key)) || 0
        const steps = daily ? Number(daily.steps) || 0 : null
        const calories = daily ? Number(daily.calories) || 0 : null
        const hasAny = !!daily || cups > 0
        days.push({ date: key, steps, calories, water: cups, hasAny })
      }
      this.weekBoard = buildWeekBoard(days, {
        steps: Number(this.stepGoal) || 0,
        calorie: Number(this.calorieGoal) || 0,
        water: Number(this.waterGoal) || 0,
      })
    },
    /** 删除某天的体重记录（removeWeight 之前是从没被调用的死接口） */
    delWeight(date) {
      this.$confirm({
        title: '删除体重记录',
        content: '确定删除 ' + this.dateWord(date) + ' 的记录？',
        success: (r) => {
          if (!r.confirm) return
          removeWeight(date)
          this.weightLog = getWeightLog()
          this.loadWeek()
          this.$toast({ title: '已删除', icon: 'none' })
        },
      })
    },
    /** 切换喝水提醒（写配置 + 立即生效/停止） */
    toggleReminder() {
      const next = !this.reminderOn
      // 打开前先把通知链路准备好：Android 13+ 要运行时权限、8+ 要通知渠道，
      // 否则开关开了也收不到通知（用户反馈"通知还没有配置"）。
      if (next) {
        // 权限只提示、不拦开关：以前这里不通过就 return，用户看到的是"开关打不开 = 通知功能坏了"
        const ready = ensureNotificationReady()
        if (!ready.ok || !ready.granted) {
          this.$toast({ title: ready.reason || '请到系统设置里打开通知权限', icon: 'none' })
        }
      }
      this.reminderOn = next
      setReminderCfg({ enabled: this.reminderOn })
      try {
        if (this.reminderOn) startWaterReminder()
        else stopWaterReminder()
      } catch (e) {
        /* 起不来不影响其它功能 */
      }
    },
    /** 真机点一下就知道通知链路通没通（权限/渠道/plus.push 三者任一不通都会提示） */
    testWaterNotification() {
      sendTestNotification()
    },
    /** 首次安装（还没校准过）时问一次今日步数；只问一次，问过就不再弹 */
  /** 演示账号的覆盖值（步数/运动热量/饮水）；没设置过返回 null */
  demoOverride() {
    try {
      const v = uni.getStorageSync('fh_demo_override')
      const o = typeof v === 'string' ? JSON.parse(v) : v
      return o && typeof o === 'object' ? o : null
    } catch (e) {
      return null
    }
  },
  maybeAskCalib() {
    try {
      if (uni.getStorageSync('fh_step_calib_done')) return
      if (!nativeStepsAvailable()) return // H5 / 原生不可用就不问
      // ⚠️ 必须等「运动健康 / 身体活动」权限授权之后才弹（用户指出）：
      // 没授权时传感器根本不出数，这时候问用户"今天走了多少步"毫无意义。
      if (!hasActivityPermission()) return
      this.showCalib = true
    } catch (e) {
      /* ignore */
    }
  },
  skipCalib() {
    this.showCalib = false
    try {
      uni.setStorageSync('fh_step_calib_done', 1)
    } catch (e) {
      /* ignore */
    }
  },
  async confirmCalib() {
    const n = Math.round(Number(this.calibText) || 0)
    if (n < 0 || this.calibBusy) return
    this.calibBusy = true
    this.calibMsg = '正在读取计步器…'
    try {
      // 先确保监听已注册，再等计步器出第一帧（最多 5 秒）
      nativeStepsEnsure()
      const t0 = Date.now()
      while (Date.now() - t0 < 5000) {
        const b = nativeBranches()
        if (b && Number(b.counter) >= 0) break
        await new Promise((r) => setTimeout(r, 300))
      }
      const ok = nativeCalibrate(n)
      if (ok) {
        this.showCalib = false
        try {
          uni.setStorageSync('fh_step_calib_done', 1)
        } catch (e) {
          /* ignore */
        }
        // 校准后必须**立刻重读并强制重绘**：用户反馈"校准成功但三环不变，要大退重进才刷新"。
        // 之前只做了 refresh()，仍然不刷新 —— 根因在原生侧：computeSteps 有一条
        // "读数比 lastRaw 小就整条作废、沿用上次值"的保护，校准刚写完基线时会命中它。
        // 所以这里调 forceRefresh() 把那条早退条件清掉，再连续重读几次（原生与页面可能差一拍）。
        let now = -1
        try {
          now = nativeForceRefresh()
        } catch (e) {
          now = -1
        }
        if (now < 0) {
          try {
            now = Number(await getTodaySteps()) || 0
          } catch (e) {
            now = -1
          }
        }
        this.steps = now >= 0 ? now : n
        await this.refresh()
        for (const delay of [600, 1500, 3000]) {
          setTimeout(async () => {
            try {
              const v = nativeForceRefresh()
              if (v >= 0) this.steps = v
              await this.refresh()
            } catch (e) {
              /* ignore */
            }
          }, delay)
        }
        this.$toast({
          title: now >= 0 ? `已校准：输入 ${n}，当前读数 ${now}` : `已校准为 ${n} 步`,
          icon: 'none',
        })
      } else {
        // 失败时把框留着，并说清原因，别让用户以为点过了
        this.calibMsg = '没能写入校准值，请再点一次「校准」'
      }
    } catch (e) {
      this.calibMsg = '校准出错，请再试一次'
    }
    this.calibBusy = false
  },

  async refresh() {
      const todayStr = today()
      const targets = getTargets() || {}
      const goals = getGoals()
      const body = getBody()

      this.stepGoal = Number(targets.steps) || 8000
      this.calorieGoal = Number(targets.calorie) || 300
      this.bodyForPlan = { weight: body.weight || '', sex: body.sex || 'male' }

      // 步数：优先系统计步真值，取不到退回当日统计
      let steps = 0
      try {
        steps = Number(await getTodaySteps()) || 0
      } catch (e) {
        steps = 0
      }
      if (!steps) steps = Number((getTodayData() || {}).steps) || 0
      // 演示账号的覆盖值：只有「我的 → 演示数据」面板写过才有（用来直接看三环各种状态）
      const demo = this.demoOverride()
      if (demo) {
        if (demo.steps != null) steps = Number(demo.steps) || 0
      }
      this.steps = steps
      // 近 7 天看板：与三环同源但按天读（getDailyByDate），目标值取上面刚读到的 targets
      this.loadWeek()

      // 热量 / 饮水
      const sum = dayCalories(todayStr)
      this.exercise = sum.exercise.total
      this.burned = sum.tdee
      this.water = getWater(todayStr)
      if (demo) {
        if (demo.exercise != null) this.exercise = Number(demo.exercise) || 0
        if (demo.water != null) this.water = Number(demo.water) || 0
      }
      // 运动分钟数参与补水计算（运动越多目标越高）
      this.exerciseMin = Math.round(Number((sum.exercise && sum.exercise.minutes) || 0))
      this.recomputePlan()
      this.todayGap = sum.gap
      this.hasIntake = sum.intake > 0

      // 减脂板块
      this.weight = body.weight || ''
      this.goalWeight = goals.weight || ''
      this.bmi = calcBMI(body.weight, body.height)
      this.bmiTag = bmiLabel(this.bmi) ? `（${bmiLabel(this.bmi)}）` : ''
      const week = recentAverages(7)
      this.gap7 = week.activeCount ? Math.round(week.avgIntake - week.avgTdee) : null
      this.weekDays = week.days || []
      // 体重趋势用最近 30 天（按日期升序）
      const log = getWeightLog()
      this.weightLog = log.slice(-30)
      this.goalsWeight = Number(goals.weight) || 0
      // 数据到位后容器高度/宽度可能变了，重新量一次折线画布
      this.$nextTick(() => this.measureChart())
    },
    startTimer() {
      this.stopTimer()
      // 10 秒刷一次步数即可，别为了刷新把电耗光
      this.timer = setInterval(() => this.refresh(), 10000)
    },
    stopTimer() {
      if (this.timer) {
        clearInterval(this.timer)
        this.timer = null
      }
    },
    pct(value, goal) {
      const g = Number(goal) || 0
      if (!g) return 0
      return Math.min(999, Math.round(((Number(value) || 0) / g) * 100))
    },
    // ===== 科学饮水 =====
    /** 根据设置 + 身体信息重算计划（目标杯数、间隔），并同步 cooling 状态 */
    recomputePlan() {
      const prefs = getWaterPrefs()
      const p = waterPlan({
        cupMl: prefs.cupMl,
        startHour: prefs.startHour,
        endHour: prefs.endHour,
        goalMlOverride: prefs.goalMlOverride,
        weightKg: Number(this.bodyForPlan.weight) || 0,
        sex: this.bodyForPlan.sex,
        exerciseMin: this.exerciseMin,
      })
      this.plan = p
      // 目标杯数就是首页三环的饮水环口径，保持单一真值
      this.waterGoal = p.cups
      this.cdLeft = cooldownLeftMs(getLastCupAt(today()), p.intervalMin, Date.now())
      if (this.cdLeft > 0) this.startCdLoop()
      else this.stopCdLoop()
      return p
    },
    /** 点「喝水」：冷却中拒绝并说明原因；否则记一杯并开始冷却 */
    drinkWater() {
      if (this.cdLeft > 0) {
        this.$toast({ title: '还差 ' + formatLeft(this.cdLeft) + '，别急', icon: 'none' })
        return
      }
      const r = drinkOneCup(today(), Date.now())
      this.water = r.cups
      this.cdLeft = Math.max(0, cooldownLeftMs(r.lastAt, this.plan.intervalMin, Date.now()))
      this.startCdLoop()
      this.$toast({ title: '已记录 +' + this.plan.cupMl + ' ml', icon: 'none' })
    },
    /** 冷却倒计时：每秒刷新一次，到 0 自动停 */
    startCdLoop() {
      if (this.cdTimer) return
      this.cdTimer = setInterval(() => {
        this.cdLeft = Math.max(0, this.cdLeft - 1000)
        if (this.cdLeft <= 0) this.stopCdLoop()
      }, 1000)
    },
    stopCdLoop() {
      if (this.cdTimer) {
        clearInterval(this.cdTimer)
        this.cdTimer = null
      }
    },
    // ===== 喝水设置 =====
    hmToHour(hm) {
      const m = String(hm || '').match(/^(\d{1,2}):(\d{2})$/)
      if (!m) return 8
      return Math.max(0, Math.min(24, Number(m[1]) + (Number(m[2]) > 0 ? 0 : 0)))
    },
    hourToHm(h) {
      const v = Math.max(0, Math.min(24, Math.round(Number(h) || 0)))
      return (v < 10 ? '0' + v : String(v)) + ':00'
    },
    openWaterSet() {
      // 开关初始值取存储里的真实状态，避免"界面关着但后台还在提醒"
      try {
        this.reminderOn = !!getReminderCfg().enabled
      } catch (e) {
        this.reminderOn = false
      }
      const prefs = getWaterPrefs()
      this.cupSel = prefs.cupMl
      this.cupCustomOn = ![200, 250, 300, 350, 400].includes(Number(prefs.cupMl))
      this.cupCustom = this.cupCustomOn ? String(prefs.cupMl) : ''
      this.setStart = this.hourToHm(prefs.startHour)
      this.setEnd = this.hourToHm(prefs.endHour)
      this.showWaterSet = true
    },
    closeWaterSet() {
      this.showWaterSet = false
    },
    pickCup(v) {
      this.cupSel = v
      this.cupCustomOn = false
    },
    onStartPick(e) {
      this.setStart = e.detail.value
    },
    onEndPick(e) {
      this.setEnd = e.detail.value
    },
    saveWaterSet() {
      const cupMl = this.cupCustomOn ? Number(this.cupCustom) || this.cupSel : this.cupSel
      if (!(cupMl >= 150 && cupMl <= 500)) {
        this.$toast({ title: '杯容量请填 150–500 ml', icon: 'none' })
        return
      }
      const startHour = this.hmToHour(this.setStart)
      let endHour = this.hmToHour(this.setEnd)
      if (endHour <= startHour) endHour = startHour + 1
      saveWaterPrefs({ cupMl, startHour, endHour })
      // 目标杯数变了，同步进 goals.water（首页三环 / 饮食页都以它为准）
      const p = this.recomputePlan()
      saveGoals({ water: p.cups })
      this.showWaterSet = false
      this.$toast({ title: '已保存：每 ' + p.intervalMin + ' 分钟一杯', icon: 'none' })
    },
    // ===== 跳转 =====
    goDiet() {
      uni.navigateTo({ url: '/pages/diet/diet' })
    },
    goProfile() {
      uni.reLaunch({ url: '/pages/profile/profile' })
    },
  },
}
</script>

<style lang="scss" scoped>
.calib-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  z-index: 1200;
  background: rgba(16, 24, 40, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
}
.calib-card {
  width: 100%;
  max-width: 560rpx;
  padding: 36rpx 32rpx 28rpx;
  border-radius: var(--radius-card);
  background: var(--bg-card);
  box-shadow: var(--edge-top), var(--shadow-card);
}
.calib-title {
  display: block;
  font-size: 32rpx;
  font-weight: 700;
  color: $text-main;
}
.calib-desc {
  display: block;
  margin-top: 12rpx;
  font-size: 24rpx;
  line-height: 1.6;
  color: $text-muted;
  white-space: pre-wrap;
}
.calib-inp {
  margin-top: 20rpx;
  height: 84rpx;
  padding: 0 24rpx;
  border-radius: var(--radius-ctl);
  background: var(--bg-card-2);
  border: 1rpx solid $border-subtle;
  font-size: 30rpx;
  color: $text-main;
}
.calib-msg {
  display: block;
  margin-top: 14rpx;
  font-size: 22rpx;
  color: var(--warm-text);
}
.calib-actions {
  display: flex;
  gap: 20rpx;
  margin-top: 28rpx;
}
.calib-btn {
  flex: 1;
  height: 80rpx;
  line-height: 80rpx;
  text-align: center;
  border-radius: 999rpx;
  font-size: 28rpx;
}
.calib-btn.ghost {
  color: $text-muted;
  background: var(--bg-card-2);
}
.calib-btn.primary {
  color: var(--on-accent);
  background: var(--accent);
  font-weight: 700;
}

.page {
  min-height: 100vh;
  padding: calc(var(--status-bar-height) + 24rpx) 24rpx 220rpx;
  background: $bg-page;
}

/* 问候 */
.hello {
  padding: 8rpx 8rpx 20rpx;
}
.hello-main {
  display: block;
  font-size: 44rpx;
  font-weight: 800;
  color: $text-main;
}
.hello-sub {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  color: $text-secondary;
}

/* ===== 圆环 ===== */
.ring-card {
  padding: $card-pad;
  border-radius: 28rpx;
  background: $bg-card;
  border: 1rpx solid $border-subtle;
}
.ring-box {
  position: relative;
  width: 520rpx;
  height: 520rpx;
  margin: 0 auto;
}

/* 选中环的光晕层：默认透明，选中时淡入（只动 opacity，走合成器） */
.ring-halo {
  box-sizing: border-box;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s var(--ease), transform 0.2s var(--ease);
}
/* 选中时的光晕：**必须柔边**。硬边半透明带在 0%（没有弧）时会露出一圈清晰的边，
   实测就是用户看到的"顶部一条细线"。用 blur 把边缘化开 + 降低不透明度。 */
.ring-halo.on {
  /* 淡 + 小模糊：太浓会把整圈糊成实心盘，看不出是"环" */
  opacity: 0.22;
  filter: blur(6rpx);
}

.ring-layer {
  /* 尺寸/位置/颜色由行内样式算出，这里只做兜底 */
  box-sizing: border-box;
  /* 环带“浮起”：只能用 inset 阴影。
     非 inset 的 box-shadow 画在圆盘外侧，而本元素被 radial mask 裁成环带，
     外侧阴影会被整块裁掉（等于没写）；drop-shadow 也不行——filter 先于 mask 生效，
     阴影先画出来再被裁掉，只在环带内露一点毛边，不如 inset 可控。
     inset 阴影画在边界内侧，正好落在 mask 保留的环带上，双主题都看得见。 */
  box-shadow: var(--ring-lift);
  transition: filter 0.18s var(--ease);
}
/* 手指跟随：**不改颜色**。原来这里有 brightness(1.12) saturate(1.08)，
   聚焦时整条弧被提亮 → 用户反馈"不点击时颜色对、一点就变"。
   聚焦感由「环带加粗外扩 + 光晕」表达，颜色保持与未聚焦时一致。 */
.ring-layer.active {
  filter: none;
}
.ring-cap {
  /* 弧两端的圆头：尺寸/位置/颜色全部由行内样式给出（.ring-cap 只是载体），
     这里补「定位 + 圆角 + 浮起阴影 + 过渡」，不要再加颜色属性，否则会和行内值打架。
     端帽是独立元素、不在 .ring-layer 的 mask 子树里，所以不会被环形遮罩裁掉。 */
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
  /* ⚠️ 不加任何阴影：阴影会在端帽外沿描出一圈暗边，看起来像"贴上去的圆片"。
     端帽与环带是同一个颜色（弧在端帽前沿就已到达终点色），不加阴影才能与环融为一体。
     环带自己的浮起感由 .ring-layer 的 --ring-lift 承担。 */
  transition: transform 0.18s var(--ease);
}
/* 手指跟随：被点中的环，两端端帽光晕加强 = 进度末端的"亮点"。
   ⚠️ 不要放大端帽（曾用 scale(1.28)，真机看着"端点偏大"、像贴了个圆点）：
   端帽直径必须始终等于环带宽度，选中感由环带凸起 + 光晕表达。 */
.ring-cap.active {
  /* 选中时同样不加阴影：凸起与光晕由环带与 .ring-halo 表达 */
}
/* 中心文字块是 270px 宽的横带，会盖住 3 点/9 点方向的环；它只显示文字，不该拦截触摸 */
.ring-center {
  pointer-events: none;
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
}
.ring-center-num {
  font-size: 64rpx;
  font-weight: 900;
  color: $text-main;
  line-height: 1;
  letter-spacing: -2rpx;
}
.ring-center-unit {
  margin-top: 2rpx;
  font-size: 20rpx;
  letter-spacing: 1rpx;
  /* 压淡一档：原来和 label 同色系但比 label 还亮，层级是反的 */
  color: $text-muted;
}
.ring-center-label {
  margin-top: 10rpx;
  font-size: 20rpx;
  /* 标签比单位更重要，抬一档；层级变成 大号数字 > 标签 > 单位 */
  color: $text-secondary;
}

/* 图例 */
.legend {
  margin-top: 24rpx;
}
.legend-item {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 16rpx 0;
  border-top: 1rpx solid $border-subtle;
}
.dot {
  width: 18rpx;
  height: 18rpx;
  border-radius: 50%;
}
/* 图例小圆点必须与同心环的弧用同一组令牌，否则「弧 vs 点」在某个主题下不同色。
   这三个是图形（18rpx 色块），走图形令牌：白底上 ≥3:1（WCAG 1.4.11）。
   --accent/--warm/--cool 是"色块填充"用的亮值，白天对白卡只有 2.83/2.52/4.03，不够。 */
.dot.steps {
  background: var(--accent-text);
}
.dot.calorie {
  background: var(--warm-graphic);
}
.dot.water {
  background: var(--cool-graphic);
}
.legend-main {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.legend-label {
  font-size: 24rpx;
  color: $text-secondary;
}
.legend-value {
  margin-top: 4rpx;
  font-size: 32rpx;
  font-weight: 700;
  color: $text-main;
}
.legend-goal {
  font-size: 22rpx;
  color: $text-muted;
  font-weight: 400;
}
.legend-pct {
  font-size: 24rpx;
  color: $text-muted;
}

/* ===== 通用卡片 ===== */
.card {
  margin-top: 20rpx;
  padding: 26rpx 24rpx;
  border-radius: var(--radius-card);
  background: $bg-card;
  border: 1rpx solid $border-subtle;

  box-shadow: var(--edge-top), var(--shadow-card);}
/* 合并卡里的小节标题（体重 / 体重趋势 / 近 7 天缺口），避免一整面墙 */
.sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: 26rpx;
  padding-top: 20rpx;
  border-top: 1rpx solid $border-subtle;
}
.sec-head.first {
  margin-top: 6rpx;
  padding-top: 0;
  border-top: none;
}
.sec-title {
  font-size: 26rpx;
  font-weight: 600;
  color: $text-main;
}
.sec-tag {
  font-size: 22rpx;
  color: $text-muted;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.card-title {
  font-size: 32rpx;
  font-weight: 700;
  color: $text-main;
}
.card-tag {
  font-size: 22rpx;
  color: $text-secondary;
}
.card-hint {
  display: block;
  margin-top: 14rpx;
  font-size: 22rpx;
  color: $text-muted;
  line-height: 1.6;
}
.card-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 20rpx;
}
.mini-btn {
  flex: 1;
  text-align: center;
  padding: 20rpx 0;
  border-radius: var(--radius-pill);
  font-size: 26rpx;
}
.mini-btn.primary {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 700;
}
.mini-btn.ghost {
  background: $bg-card-light;
  color: $text-main;
  border: 1rpx solid $border-subtle;
}

/* 减脂 */
.fat-row {
  display: flex;
  align-items: center;
  margin-top: 20rpx;
}
.fat-cell {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.fat-num {
  font-size: 40rpx;
  font-weight: 800;
  color: $text-main;
}
.fat-num.goal {
  color: var(--accent-text);
}
.fat-label {
  margin-top: 6rpx;
  font-size: 20rpx;
  color: $text-secondary;
}
.fat-arrow {
  font-size: 28rpx;
  color: $text-muted;
  padding: 0 8rpx;
}
.gap-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 22rpx;
  padding: 18rpx 20rpx;
  border-radius: 16rpx;
  background: $bg-card-light;
}
.gap-k {
  font-size: 24rpx;
  color: $text-secondary;
}
.gap-v {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--accent-text);
}
.gap-v.over {
  color: var(--warm-text);
}

/* 记体重 */
.weigh-row {
  display: flex;
  gap: 14rpx;
  margin-top: 18rpx;
}
.wi-input {
  flex: 1;
  height: 72rpx;
  padding: 0 20rpx;
  border-radius: var(--radius-ctl);
  background: $bg-card-light;
  color: $text-main;
  font-size: 26rpx;
  border: 1rpx solid $border-subtle;

  box-shadow: var(--inset-ctl);}
.wi-ph {
  color: $text-muted;
}
.wi-btn {
  padding: 0 30rpx;
  line-height: 72rpx;
  border-radius: $btn-radius;
  background: $brand-primary;
  color: var(--on-accent);
  font-size: 26rpx;
  font-weight: 700;
}

/* 体重趋势折线 */
.trend {
  margin-top: 22rpx;
}
.trend-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.trend-title {
  font-size: 26rpx;
  color: $text-secondary;
}
.trend-tag {
  font-size: 22rpx;
  color: $text-muted;
}
.trend-box {
  position: relative;
  height: 180rpx;
  margin-top: 10rpx;
  border-radius: 14rpx;
  background: var(--bg-card-2);
  border: 1rpx solid $border-subtle;
  overflow: hidden;
}
.trend-seg {
  position: absolute;
  height: 3rpx;
  /* 数据图形走「图形令牌」：白天对 trend-box 底 #f2f5f9，旧值 --accent 只有 2.27:1（含 0.85 透明度），
     改后 3.76:1；暗色下 6.24:1。WCAG 1.4.11 要求 3:1。 */
  background: var(--accent-text);
  opacity: 0.85;
  transform-origin: 0 50%;
  border-radius: 3rpx;
}
.trend-dot {
  position: absolute;
  width: 12rpx;
  height: 12rpx;
  margin-left: -6rpx;
  margin-top: -6rpx;
  border-radius: 50%;
  /* 白天对 #f2f5f9：旧 --accent 2.59:1 → 4.87:1；暗色 8.13:1 */
  background: var(--accent-text);
  /* 光晕原来写死 rgba(43,212,92,.22)（暗色主题的绿），白天会跟深绿的点本体打架；
     改用 --accent-soft-2 后随主题走（亮 rgba(18,177,74,.2) / 暗 rgba(43,212,92,.24)），
     alpha 从 .22 变 .2/.24，肉眼无差别；与 diet/profile 里用的也是同一个令牌，语义统一。 */
  box-shadow: 0 0 0 3rpx var(--accent-soft-2);
}
/* ===== 近 7 天数据：一张图，7 组 × 3 根细柱 ===== */
.wb-legend { display: flex; align-items: center; margin-bottom: 14rpx; }
.wb-lg { display: flex; align-items: center; margin-right: 26rpx; }
.wb-dot { width: 12rpx; height: 12rpx; border-radius: 6rpx; margin-right: 8rpx; }
.wb-lg-k { font-size: 22rpx; color: $text-secondary; margin-right: 8rpx; }
.wb-lg-v { font-size: 22rpx; color: $text-main; font-variant-numeric: tabular-nums; }

.wb-steps .wb-dot, .wb-b-steps { background: var(--accent-text); }
.wb-calorie .wb-dot, .wb-b-calorie { background: var(--warm-graphic); }
.wb-water .wb-dot, .wb-b-water { background: var(--cool-graphic); }

/* 顶部虚线 = 100% 目标线：柱高按百分比，所以顶边就是所有序列的 100% */
.wb-chart { display: flex; align-items: flex-end; border-top: 2rpx dashed $border-subtle; }
.wb-group { flex: 1; display: flex; flex-direction: column; align-items: center; }
.wb-bwrap { display: flex; align-items: flex-end; justify-content: center; height: 190rpx; }
.wb-b { width: 10rpx; margin: 0 2rpx; border-radius: 6rpx 6rpx 0 0; min-height: 2rpx; }
.wb-b.empty { background: $border-subtle; height: 2rpx !important; opacity: 0.6; }
.wb-x { font-size: 20rpx; color: $text-muted; margin-top: 8rpx; }
.wb-legend-note { margin-top: 4rpx; }
.wb-note { font-size: 20rpx; color: $text-muted; }

/* 体重管理三行（health.vue 没有通用的 .kv，这里自带一套） */
.wm-row { display: flex; align-items: baseline; justify-content: space-between; padding: 12rpx 0; border-bottom: 1rpx solid $border-subtle; }
.wm-k { font-size: 25rpx; color: $text-secondary; }
.wm-v { font-size: 25rpx; color: $text-main; font-variant-numeric: tabular-nums; }

/* ===== 体重历史（可删） ===== */
.wl-list { margin-top: 12rpx; }
.wl-item { display: flex; align-items: center; padding: 10rpx 0; border-bottom: 1rpx solid $border-subtle; }
.wl-date { flex: 1; font-size: 24rpx; color: $text-secondary; }
.wl-kg { font-size: 26rpx; color: $text-main; font-variant-numeric: tabular-nums; margin-right: 20rpx; }
.wl-del { font-size: 22rpx; color: $text-muted; }

.trend-empty {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  text-align: center;
  font-size: 22rpx;
  color: $text-muted;
}

/* 目标进度 */
.goal-bar {
  margin-top: 20rpx;
}
.goal-bar-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.goal-bar-k {
  font-size: 24rpx;
  color: $text-secondary;
}
.goal-bar-v {
  font-size: 26rpx;
  font-weight: 700;
  color: var(--accent-text);
}
.goal-track {
  height: 14rpx;
  margin-top: 10rpx;
  border-radius: 999rpx;
  background: var(--line);
  overflow: hidden;
}
.goal-fill {
  height: 100%;
  border-radius: 999rpx;
  /* 原来用 --accent-grad 渐变：白天左端 2.32:1、右端仅 1.47:1（对轨道 --line #e3e9f0）。
     改单色图形令牌后 4.35:1，暗色 7.14:1；同时也符合「平面、不堆渐变」的取向。 */
  background: var(--accent-text);

  box-shadow: inset 0 0 0 1rpx var(--accent-graphic-edge);}

/* 近 7 天缺口 */
.weekg {
  margin-top: 22rpx;
}
.weekg-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.weekg-title {
  font-size: 26rpx;
  color: $text-secondary;
}
.weekg-tag {
  font-size: 22rpx;
  color: $text-muted;
}
.weekg-bars {
  display: flex;
  align-items: flex-end;
  gap: 10rpx;
  height: 120rpx;
  margin-top: 12rpx;
}
.weekg-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
}
.weekg-bar {
  width: 26rpx;
  border-radius: 6rpx 6rpx 0 0;
}
/* 近 7 天缺口柱：负=缺口 绿、正=盈余 橙。柱体是数据图形，走图形令牌。
   白天对白卡：neg 旧 2.83 → 5.32:1，pos 旧 2.52 → 4.16:1（WCAG 1.4.11 需 3:1）。 */
.weekg-bar.neg {
  background: var(--accent-text);

  box-shadow: inset 0 0 0 1rpx var(--accent-graphic-edge);
}
.weekg-bar.pos {
  background: var(--warm-graphic);

  box-shadow: inset 0 0 0 1rpx var(--warm-graphic-edge);
}
.weekg-day {
  margin-top: 8rpx;
  font-size: 18rpx;
  color: $text-muted;
}

/* 饮水 */
.cups {
  display: flex;
  gap: 12rpx;
  margin-top: 20rpx;
}
.cup {
  flex: 1;
  height: 64rpx;
  border-radius: 12rpx;
  background: $bg-card-light;
  text-align: center;
  line-height: 64rpx;
  font-size: 28rpx;
  opacity: 0.4;
  border: 1rpx solid $border-subtle;
}
.cup.on {
  opacity: 1;
  border-color: rgba(74, 163, 255, 0.55);
}

/* flat-press:2026-11-06 */
.mini-btn:active,
.wi-btn:active,
.section-more:active {
  transform: scale(0.97);
  opacity: 0.9;
}
/* ⚠️ .ring-card **不能**放进上面的按下缩放分组：点击监听挂在整张卡上，
   一按环就整张卡缩到 97%（真机实测，用户反馈"按下之后整个卡片收缩"）。
   环的按压反馈由它自己的凸起 + 光晕承担。 */

/* ===== 喝水打卡（科学饮水）===== */
/* 喝水提醒开关（写清能力边界：App 后台有效、进程被杀后不响） */
.wt-remind { margin-top: 24rpx; padding-top: 20rpx; border-top: 1rpx solid $border-subtle; }
.wt-remind-row { display: flex; align-items: center; justify-content: space-between; }
.wt-remind-k { font-size: 26rpx; color: $text-main; }
.wt-switch {
  width: 76rpx;
  height: 44rpx;
  border-radius: 22rpx;
  background: $bg-card-deep;
  padding: 4rpx;
  box-sizing: border-box;
  transition: background 0.18s ease;
}
.wt-switch.on { background: $brand-primary; }
.wt-switch-dot {
  width: 36rpx;
  height: 36rpx;
  border-radius: 18rpx;
  background: #fff;
  transition: transform 0.18s ease;
}
.wt-switch.on .wt-switch-dot { transform: translateX(32rpx); }
.wt-remind-test {
  display: inline-block;
  margin-top: 12rpx;
  padding: 10rpx 22rpx;
  font-size: 22rpx;
  color: $text-main;
  background: $bg-card;
  border: 1rpx solid $border-subtle;
  border-radius: 999rpx;
}
.wt-remind-hint { display: block; margin-top: 8rpx; font-size: 20rpx; color: $text-muted; line-height: 1.5; }

.wt-gear {
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 8rpx 18rpx;
  border-radius: $pill-radius;
  background: $bg-card-deep;
}
.wt-gear-ico { font-size: 24rpx; color: $text-secondary; }
.wt-gear-txt { font-size: 22rpx; color: $text-secondary; }

.wt-nums {
  display: flex;
  align-items: baseline;
  gap: 10rpx;
  margin-top: 20rpx;
}
.wt-big {
  font-size: 66rpx;
  font-weight: 700;
  line-height: 1;
  color: $text-main;
  font-variant-numeric: tabular-nums;
}
.wt-of { font-size: 26rpx; color: $text-secondary; }
.wt-ml {
  margin-left: auto;
  font-size: 24rpx;
  color: $text-muted;
  font-variant-numeric: tabular-nums;
}

.wt-bar {
  height: 12rpx;
  margin-top: 16rpx;
  border-radius: $pill-radius;
  background: $bg-card-deep;
  overflow: hidden;
}
.wt-bar-in {
  height: 100%;
  border-radius: $pill-radius;
  background: $cool;
  transition: width 0.35s ease;

  box-shadow: inset 0 0 0 1rpx var(--accent-graphic-edge);}

.wt-actions {
  display: flex;
  align-items: center;
  gap: 24rpx;
  margin-top: 26rpx;
}
.wt-btn {
  flex: 0 0 240rpx;
  height: 132rpx;
  border-radius: $btn-radius;
  background: $brand-primary;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  transition: transform 0.12s ease, background 0.2s ease;
}
.wt-btn:active { transform: scale(0.97); }
.wt-btn.cooling { background: $bg-card-deep; }
.wt-btn-main {
  font-size: 34rpx;
  font-weight: 700;
  color: $on-accent;
  font-variant-numeric: tabular-nums;
}
.wt-btn.cooling .wt-btn-main { color: $text-muted; }
.wt-btn-sub { font-size: 20rpx; color: $on-accent; opacity: 0.75; }
.wt-btn.cooling .wt-btn-sub { color: $text-muted; opacity: 1; }

.wt-side { flex: 1; display: flex; flex-direction: column; gap: 6rpx; }
.wt-side-main { font-size: 26rpx; font-weight: 600; color: $text-main; }
.wt-side-sub { font-size: 21rpx; color: $text-muted; line-height: 1.4; }

/* ===== 喝水设置浮层 ===== */
/* mask 必须自己定义：diet.vue 里的 .mask 是 scoped，健康页取不到 */
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: var(--mask);
  z-index: var(--z-sheet); /* 令牌见 styles/theme.scss：999，须盖过 tabBar 的 998 */
  display: flex;
  align-items: flex-end;
}
.wt-sheet {
  position: relative;
  width: 100%;
  padding: 32rpx 28rpx calc(32rpx + env(safe-area-inset-bottom));
  /* 圆角与底色都交给全局 .glass：scoped 的 [data-v-xxx] 特异性更高，
     这里若再写 background 会把玻璃底静默覆盖掉（模糊还在、玻璃感没了）。 */
  border-radius: 32rpx 32rpx 0 0;
  max-height: 84vh;
  overflow-y: auto;
}
.wt-sheet-title {
  display: block;
  font-size: 32rpx;
  font-weight: 700;
  color: $text-main;
  margin-bottom: 22rpx;
}
.wt-label {
  display: block;
  font-size: 24rpx;
  color: $text-muted;
  margin: 20rpx 0 12rpx;
}
.wt-chips { display: flex; flex-wrap: wrap; gap: 14rpx; }
.wt-chip {
  padding: 14rpx 26rpx;
  border-radius: $pill-radius;
  background: $bg-card-deep;
  color: $text-secondary;
  font-size: 24rpx;
  font-variant-numeric: tabular-nums;
}
.wt-chip.on { background: $brand-primary; color: $on-accent; font-weight: 600; }
.wt-inp {
  margin-top: 14rpx;
  height: 80rpx;
  padding: 0 22rpx;
  border-radius: var(--radius-ctl);
  background: $bg-card-deep;
  color: $text-main;
  font-size: 26rpx;

  box-shadow: var(--inset-ctl);}
.wt-times { display: flex; align-items: center; gap: 18rpx; }
.wt-time {
  padding: 16rpx 30rpx;
  border-radius: $btn-radius;
  background: $bg-card-deep;
  color: $text-main;
  font-size: 28rpx;
  font-variant-numeric: tabular-nums;
}
.wt-dash { color: $text-muted; font-size: 24rpx; }
.wt-calc {
  margin-top: 24rpx;
  padding: 22rpx;
  border-radius: $btn-radius;
  background: $bg-card-deep;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}
.wt-calc-line { font-size: 22rpx; color: $text-muted; line-height: 1.5; }
.wt-calc-line.strong { font-size: 26rpx; font-weight: 700; color: $accent-text; }
.wt-calc-line.sub { color: $warm-text; }
.wt-sheet-actions { display: flex; gap: 20rpx; margin-top: 30rpx; }
.wt-sheet-actions .mini-btn { flex: 1; text-align: center; 
  border-radius: var(--radius-pill);}

</style>
