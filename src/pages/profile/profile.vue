<template>
  <view
    class="page"
    :class="themeClass"
    :style="paletteStyle"
    @touchstart="onSwipeStart"
    @touchend="onSwipeEnd"
  >
    <!-- 实验功能：页面常驻（页面栈）+ 主题诊断。放在**页面最顶部**，避免被底部 tabbar 挡住找不到 -->
    <view class="card">
      <view class="card-head">
        <text class="card-title">实验功能</text>
      </view>
      <view class="demo-row">
        <text class="demo-k">页面常驻</text>
        <switch :checked="stackOn" color="var(--accent)" @change="onStackSwitch" />
      </view>
      <text class="hint">页面常驻**默认关闭**（当前走稳定的旧切换方式）。打开后三个主页面常驻内存、切换不再重建；该功能在真机上还没验证通过，出问题请立刻关掉。</text>
      <view class="demo-row">
        <text class="demo-k">主题诊断</text>
        <text class="demo-v">{{ themeDiag }}</text>
      </view>
      <text class="hint">显示：模式 / 当前主题 / 三路系统取值（cfg=系统配置 uiMode，nav=plus.navigator，uni=uni 系统信息）。选了「跟随系统」却不变时，把这一行原文发我。</text>
    </view>
    <!-- 顶部合并卡：账号（三态判定在 auth-guard 的 accountCardState，模板不写判断）+ 身体信息 -->
    <view class="card">
      <view class="acard" v-if="accountCard">
        <view class="acard-avatar">{{ avatarText }}</view>
        <view class="acard-main">
          <text class="acard-title">{{ accountCard.title }}</text>
          <text class="acard-note">{{ accountCard.syncNote }}</text>
        </view>
        <text class="acard-btn glass-btn" @click="openAccount">{{ accountCard.action }}</text>
      </view>
      <view class="acard-split" v-if="accountCard"></view>

      <!-- 身体信息：默认折叠成一行摘要，点「编辑」展开原表单 -->
      <view class="card-head">
        <text class="card-title">身体信息</text>
        <text class="body-toggle" v-if="editing" @click="editing = false">收起</text>
        <text class="card-extra" v-else>用于推算基础代谢与目标</text>
      </view>

      <!-- 摘要行（收起时才有）：缺的字段直接跳过，不出现空档 -->
      <view class="body-sum" v-show="!editing">
        <text class="body-sum-text">{{ bodySummary || '点右侧「编辑」补全资料' }}</text>
        <text class="body-sum-edit" @click="editing = true">编辑</text>
      </view>

      <!-- 表单：用 v-show 而不是 v-if —— 填一半点「收起」再展开，输入不能丢 -->
      <view v-show="editing">
        <view class="field">
          <text class="field-label">性别</text>
          <view class="seg">
            <view class="seg-item" :class="{ on: form.sex === 'male' }" @click="form.sex = 'male'">男</view>
            <view class="seg-item" :class="{ on: form.sex === 'female' }" @click="form.sex = 'female'">女</view>
          </view>
        </view>

        <view class="field">
          <text class="field-label">年龄</text>
          <input class="field-inp" type="number" v-model="form.age" placeholder="如 25" placeholder-class="ph" />
          <text class="field-unit">岁</text>
        </view>
        <view class="field">
          <text class="field-label">身高</text>
          <input class="field-inp" type="digit" v-model="form.height" placeholder="如 175" placeholder-class="ph" />
          <text class="field-unit">cm</text>
        </view>
        <view class="field">
          <text class="field-label">体重</text>
          <input class="field-inp" type="digit" v-model="form.weight" placeholder="如 70" placeholder-class="ph" />
          <text class="field-unit">kg</text>
        </view>
        <view class="field">
          <text class="field-label">体脂率</text>
          <input
            class="field-inp"
            type="digit"
            v-model="form.bodyFat"
            placeholder="不填则按身高年龄估算"
            placeholder-class="ph"
          />
          <text class="field-unit">%</text>
        </view>
        <view class="field">
          <text class="field-label">活动量</text>
          <picker :range="activityLabels" :value="activityIndex" @change="onActivityChange">
            <view class="picker-value">{{ activityLabels[activityIndex] }}</view>
          </picker>
        </view>

        <text class="hint">{{ bmrHint }}</text>
        <view class="btn glass-btn" @click="saveBodyInfo">保存并计算</view>
      </view>
    </view>

    <!-- 计算成果 -->
    <view class="card">
      <text class="card-title">计算成果</text>
      <view class="big-num-row">
        <text class="big-num num">{{ bmr }}</text>
        <text class="big-unit">kcal / 天（基础代谢 BMR）</text>
      </view>
      <view class="kv"><text class="kv-k">瘦体重</text><text class="kv-v">{{ leanMass || '—' }} kg</text></view>
      <view class="kv">
        <text class="kv-k">BMI</text>
        <text class="kv-v">{{ bmi || '—' }} {{ bmiTag ? '（' + bmiTag + '）' : '' }}</text>
      </view>
      <view class="kv"><text class="kv-k">活动系数</text><text class="kv-v">{{ form.activity }}</text></view>
      <view class="kv">
        <text class="kv-k">每日总消耗 TDEE</text>
        <text class="kv-v strong">{{ tdee }} kcal</text>
      </view>
      <text class="hint">TDEE = BMR × 活动系数，不含运动；运动消耗在「运动」页记录后叠加。</text>
    </view>

    <!-- 每日目标 -->
    <view class="card">
      <view class="card-head">
        <text class="card-title">每日目标</text>
        <text class="rec-btn glass-btn-ghost" @click="applyRecommend">一键推荐</text>
      </view>
      <view class="field">
        <text class="field-label">热量</text>
        <input class="field-inp" type="number" v-model="goals.calorie" placeholder="留空则不设" placeholder-class="ph" />
        <text class="field-unit">kcal</text>
      </view>
      <view class="field">
        <text class="field-label">饮水</text>
        <input class="field-inp" type="number" v-model="goals.water" placeholder="如 8" placeholder-class="ph" />
        <text class="field-unit">杯</text>
      </view>
      <view class="field">
        <text class="field-label">蛋白质</text>
        <input class="field-inp" type="number" v-model="goals.protein" placeholder="如 120" placeholder-class="ph" />
        <text class="field-unit">g</text>
      </view>
      <view class="field">
        <text class="field-label">目标体重</text>
        <input class="field-inp" type="digit" v-model="goals.weight" placeholder="如 68" placeholder-class="ph" />
        <text class="field-unit">kg</text>
      </view>
      <view class="btn glass-btn" @click="saveGoalInfo">保存目标</view>
    </view>

    <!-- 数据同步：本地优先；每天第一次打开自动同步到云端，另有手动按钮 -->
    <view class="card">
      <view class="card-head">
        <text class="card-title">数据同步</text>
        <text class="card-extra">{{ syncStateText }}</text>
      </view>
      <text class="hint">数据存在这台手机上；每天第一次打开会自动同步到云端，换手机登录同一个账号就能恢复。</text>

      <view class="data-actions">
        <view class="data-btn glass-btn" :class="{ busy: syncing }" @click="doSync">
          {{ syncing ? '同步中…' : '立即同步' }}
        </view>
      </view>

      <text class="data-note" v-if="syncNote">{{ syncNote }}</text>
      <text class="data-limit">同步内容：健康信息、最近 3 个月运动历史、三环近 7 天数据；不含账号口令与地图缓存。</text>
    </view>

    <!-- 外观：白天 / 黑夜 -->
    <view class="card">
      <view class="card-head">
        <text class="card-title">外观</text>
      <view class="sched-row" v-if="themeMode === 'auto'">
        <text class="sched-k">深色开始</text>
        <view class="sched-step" @click="bumpSchedule('darkStart', -1)">−</view>
        <text class="sched-v num">{{ pad2(schedule.darkStart) }}:00</text>
        <view class="sched-step" @click="bumpSchedule('darkStart', 1)">＋</view>
      </view>
      <view class="sched-row" v-if="themeMode === 'auto'">
        <text class="sched-k">浅色开始</text>
        <view class="sched-step" @click="bumpSchedule('lightStart', -1)">−</view>
        <text class="sched-v num">{{ pad2(schedule.lightStart) }}:00</text>
        <view class="sched-step" @click="bumpSchedule('lightStart', 1)">＋</view>
      </view>
      <text class="hint" v-if="themeMode === 'auto'">定时切换：到点自动换深浅（默认 19:00 深色 → 07:00 浅色）。</text>
        <text class="card-extra">白天 / 黑夜</text>
      </view>
      <view class="tseg">
        <view
          class="tseg-item"
          :class="{ on: themeMode === opt.value }"
          v-for="opt in themeOptions"
          :key="opt.value"
          @click="chooseTheme(opt.value)"
        >
          <text class="tseg-icon">{{ opt.icon }}</text>
          <text class="tseg-label">{{ opt.label }}</text>
        </view>
      </view>
      <text class="hint">选「跟随系统」时，会随手机的深色模式自动切换。</text>

      <!-- 配色方案：六套，写入 fh_palette 并注入 CSS 变量（真实页面与 APK 生效） -->
      <view class="pseg-head">
        <text class="pseg-title">配色</text>
        <text class="pseg-cur">{{ paletteLabel }}</text>
      </view>
      <view class="pseg">
        <view
          class="pseg-item"
          :class="{ on: paletteKey === o.key }"
          v-for="o in paletteOptions"
          :key="o.key"
          @click="choosePalette(o.key)"
        >
          <view class="pseg-dot" :style="{ background: o.dot }"></view>
          <text class="pseg-label">{{ o.label }}</text>
        </view>
      </view>
      <text class="hint">配色会应用到全部页面（含运动、饮食、我的），下次打开仍然生效。</text>
    </view>

    <splash-overlay v-if="splashOn" @done="splashOn = false" />

    <!-- 演示账号专属：直接改三环的三个值，看三环各种状态 -->
    <view class="card demo-card" v-if="isDemo">
      <view class="card-head">
        <text class="card-title">演示数据（测试账号）</text>
        <text class="card-extra" @click="clearDemo">恢复真实数据</text>
      </view>
      <view class="demo-row">
        <text class="demo-k">步数</text>
        <slider class="demo-slider" :value="demo.steps" :min="0" :max="20000" :step="500" @change="onDemo('steps', $event)" />
        <text class="demo-v num">{{ demo.steps }}</text>
      </view>
      <view class="demo-row">
        <text class="demo-k">运动热量</text>
        <slider class="demo-slider" :value="demo.exercise" :min="0" :max="600" :step="10" @change="onDemo('exercise', $event)" />
        <text class="demo-v num">{{ demo.exercise }}</text>
      </view>
      <view class="demo-row">
        <text class="demo-k">饮水</text>
        <slider class="demo-slider" :value="demo.water" :min="0" :max="12" :step="1" @change="onDemo('water', $event)" />
        <text class="demo-v num">{{ demo.water }}</text>
      </view>
      <text class="hint">拖动即可，回到健康页就能看到三环变化（只影响本机显示，不改传感器真值）。</text>
    </view>
    <app-feedback />

    <app-tabbar current="profile" />  </view>
</template>

<script>
import AppTabbar from '@/components/app-tabbar.vue'
import SplashOverlay from '@/components/splash-overlay.vue'
import { shouldShowSplash } from '@/utils/splash.js'
import {
  getBody, saveBody, getGoals, saveGoals, hasBodyData, getStoredBody,
} from '@/utils/body-store.js'
import {
  ACTIVITY_OPTIONS, calcBMR, calcBMI, calcLeanMass, calcTDEE, recommendGoals,
  bmiLabel as bmiTagOf,
} from '@/utils/body-calc.js'
import { THEME_OPTIONS, setThemeMode, systemThemeProbe, getSchedule, setSchedule } from '@/utils/theme.js'
import { getPalette, setPalette, paletteOptions } from '@/utils/palette-apply.js'
import { accountCardState, listAccounts, getSession } from '@/utils/auth-guard.js'
import { syncNow, getSyncState } from '@/utils/sync-client.js'
import { cloudSession, apiLogout } from '@/utils/account-api.js'
import { isApiConfigured } from '@/config/api-config.js'

/** 活动量标签去掉括号说明：'中度活动（每周 3–5 次）' → '中度活动' */
function shortActivityLabel(label) {
  return String(label || '').replace(/（[^）]*）/g, '')
}

export default {
  components: { SplashOverlay, AppTabbar },
  data() {
    return {
      navKey: 'profile',
      demo: { steps: 4000, exercise: 150, water: 4 },
      stackOn: false, // 实验：页面常驻（页面栈）
      schedule: { darkStart: 19, lightStart: 7 },
      splashOn: shouldShowSplash(),
      themeOptions: THEME_OPTIONS,
      paletteKey: getPalette(),
      paletteOptions: paletteOptions(),
      form: { sex: 'male', age: '', height: '', weight: '', bodyFat: '', activity: 1.2 },
      goals: { calorie: '', water: 8, protein: '', weight: '' },
      activityLabels: ACTIVITY_OPTIONS.map((o) => o.label),
      // 账号入口卡状态（onShow → reload 时重读，从注册页返回立刻反映）
      accountCard: null,
      syncing: false,
      syncNote: '',
      syncState: getSyncState(),
      // 身体信息：展开/收起。初值直接按"本机填过没有"定 —— 放在 data 里而不是 onShow，
      // 是为了避免老用户进页面时先闪一帧展开表单。没填过 → 默认展开。
      editing: !hasBodyData(),
      // 数据卡：导出/导入状态
    }
  },
  computed: {
    /** 只有演示账号（手机号尾号 8088 / 用户名「演示账号」）才显示演示面板 */
    /** 主题诊断：模式 / 当前主题 / 系统实际深浅（用户反馈"跟随系统还是没做好"，用这行定位） */
    themeDiag() {
      try {
        return `${this.themeMode} / ${this.theme} / ${systemThemeProbe()}`
      } catch (e) {
        return '-'
      }
    },
    isDemo() {
      try {
        // 云端会话（尾号 / 用户名）或本机账号（完整手机号）任一命中即可
        const cs = cloudSession()
        if (cs && (cs.phoneTail === '8088' || cs.username === '演示账号')) return true
        const ls = getSession()
        if (ls && ls.phone && String(ls.phone).slice(-4) === '8088') return true
        return false
      } catch (e) {
        return false
      }
    },
    /** 同步状态一句话：没登录 / 未配置 / 上次成功时间 / 上次失败 */
    syncStateText() {
      if (!isApiConfigured()) return '仅本地'
      if (!cloudSession()) return '未登录'
      const st = this.syncState || {}
      if (st.lastOk === true && st.lastSyncAt) return '已同步'
      if (st.lastOk === false) return '上次失败'
      return '未同步'
    },
    paletteLabel() {
      const hit = this.paletteOptions.filter((o) => o.key === this.paletteKey)[0]
      return hit ? hit.label : ''
    },
    /** 头像圆标：有手机号取后两位，没有就用「我」 */
    avatarText() {
      const phone = (this.accountCard && this.accountCard.phone) || ''
      return phone ? phone.slice(-2) : '我'
    },
    /**
     * 收起态摘要：缺的字段直接跳过，不留空档。
     * 性别与活动量只在"至少填了一个数值字段"时才带上 —— 否则新人会看到「男 · 中度活动」这种
     * 其实什么都没填的假摘要（它们有默认值）。
     */
    bodySummary() {
      const weight = Number(this.form.weight)
      const height = Number(this.form.height)
      const age = Number(this.form.age)
      const parts = []
      if (weight > 0) parts.push(weight + ' kg')
      if (height > 0) parts.push(height + ' cm')
      if (age > 0) parts.push(age + ' 岁')
      if (!parts.length) return ''
      parts.push(this.form.sex === 'female' ? '女' : '男')
      const label = this.activityLabels[this.activityIndex]
      if (label) parts.push(shortActivityLabel(label))
      return parts.join(' · ')
    },
    activityIndex() {
      const i = ACTIVITY_OPTIONS.findIndex((o) => Number(o.value) === Number(this.form.activity))
      return i < 0 ? 0 : i
    },
    bmrInfo() {
      return calcBMR(this.form)
    },
    bmr() {
      return this.bmrInfo.value
    },
    bmrHint() {
      const f = this.bmrInfo.formula
      if (f === 'katch') return '已按体脂率用 Katch-McArdle 公式计算（更准）'
      if (f === 'mifflin') return '未填体脂率，用 Mifflin-St Jeor 公式按身高/年龄/性别估算'
      return '填上体重，再加身高年龄（或体脂率）就能算出基础代谢'
    },
    leanMass() {
      return calcLeanMass(this.form.weight, this.form.bodyFat)
    },
    bmi() {
      return calcBMI(this.form.weight, this.form.height)
    },
    bmiTag() {
      return bmiTagOf(this.bmi)
    },
    tdee() {
      return calcTDEE(this.bmr, this.form.activity, 0)
    },
  },
  created() {
    try {
      this.schedule = getSchedule()
    } catch (e) {
      /* ignore */
    }
    try {
      this.stackOn = isStackEnabled()
    } catch (e) {
      /* ignore */
    }
  },
  onShow() {
    try {
      this.stackOn = isStackEnabled()
    } catch (e) {
      /* ignore */
    }
    this.reload()
  },
  methods: {
    /** 真正的开关控件（之前只是一行文字，没有可点的开关 —— 用户找不到） */
    onStackSwitch(e) {
      const next = !!(e && e.detail && e.detail.value)
      setStackEnabled(next)
      // 回读校验：写盘失败的话开关会"切走再回来就回退"（用户实测）
      const back = isStackEnabled()
      this.stackOn = back
      this.$toast({
        title: back === next ? (next ? '已开启页面常驻' : '已恢复默认切换') : '开关没存上，请再点一次',
        icon: 'none',
      })
    },
    toggleStack() {
      const next = !this.stackOn
      setStackEnabled(next)
      this.stackOn = next
      this.$toast({ title: next ? '已开启页面常驻' : '已恢复默认切换', icon: 'none' })
    },
    /** 拖动滑块：写进本机覆盖值（健康页读它来画三环） */
    onDemo(key, e) {
      const v = e && e.detail && e.detail.value != null ? Number(e.detail.value) : Number(e)
      this.demo = { ...this.demo, [key]: v }
      try {
        uni.setStorageSync('fh_demo_override', JSON.stringify(this.demo))
      } catch (err) {
        /* ignore */
      }
      this.$toast({ title: '已生效，回健康页看三环', icon: 'none' })
    },
    clearDemo() {
      try {
        uni.removeStorageSync('fh_demo_override')
      } catch (e) {
        /* ignore */
      }
      this.$toast({ title: '已恢复真实数据', icon: 'none' })
    },
    // 切换白天/黑夜（mixin 提供 themeMode；setThemeMode 负责持久化 + 广播）
    /** 切换配色：写存储 + 立即注入（不用重进页面） */
    choosePalette(key) {
      if (setPalette(key)) this.paletteKey = key
    },
    chooseTheme(v) {
      setThemeMode(v)
      const hit = THEME_OPTIONS.filter((o) => o.value === v)[0]
      this.$toast({ title: '外观：' + (hit ? hit.label : v), icon: 'none' })
    },
    reload() {
      // 用 getStoredBody()（只含真实填过的字段）而不是 getBody()（带 60kg/170cm/25 岁兜底值）：
      // 否则新用户一进来，表单与摘要上就凭空出现"60 kg · 170 cm · 25 岁"这种假数据。
      const body = getStoredBody()
      this.form = {
        sex: body.sex || 'male',
        age: body.age,
        height: body.height,
        weight: body.weight,
        bodyFat: body.bodyFat,
        activity: body.activity || 1.2,
      }
      const g = getGoals()
      this.goals = {
        calorie: g.calorie ? String(g.calorie) : '',
        water: g.water,
        protein: g.protein ? String(g.protein) : '',
        weight: g.weight ? String(g.weight) : '',
      }
      // 账号入口卡：onShow → reload 会重读，用户从注册页返回时这里立刻变
      this.accountCard = accountCardState({ accounts: listAccounts(), session: getSession() })
    // 云端已登录时，账号卡直接显示云端身份（用户名 + 手机号末四位）
    const cs = cloudSession()
    if (cs && cs.token) {
      this.accountCard = Object.assign({}, this.accountCard, {
        mode: 'signed',
        title: (cs.username ? cs.username + ' · ' : '') + (cs.phoneTail ? '尾号 ' + cs.phoneTail + ' · ' : '') + '已登录',
        action: '管理',
        cloud: true,
      })
    }
    },
    /** 进注册页（同一个页面按自身状态渲染注册表单 / 登录表单 / 已登录态） */
    /** 手动同步：拉云端 → 并进本地 → 推回云端 */
    async doSync() {
      if (this.syncing) return
      if (!isApiConfigured()) {
        this.syncNote = '云端还没配置，数据只存在这台手机上'
        return
      }
      if (!cloudSession()) {
        this.syncNote = '先登录账号，才能同步到云端'
        return
      }
      this.syncing = true
      this.syncNote = ''
      try {
        const r = await syncNow()
        this.syncState = getSyncState()
        this.syncNote = r.ok
          ? `已同步${r.pulled ? '，从云端恢复 ' + r.pulled + ' 项' : ''}`
          : '同步失败：' + (r.error === 'network_error' ? '网络不通' : r.error)
      } finally {
        this.syncing = false
      }
    },
    openAccount() {
      uni.navigateTo({
        url: '/pages/register/register',
        fail: () => this.$toast({ title: '打不开注册页', icon: 'none' }),
      })
    },
    onActivityChange(e) {
      const opt = ACTIVITY_OPTIONS[Number(e.detail.value)]
      if (opt) this.form.activity = opt.value
    },
    saveBodyInfo() {
      saveBody({
        sex: this.form.sex,
        age: this.form.age,
        height: this.form.height,
        weight: this.form.weight,
        bodyFat: this.form.bodyFat,
        activity: this.form.activity,
      })
      this.reload()
      // 保存成功后自动收起；摘要行由 form 实时派生，会同时更新
      this.editing = false
      this.$toast({ title: '已保存', icon: 'success' })
    },
    saveGoalInfo() {
      saveGoals({
        calorie: this.goals.calorie,
        water: this.goals.water,
        protein: this.goals.protein,
        weight: this.goals.weight,
      })
      this.reload()
      this.$toast({ title: '已保存', icon: 'success' })
    },
    applyRecommend() {
      const r = recommendGoals({
        tdee: this.tdee,
        bmr: this.bmr,
        weightKg: this.form.weight,
        targetWeight: this.goals.weight,
      })
      if (!r.calorie) {
        this.$toast({ title: '先填身体信息', icon: 'none' })
        return
      }
      this.goals.calorie = String(r.calorie)
      this.goals.water = r.water
      this.goals.protein = String(r.protein)
      this.saveGoalInfo()
    },

  },
}
</script>

<style lang="scss" scoped>
.demo-card {
  margin: 20rpx 24rpx 0;
}
.demo-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 12rpx;
}
.demo-k {
  width: 130rpx;
  font-size: 24rpx;
  color: $text-muted;
}
.demo-slider {
  flex: 1;
  margin: 0;
}
.demo-v {
  width: 110rpx;
  text-align: right;
  font-size: 26rpx;
  color: $text-main;
}

.page {
  min-height: 100vh;
  padding-top: calc(var(--status-bar-height) + 16rpx);
  padding-bottom: 220rpx; // 让出底部 tabBar 的高度，避免最后一张卡被压住
  background: $bg-page;
}
.card {
  margin: 20rpx 24rpx 0;
  padding: $card-pad;
  border-radius: var(--radius-card);
  background: $bg-card;
  border: 1rpx solid $border-subtle;

  box-shadow: var(--edge-top), var(--shadow-card);}
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.card-title {
  font-size: $card-title-font;
  font-weight: 700;
  color: $text-main;
}
.card-extra {
  font-size: 22rpx;
  color: $text-secondary;
}
.field {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 18rpx 0;
  border-bottom: 1rpx solid $border-subtle;
}
.field-label {
  width: 150rpx;
  font-size: 26rpx;
  color: $text-secondary;
}
.field-inp {
  flex: 1;
  height: 60rpx;
  font-size: 28rpx;
  color: $text-main;
  text-align: right;

  border-radius: var(--radius-ctl);
  box-shadow: var(--inset-ctl);}
.ph {
  color: $text-muted;
}
.field-unit {
  font-size: 24rpx;
  color: $text-muted;
  min-width: 60rpx;
  text-align: right;
}
.seg {
  display: flex;
  gap: 12rpx;
}
.seg-item {
  padding: 10rpx 28rpx;
  border-radius: 999rpx;
  background: $bg-card-light;
  color: $text-secondary;
  font-size: 26rpx;
  border: 1rpx solid $border-subtle;
}
.seg-item.on {
  color: var(--on-accent);
  background: $brand-primary;
  font-weight: 700;
  border-color: transparent;
}
.picker-value {
  font-size: 28rpx;
  color: $text-main;
  text-align: right;
}
.hint {
  display: block;
  margin-top: 14rpx;
  font-size: 22rpx;
  color: $text-muted;
  line-height: 1.5;
}
/* ⚠️ 不写 background / border-radius / box-shadow：scoped 的 [data-v-xxx] 特异性高于全局
   .glass-btn，写了会把玻璃层静默吃掉（不报错、构建也不警告）。底色/圆角/投影都由 glass-btn 给。 */
.btn {
  margin-top: 22rpx;
  text-align: center;
  padding: 22rpx 0;
  color: var(--on-accent);
  font-size: $btn-font-lg;
  font-weight: 700;
}
.big-num-row {
  display: flex;
  align-items: baseline;
  gap: 12rpx;
  margin-top: 12rpx;
}
.big-num {
  font-size: 64rpx;
  font-weight: 800;
  color: var(--text-1);
  line-height: 1;
}
.big-unit {
  font-size: 22rpx;
  color: $text-secondary;
}
.kv {
  display: flex;
  justify-content: space-between;
  margin-top: 16rpx;
}
.kv-k {
  font-size: 26rpx;
  color: $text-secondary;
}
.kv-v {
  font-size: 26rpx;
  color: $text-main;
}
.kv-v.strong {
  color: var(--warm-text);
  font-weight: 700;
}
.rec-btn {
  font-size: 24rpx;
  color: var(--accent-text);
  padding: 8rpx 20rpx;
}

/* flat-press:2026-11-06 */
.btn:active,
.rec-btn:active,
.row:active {
  transform: scale(0.97);
  opacity: 0.9;
}
/* theme-seg:2026-11-06 */
/* 配色选择器 */
.pseg-head { display: flex; align-items: baseline; justify-content: space-between; margin-top: 26rpx; }
.pseg-title { font-size: 26rpx; color: $text-main; font-weight: 600; }
.pseg-cur { font-size: 22rpx; color: $text-muted; }
.pseg { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 14rpx; }
.pseg-item {
  display: flex;
  align-items: center;
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  background: $bg-card;
  border: 1rpx solid $border-subtle;
}
.pseg-item.on { border-color: var(--accent); background: var(--accent-soft); }
.pseg-dot { width: 20rpx; height: 20rpx; border-radius: 10rpx; margin-right: 10rpx; }
.pseg-label { font-size: 23rpx; color: $text-main; }
.pseg-item.on .pseg-label { font-weight: 600; }

.tseg {
  display: flex;
  gap: 6rpx;
  margin-top: 18rpx;
  padding: 6rpx;
  border-radius: 999rpx;
  background: var(--bg-card-2);
  border: 1rpx solid var(--line);
}
.sched-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 16rpx;
}
.sched-k {
  flex: 1;
  font-size: 26rpx;
  color: $text-main;
}
.sched-step {
  width: 56rpx;
  height: 56rpx;
  line-height: 52rpx;
  text-align: center;
  border-radius: 50%;
  background: var(--bg-card-2);
  border: 1rpx solid $border-subtle;
  font-size: 30rpx;
  color: $text-main;
}
.sched-v {
  width: 110rpx;
  text-align: center;
  font-size: 28rpx;
  color: $text-main;
}

.tseg-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
  padding: 16rpx 0;
  border-radius: 999rpx;
  transition: background-color 0.18s var(--ease), color 0.18s var(--ease),
    transform 0.12s var(--ease);
}
.tseg-item:active {
  transform: scale(0.97);
}
.tseg-icon {
  font-size: 28rpx;
  line-height: 1.1;
}
.tseg-label {
  font-size: 22rpx;
  color: var(--text-2);
}
.tseg-item.on {
  background: var(--accent);
}
.tseg-item.on .tseg-label {
  color: var(--on-accent);
  font-weight: 700;
}

/* ===== 账号入口卡（2026-11-20）：随机账号 / 已注册 / 已登录 ===== */
.acard {
  display: flex;
  align-items: center;
  gap: 18rpx;
}
/* 账号行与身体信息之间的分隔线（账号状态未就绪时整行不渲染，分隔线也一起隐藏）。
   用 --line-strong 而不是 --line：黑夜主题下 --line 压在 --bg-card 上几乎看不见，
   而把 --line 加到 2rpx 又显得笨重 —— 加深一档比加粗干净（2026-11-20 实测结论）。 */
.acard-split {
  height: 1rpx;
  margin: 22rpx 0 18rpx;
  background: $border-strong;
}
.acard-avatar {
  width: 76rpx;
  height: 76rpx;
  line-height: 76rpx;
  text-align: center;
  border-radius: 999rpx;
  background: var(--accent-soft);
  border: 1rpx solid var(--accent-soft-2);
  color: var(--accent-text);
  font-size: 26rpx;
  font-weight: 800;
}
.acard-main {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.acard-title {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--text-1);
}
.acard-note {
  margin-top: 6rpx;
  font-size: 20rpx;
  color: var(--text-3);
}
.acard-btn {
  font-size: 24rpx;
  font-weight: 700;
  color: var(--on-accent);
  padding: 12rpx 26rpx;
  transition: transform 0.12s var(--ease), opacity 0.18s var(--ease);
}
.acard-btn:active {
  transform: scale(0.96);
  opacity: 0.9;
}

/* ===== 身体信息：收起态摘要行 + 展开/收起控件（2026-11-20） ===== */
.body-sum {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 4rpx 0 2rpx;
}
.body-sum-text {
  flex: 1;
  font-size: 28rpx;
  font-weight: 600;
  color: var(--text-1);
  line-height: 1.4;
}
/* 「编辑」用胶囊，和账号卡右上角那个按钮同一族 */
.body-sum-edit {
  font-size: 24rpx;
  font-weight: 700;
  color: var(--on-accent);
  background: var(--accent);
  padding: 10rpx 24rpx;
  border-radius: var(--radius-ctl);
  transition: transform 0.12s var(--ease), opacity 0.18s var(--ease);

  box-shadow: var(--inset-ctl);}
.body-sum-edit:active {
  transform: scale(0.96);
  opacity: 0.9;
}
/* 展开态的「收起」是次要操作，用描边胶囊，不与主按钮抢注意力 */
.body-toggle {
  font-size: 24rpx;
  color: var(--accent-text);
  padding: 8rpx 20rpx;
  border-radius: 999rpx;
  border: 1rpx solid var(--accent-soft-2);
}

/* ===== 数据卡：导出 / 导入备份文件（2026-11-20，替代旧的剪贴板方案） ===== */
.data-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 18rpx;
}
.data-btn {
  flex: 1;
  text-align: center;
  padding: 20rpx 0;
  color: var(--on-accent);
  font-size: $btn-font;
  font-weight: 700;
  transition: transform 0.12s var(--ease), opacity 0.18s var(--ease);
}
.data-btn.ghost {
  background: $bg-card-light;
  color: $text-main;
  border: 1rpx solid $border-subtle;
}
.data-btn.busy {
  opacity: 0.6;
}
.data-btn:active {
  transform: scale(0.97);
  opacity: 0.92;
}
/* App 端的"读本机最近一次导出"：小字按钮 */
.data-link {
  display: block;
  margin-top: 14rpx;
  font-size: 22rpx;
  color: var(--accent-text);
  text-decoration: underline;
}
/* 导出/导入结果行；文件路径可能很长，允许断行 */
.data-note {
  display: block;
  margin-top: 12rpx;
  font-size: 22rpx;
  color: $text-secondary;
  line-height: 1.5;
  word-break: break-all;
}
.data-note.warn {
  color: var(--warm-text);
}
/* 能力边界：这一行不能省 */
.data-limit {
  display: block;
  margin-top: 14rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid $border-subtle;
  font-size: 20rpx;
  color: $text-muted;
  line-height: 1.5;
}
</style>
