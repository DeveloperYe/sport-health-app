<template>
  <view class="page" :class="themeClass" :style="paletteStyle">
    <!-- 二级页没有原生导航栏了，自带返回头 -->
    <view class="page-back">
      <view class="back-btn" @click="goBack">
        <text class="back-ico">‹</text>
        <text class="back-txt">返回</text>
      </view>
      <text class="page-name">离线底图</text>
      <view class="back-ph"></view>
    </view>
    <!-- 当前状态 -->
    <view class="card hero">
      <view class="hero-top">
        <view class="hero-l">
          <text class="hero-label">当前底图</text>
          <text class="hero-city">{{ currentName }}</text>
        </view>
        <view class="hero-r">
          <text class="hero-count">{{ installedCount }} 个城市</text>
          <text class="hero-size">{{ installedSizeText }}</text>
        </view>
      </view>
      <view class="hero-acts">
        <view class="mini-btn" @click="retest">重测线路</view>
        <view class="mini-btn ghost" @click="goSport">去运动页看</view>
      </view>
      <text class="hero-speed" v-if="speedLine">{{ speedLine }}</text>
      <text class="hero-speed" v-else>下载时会自动测速，选最快的加速线路</text>
      <text class="hero-speed">测速通道：{{ transport || '…' }}</text>
    </view>

    <!-- 城市列表 -->
    <view class="card">
      <view class="list-head">
        <text class="card-title">选择城市</text>
        <text class="list-meta">{{ list.length }} / {{ totalCount }}</text>
      </view>
      <input class="inp" v-model="kw" placeholder="搜城市名 / 省份 / 区号" placeholder-class="inp-ph" />
      <view class="city-list">
        <view class="city-row" v-for="c in list" :key="c.adcode">
          <view class="row-line">
            <view class="row-l">
              <text class="row-name">{{ c.name }}</text>
              <text class="row-sub">{{ c.province }} · {{ fmtSize(c.bytes) }}{{ verifyText(c.adcode) }}</text>
            </view>
            <view class="row-r">
              <view v-if="isCur(c.adcode)" class="tag tag-cur">使用中</view>
              <view v-else-if="isOn(c.adcode)" class="tag tag-on">已下载</view>
              <view v-if="dl[c.adcode] && dl[c.adcode].running" class="tag tag-dl">下载中</view>
              <view v-else-if="c.bytes > 60 * 1024 * 1024 && !isOn(c.adcode)" class="tag tag-big">大包</view>

              <view
                v-if="!isOn(c.adcode)"
                class="mini-btn small"
                :class="{ disabled: dl[c.adcode] && dl[c.adcode].running }"
                @click="startDownload(c)"
              >
                {{ dl[c.adcode] && dl[c.adcode].running ? '下载中' : '下载' }}
              </view>
              <template v-else>
                <view v-if="!isCur(c.adcode)" class="mini-btn small" @click="useCity(c)">使用</view>
                <view class="mini-btn small ghost" @click="removeCity(c)">删除</view>
              </template>
            </view>
          </view>

          <!-- 下载进度 -->
          <view class="prog" v-if="dl[c.adcode] && dl[c.adcode].running">
            <view class="prog-bar">
              <view class="prog-fill" :style="{ width: pct(c.adcode) + '%' }"></view>
            </view>
            <view class="prog-meta">
              <text>{{ progText(c.adcode) }}</text>
              <text v-if="dl[c.adcode].mirror">{{ dl[c.adcode].mirror }}</text>
            </view>
          </view>
          <text class="row-err" v-if="dl[c.adcode] && dl[c.adcode].err">{{ dl[c.adcode].err }}</text>
        </view>
        <view class="empty" v-if="!list.length">
          <text>没搜到，换个关键词试试（比如"青岛"或"370200"）</text>
        </view>
        <!-- 分页：370 个城市不能一次全渲染（低端机会卡），
             但也不能像以前那样只看得到前 30 个、剩下的只能靠搜索猜名字。
             滚到底会自动加 30 条；按钮留着是因为个别机型 H5/App 的 reach-bottom 不一定触发。 -->
        <view class="more" v-if="!searching && restCount > 0">
          <view class="mini-btn small ghost" @click="loadMore">再显示 {{ moreStep }} 个（剩 {{ restCount }}）</view>
          <view class="mini-btn small ghost" @click="showAll">显示全部 {{ listTotal }} 个</view>
        </view>
        <view class="more-tip" v-if="searching && listTotal > 30">
          <text>搜索命中 {{ listTotal }} 个，已全部列出</text>
        </view>
      </view>
    </view>

    <view class="card">
      <view class="card-title">说明</view>
      <text class="note">· 底图数据 © OpenStreetMap contributors，ODbL 授权。</text>
      <text class="note">· 一个城市一个包，下载后完全离线，跑步时不再消耗流量。</text>
      <text class="note">· 下载前自动测 5 条加速线路的速度，选最快的下；中途掉速会自动换线重下。</text>
      <text class="note">· 校验分两级：① 结构校验（字节数 + 头/瓦片索引/文件长度自洽，毫秒级，必须先过）；② 全量 SHA-256。小包（≤8 MB）当场算完，大包结构过了就可用，摘要后台核对——算完城市名后面会显示「SHA-256 已校验」，若不符会自动删包并提示重下。</text>
      <text class="note">· 标「大包」的城市超过 60 MB（如北京 94 MB、重庆 189 MB），低内存机型加载会更慢、更吃内存。</text>
      <text class="note">· 包存在应用私有目录，卸载 App 会一起清掉。</text>
      <text class="note">· 切换城市后回到运动页生效，地图中心和缩放会跟着新城市走。</text>
    </view>

    <!-- 真机排障用：把环境与测速细节摊开，出问题截图即可定位 -->
    <view class="card">
      <view class="list-head diag-head">
        <text class="card-title">诊断</text>
        <view class="mini-btn small ghost" @click="runStorageTest">存储自检</view>
        <view class="mini-btn small ghost" @click="runMapTest">底图自检</view>
        <view class="mini-btn small ghost" @click="runReadTest">读取自检</view>
        <view class="mini-btn small ghost" @click="clearReadMemory">清记忆</view>
        <view class="mini-btn small ghost" @click="copyDiag">复制</view>
      </view>
      <text class="diag-line">运行时：{{ diagInfo.runtime }}</text>
      <text class="diag-line">XHR {{ diagInfo.xhr }}　plus.net.XHR {{ diagInfo.pxhr }}</text>
      <text class="diag-line">下载器：{{ diagInfo.downloader }}</text>
      <text class="diag-line">测速通道：{{ transport || '…' }}</text>
      <text class="diag-line" v-for="(l, i) in diagInfo.lines" :key="'dl' + i">{{ l }}</text>
      <text class="diag-line" v-if="!diagInfo.lines.length">还没测过速</text>
      <text class="diag-line" v-for="(l, i) in storageLines" :key="'st' + i">{{ l }}</text>
      <!-- 读取自检（task-1）：每行有稳定前缀 R1:/R2:/R3:/生效:/rd:，自动化脚本按文本断言 -->
      <text class="diag-line" v-for="(l, i) in rangeLines" :key="'rdl' + i">{{ l }}</text>
      <text class="diag-line" v-if="manualPrefix">已手动指定：{{ manualLabel }}（下载时跳过测速）</text>
      <view class="manual-row">
        <view
          class="mini-btn small"
          :class="{ ghost: sourceMode !== 'auto' }"
          @click="pickSourceMode('auto')"
        >
          自动
        </view>
        <view
          class="mini-btn small"
          :class="{ ghost: sourceMode !== 'range' }"
          @click="pickSourceMode('range')"
        >
          强制按需
        </view>
        <view
          class="mini-btn small"
          :class="{ ghost: sourceMode !== 'whole' }"
          @click="pickSourceMode('whole')"
        >
          强制整包（回退）
        </view>
      </view>
      <text class="diag-line">数据源策略：{{ sourceModeLabel }}（storage 键 fh_map_source_mode = auto / range / whole，改完下次进运动页生效）</text>
      <view class="manual-row">
        <view
          class="mini-btn small"
          :class="{ ghost: manualPrefix !== m.prefix }"
          v-for="m in manuals"
          :key="'mm' + m.id"
          @click="pickManual(m)"
        >
          {{ m.label }}
        </view>
        <view class="mini-btn small ghost" v-if="manualPrefix" @click="clearManual">自动</view>
      </view>
    </view>
  </view>
</template>

<script>
import {
  CITIES,
  MIRRORS,
  getCity,
  getCurrent,
  setCurrent,
  isInstalled,
  getInstalled,
  formatBytes,
  formatSpeed,
  measureMirrors,
  cachedMirrors,
  mirrorLabel,
  probeTransportName,
  startMeasureInBackground,
  measureState,
  getSourceMode,
} from '@/utils/city-maps.js'
import { downloadCity, deleteCity, storageSelfTest, mapSelfTest, resumePendingVerifies } from '@/utils/city-map-download.js'
import { readRangeSelfTest, applySourceMode, resetRangeMemory } from '@/utils/map-read-selftest.js'

export default {
  data() {
    return {
      kw: '',
      installed: {},
      current: '',
      dl: {}, // adcode -> { running, loaded, total, bps, mirror, note, err }
      speedLine: '',
      transport: '',
      diagInfo: { runtime: '', xhr: '', pxhr: '', downloader: '', lines: [] },
      storageLines: [],
      rangeLines: [], // 读取自检输出（task-1，行首有稳定前缀 R1:/R2:/R3:/生效:/rd:）
      sourceMode: 'auto', // 当前数据源策略：auto / range / whole
      manualPrefix: '',
      tickTimer: null,
      limit: 30,
    }
  },
  computed: {
    manuals() {
      // App 端才给"直连"这一项（浏览器里必被 CORS 拦）
      let app = false
      try {
        app = typeof plus !== 'undefined' && !!plus.io
      } catch (e) {
        app = false
      }
      return MIRRORS.filter((m) => !m.appOnly || app)
    },
    manualLabel() {
      const m = MIRRORS.filter((x) => x.prefix === this.manualPrefix)[0]
      return m ? m.label : '直连'
    },
    totalCount() {
      return CITIES.length
    },
    // 关键字命中的完整列表（已下载 / 使用中的排前面），**不含 limit**
    matched() {
      const kw = String(this.kw || '').trim()
      const hit = []
      for (let i = 0; i < CITIES.length; i++) {
        const c = CITIES[i]
        if (!kw || c.name.indexOf(kw) >= 0 || c.province.indexOf(kw) >= 0 || c.adcode.indexOf(kw) >= 0) hit.push(c)
      }
      // 已下载的排前面：不用在 370 条里翻自己装过哪个
      const on = hit.filter((c) => this.isOn(c.adcode) || String(this.current) === c.adcode)
      const off = hit.filter((c) => !this.isOn(c.adcode) && String(this.current) !== c.adcode)
      return on.concat(off)
    },
    // 搜索中不截断：用户明确在找某个城市，别让他再点「加载更多」
    searching() {
      return !!String(this.kw || '').trim()
    },
    list() {
      const all = this.matched
      return this.searching ? all : all.slice(0, this.limit)
    },
    listTotal() {
      return this.matched.length
    },
    restCount() {
      return Math.max(0, this.listTotal - this.list.length)
    },
    moreStep() {
      return Math.min(this.limit, this.restCount)
    },
    installedCount() {
      return Object.keys(this.installed || {}).length
    },
    installedSizeText() {
      let sum = 0
      const all = this.installed || {}
      Object.keys(all).forEach((k) => {
        sum += Number(all[k] && all[k].bytes) || 0
      })
      return sum ? '占用 ' + formatBytes(sum) : '还没下载过城市包'
    },
    currentName() {
      if (!this.current) return '内置青岛包'
      const c = getCity(this.current)
      return c ? c.name : this.current
    },
    sourceModeLabel() {
      if (this.sourceMode === 'range') return '强制按需（range）'
      if (this.sourceMode === 'whole') return '强制整包（whole，最稳但大包占内存）'
      return '自动（auto：先试按需，不通就退回整包）'
    },
  },
  mounted() {
    // P1-8：上次被杀进程打断的后台摘要在这里补跑，否则会永远显示「校验中…」
    this.resumeVerifyQueue()
    this.reloadSourceMode()
  },
  onShow() {
    this.reloadState()
    this.showCachedSpeed()
    this.transport = probeTransportName()
    this.fillEnv()
    this.reloadSourceMode()
    this.startTick()
    this.kickMeasure(false)
  },
  onHide() {
    this.stopTick()
  },
  onUnload() {
    this.stopTick()
  },
  // 滚到底自动加 30 条（P0-3：以前只能看到前 30 个城市）
  onReachBottom() {
    this.loadMore()
  },
  methods: {

    goBack() {
      const pages = getCurrentPages ? getCurrentPages() : []
      if (pages.length > 1) uni.navigateBack()
      else uni.reLaunch({ url: '/pages/health/health', animationType: 'none', animationDuration: 0 })
    },
    fmtSize(n) {
      return formatBytes(n)
    },
    reloadState() {
      this.installed = getInstalled()
      this.current = getCurrent()
    },
    isOn(adcode) {
      return !!this.installed[String(adcode)]
    },
    // 补跑上次没算完的后台摘要（P1-8）
    resumeVerifyQueue() {
      let n = 0
      try {
        n = resumePendingVerifies({
          onMismatch: (c) => {
            this.reloadState()
            try {
              uni.showModal({
                title: '离线包校验失败',
                content: '「' + c.name + '」的包内容与官方摘要不一致，已自动删除，请重新下载。',
                showCancel: false,
              })
            } catch (e) {
              /* ignore */
            }
          },
          onMissing: () => this.reloadState(),
          onDone: () => this.reloadState(),
        })
      } catch (e) {
        /* ignore */
      }
      if (n) this.reloadState()
    },
    // 每次多显示 30 个（滚动到底会自动调它）
    loadMore() {
      if (this.restCount <= 0) return
      if (this.searching) return
      this.limit = this.limit + 30
    },
    // 一次性全展开（370 条在低端机上会卡一下，所以只在用户主动点时才做）
    showAll() {
      this.limit = CITIES.length
    },
    // 已装包的校验状态文案：后台摘要算完会自动刷新
    verifyText(adcode) {
      const r = this.installed[String(adcode)]
      if (!r) return ''
      if (r.verify === 'pending') return ' · 校验中…'
      if (r.verify === 'SHA-256') return ' · SHA-256 已校验'
      if (r.verify === '字节数+结构') return ' · 结构校验'
      if (r.verify === 'mismatch') return ' · 校验失败'
      if (r.verify === 'missing') return ' · 文件已丢失'
      return ''
    },
    startTick() {
      this.stopTick()
      this.tickTimer = setInterval(() => {
        // 测速进度（每秒，最多 10 秒就结束）
        const st = measureState()
        if (st && st.running) {
          this.speedLine = '测速中… ' + Math.round((st.elapsedMs || 0) / 1000) + 's（最长 10 秒）'
        }
        // 后台摘要校验完就把状态刷上来
        const all = this.installed || {}
        if (Object.keys(all).some((k) => all[k] && all[k].verify === 'pending')) this.reloadState()
      }, 1000)
    },
    stopTick() {
      if (this.tickTimer) {
        clearInterval(this.tickTimer)
        this.tickTimer = null
      }
    },
    isCur(adcode) {
      return String(this.current) === String(adcode)
    },
    showCachedSpeed() {
      const c = cachedMirrors()
      if (c && c.best) {
        this.speedLine = '上次测速最快：' + mirrorLabel(c.best.prefix) + ' ' + formatSpeed(c.best.bps)
      }
    },
    pct(adcode) {
      const d = this.dl[adcode]
      if (!d || !d.total) return 0
      return Math.max(1, Math.min(100, Math.round((d.loaded / d.total) * 100)))
    },
    progText(adcode) {
      const d = this.dl[adcode]
      if (!d) return ''
      const p = this.pct(adcode)
      const speed = d.bps ? formatSpeed(d.bps) : ''
      const loaded = d.loaded ? formatBytes(d.loaded) : ''
      const total = d.total ? formatBytes(d.total) : ''
      if (d.phase === 'probe') return d.note || '测速中…'
      if (d.phase === 'verify') return (d.note || '校验文件完整性…') + ' ' + p + '%'
      if (d.phase === 'save') return '保存中…'
      return p + '% ' + loaded + (total ? ' / ' + total : '') + (speed ? ' · ' + speed : '')
    },
    async startDownload(city) {
      const a = city.adcode
      if (this.dl[a] && this.dl[a].running) return
      this.dl = { ...this.dl, [a]: { running: true, phase: 'probe', loaded: 0, total: city.bytes, bps: 0, mirror: '', note: '测速中…', err: '' } }
      const r = await downloadCity(a, {
        preferPrefix: this.manualPrefix || '',
        onProgress: (p) => {
          const cur = this.dl[a] || {}
          this.dl = {
            ...this.dl,
            [a]: {
              ...cur,
              running: true,
              phase: p.phase,
              loaded: p.loaded !== undefined ? p.loaded : cur.loaded,
              total: p.total || cur.total,
              bps: p.bps !== undefined ? p.bps : cur.bps,
              mirror: p.mirror || cur.mirror,
              note: p.note || '',
              err: '',
            },
          }
        },
        onLog: (msg) => {
          const cur = this.dl[a] || {}
          this.dl = { ...this.dl, [a]: { ...cur, note: msg } }
        },
      })
      const cur = this.dl[a] || {}
      if (r.ok) {
        this.dl = { ...this.dl, [a]: { ...cur, running: false, err: '' } }
        this.reloadState()
        // P1-6：大包（>8 MB）下载完只做了结构校验，全量摘要在后台排队，
        // 以前这里一律写「SHA-256 已校验」，等于对用户撒谎。
        const verifyNote = r.verifyPending ? '结构校验通过，SHA-256 后台核对中' : 'SHA-256 已校验'
        this.speedLine = '本次最快线路：' + r.mirror + '（' + formatBytes(city.bytes) + '，' + verifyNote + '）'
        // 没有当前城市时，下载完自动切过去，省一步
        if (!getCurrent()) {
          setCurrent(a)
          this.reloadState()
        }
        uni.showToast({ title: '已下载 ' + city.name, icon: 'success' })
      } else {
        this.dl = { ...this.dl, [a]: { ...cur, running: false, err: r.err || '下载失败' } }
        uni.showToast({ title: '下载失败', icon: 'none' })
      }
    },
    useCity(city) {
      if (!setCurrent(city.adcode)) return
      this.reloadState()
      uni.showToast({ title: '已切换到 ' + city.name, icon: 'none' })
    },
    async removeCity(city) {
      const res = await new Promise((resolve) => {
        uni.showModal({
          title: '删除底图包',
          content: '删除「' + city.name + '」的离线包？删除后该城市地图会退回到内置青岛包。',
          success: (r) => resolve(!!(r && r.confirm)),
          fail: () => resolve(false),
        })
      })
      if (!res) return
      await deleteCity(city.adcode)
      this.reloadState()
      uni.showToast({ title: '已删除', icon: 'none' })
    },
    // 把运行环境摊平显示：出问题时用户截图就能定位
    fillEnv() {
      let runtime = 'H5'
      let xhr = '无'
      let pxhr = '无'
      let downloader = 'uni.downloadFile'
      try {
        if (typeof plus !== 'undefined' && plus.io) runtime = 'App（5+）'
      } catch (e) {
        /* ignore */
      }
      try {
        if (typeof XMLHttpRequest !== 'undefined') xhr = '有'
      } catch (e) {
        /* ignore */
      }
      try {
        if (typeof plus !== 'undefined' && plus.net && plus.net.XMLHttpRequest) pxhr = '有'
      } catch (e) {
        /* ignore */
      }
      try {
        if (typeof uni === 'undefined' || !uni.downloadFile) downloader = '不可用'
      } catch (e) {
        downloader = '不可用'
      }
      this.diagInfo = { ...this.diagInfo, runtime, xhr, pxhr, downloader }
    },
    pickManual(m) {
      this.manualPrefix = m.prefix
      uni.showToast({ title: '已指定 ' + m.label, icon: 'none' })
    },
    clearManual() {
      this.manualPrefix = ''
      uni.showToast({ title: '已恢复自动测速', icon: 'none' })
    },
    async runMapTest() {
      this.storageLines = ['底图自检中…']
      try {
        const r = await mapSelfTest()
        this.storageLines = r.lines || []
      } catch (e) {
        this.storageLines = ['自检异常: ' + ((e && e.message) || e)]
      }
    },
    async runStorageTest() {
      this.storageLines = ['检测中…']
      try {
        const r = await storageSelfTest()
        this.storageLines = r.lines || []
      } catch (e) {
        this.storageLines = ['自检异常: ' + ((e && e.message) || e)]
      }
    },
    // ===== 读取自检（task-1）=====
    // 输出行固定前缀：策略: / R1: / R2: / R3: / 生效: / rd: / 记忆: / 结论:
    async runReadTest() {
      this.rangeLines = ['读取自检中…']
      try {
        const r = await readRangeSelfTest({
          onLines: (ls) => {
            this.rangeLines = ls
          },
        })
        this.rangeLines = r.lines || this.rangeLines
        this.reloadSourceMode()
      } catch (e) {
        this.rangeLines = ['读取自检异常: ' + ((e && e.message) || e)]
      }
    },
    async clearReadMemory() {
      let n = 0
      try {
        n = resetRangeMemory()
      } catch (e) {
        n = 0
      }
      this.reloadSourceMode()
      uni.showToast({ title: n ? '已清除 ' + n + ' 条读取记忆' : '本来没有读取记忆', icon: 'none' })
      await this.runReadTest()
    },
    pickSourceMode(mode) {
      try {
        // 'auto' = 清掉 storage 覆盖，回到代码常量
        applySourceMode(mode === 'auto' ? '' : mode)
      } catch (e) {
        /* ignore */
      }
      this.reloadSourceMode()
      uni.showToast({ title: '数据源：' + this.sourceModeLabel, icon: 'none' })
    },
    reloadSourceMode() {
      let m = ''
      try {
        m = getSourceMode()
      } catch (e) {
        m = ''
      }
      this.sourceMode = m || 'auto'
    },
    copyDiag() {
      const d = this.diagInfo
      const txt =
        '运行时 ' + d.runtime + ' | XHR ' + d.xhr + ' | plus.net.XHR ' + d.pxhr +
        ' | 下载器 ' + d.downloader + ' | 通道 ' + this.transport +
        ' | 数据源 ' + this.sourceModeLabel +
        '\n' + (d.lines || []).join('\n') +
        '\n--- 存储自检 ---\n' + (this.storageLines || []).join('\n') +
        '\n--- 读取自检 ---\n' + (this.rangeLines || []).join('\n')
      uni.setClipboardData({
        data: txt,
        success: () => uni.showToast({ title: '已复制', icon: 'none' }),
        fail: () => uni.showToast({ title: '复制失败', icon: 'none' }),
      })
    },
    // 页面打开就后台测速（force=false 时命中缓存/在途任务直接返回，不重复测）
    kickMeasure(force) {
      const city = getCity('370200') || CITIES[0]
      startMeasureInBackground(city.url, (st) => this.applyMeasure(st), { force: !!force })
    },
    applyMeasure(st) {
      const list = (st && st.list) || []
      if (st && st.running) {
        if (list.length) {
          const part = list.slice(0, 3).map((x) => mirrorLabel(x.prefix) + ' ' + formatSpeed(x.bps))
          this.speedLine = '测速中…第一轮已完成：' + part.join(' ｜ ')
        } else {
          this.speedLine = '测速中… ' + Math.round((st.elapsedMs || 0) / 1000) + 's（最长 10 秒）'
        }
        return
      }
      if (!list.length) {
        const why = ((st && st.failed) || []).map((f) => f.id + '(' + (f.err || '失败') + ')').join(' ')
        this.speedLine = '测速全失败：' + (why || '未知原因') + '　—— 下载时仍会逐条线路重试'
        return
      }
      const okLines = list.map((x) => '✅ ' + mirrorLabel(x.prefix) + ' ' + formatSpeed(x.bps) + (x.round2 ? '（复测）' : ''))
      const badLines = ((st && st.failed) || []).map((f) => '❌ ' + f.id + '：' + (f.err || '失败'))
      this.diagInfo = { ...this.diagInfo, lines: okLines.concat(badLines) }
      const top = list.slice(0, 3).map((x) => mirrorLabel(x.prefix) + ' ' + formatSpeed(x.bps))
      this.speedLine = '最快：' + top.join(' ｜ ') + '（' + Math.round(((st && st.elapsedMs) || 0) / 1000) + 's）'
    },
    async retest() {
      uni.showToast({ title: '重新测速中…', icon: 'none' })
      this.speedLine = '测速中… 0s（最长 10 秒）'
      this.kickMeasure(true)
    },
    goSport() {
      uni.reLaunch({ url: '/pages/sport/sport', animationType: 'none', animationDuration: 0 })
    },
  },
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  padding: calc(var(--status-bar-height) + 20rpx) 0 60rpx;
  background: $bg-page;
}

.card {
  margin: 20rpx 24rpx 0;
  padding: $card-pad;
  border-radius: var(--radius-card);
  background: $bg-card;
  border: 1rpx solid $border-subtle;

  box-shadow: var(--edge-top), var(--shadow-card);}

.card-title {
  font-size: $card-title-font;
  font-weight: 700;
  color: $text-main;
}

/* 顶部状态 */
.hero-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}
.hero-l {
  display: flex;
  flex-direction: column;
}
.hero-label {
  font-size: 24rpx;
  color: $text-muted;
}
.hero-city {
  margin-top: 8rpx;
  font-size: 40rpx;
  font-weight: 700;
  color: var(--accent-text);
}
.hero-r {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}
.hero-count {
  font-size: 26rpx;
  color: $text-secondary;
}
.hero-size {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: $text-muted;
}
.hero-acts {
  display: flex;
  gap: 16rpx;
  margin-top: 20rpx;
}
.hero-speed {
  display: block;
  margin-top: 14rpx;
  font-size: 22rpx;
  color: $text-muted;
}

/* 列表 */
.list-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.list-meta {
  font-size: 22rpx;
  color: $text-muted;
}
.inp {
  height: 72rpx;
  margin-top: 16rpx;
  padding: 0 20rpx;
  border-radius: 14rpx;
  background: $bg-card-light;
  border: 1rpx solid $border-subtle;
  color: $text-main;
  font-size: 26rpx;
}
.inp-ph {
  color: $text-muted;
}
.city-list {
  margin-top: 8rpx;
}
.city-row {
  padding: 18rpx 0;
  border-bottom: 1rpx solid $border-subtle;
}
.city-row:last-child {
  border-bottom: none;
}
.row-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
}
.row-l {
  display: flex;
  flex-direction: column;
}
.row-name {
  font-size: 28rpx;
  color: $text-main;
  font-weight: 600;
}
.row-sub {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: $text-muted;
}
.row-r {
  display: flex;
  gap: 10rpx;
  align-items: center;
  flex-shrink: 0;
}
.tag {
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  font-size: 20rpx;
}
.tag-cur {
  background: rgba(43, 212, 92, 0.16);
  color: var(--accent-text);
}
.tag-on {
  background: rgba(74, 163, 255, 0.14);
  color: var(--cool-text);
}
.tag-dl {
  background: rgba(255, 179, 71, 0.14);
  color: var(--warm-text);
}
.tag-big {
  background: var(--bg-card-2);
  color: $text-muted;
}
.prog {
  margin-top: 14rpx;
}
.prog-bar {
  height: 10rpx;
  border-radius: 999rpx;
  background: var(--bg-card-3);
  overflow: hidden;
}
.prog-fill {
  height: 100%;
  border-radius: 999rpx;
  background: var(--accent-grad);
  transition: width 0.3s;
}
.prog-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 8rpx;
  font-size: 20rpx;
  color: $text-muted;
}
.row-err {
  display: block;
  margin-top: 10rpx;
  font-size: 22rpx;
  color: #ff6b6b;
}

.mini-btn {
  flex: 1;
  padding: 18rpx 0;
  text-align: center;
  border-radius: $btn-radius;
  background: $brand-primary;
  color: var(--on-accent);
  font-size: $btn-font;
  font-weight: 700;
}
.mini-btn.small {
  flex: none;
  padding: 10rpx 24rpx;
  font-size: 23rpx;
  font-weight: 600;
  white-space: nowrap;
}
.mini-btn.ghost {
  background: $bg-card-light;
  color: $text-main;
  border: 1rpx solid $border-subtle;
}
.mini-btn.disabled {
  opacity: 0.5;
}
.empty {
  padding: 40rpx 0;
  text-align: center;
  font-size: 24rpx;
  color: $text-muted;
}
/* 分页条：370 城不全渲染，「再显示 N 个 / 显示全部」放列表底部 */
.more {
  display: flex;
  gap: 16rpx;
  margin-top: 24rpx;
  padding-top: 20rpx;
  border-top: 1rpx solid $border-subtle;
}
.more .mini-btn.small {
  flex: 1;
}
.more-tip {
  margin-top: 20rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid $border-subtle;
  text-align: center;
  font-size: 22rpx;
  color: $text-muted;
}
.note {
  display: block;
  margin-top: 12rpx;
  font-size: 22rpx;
  line-height: 1.6;
  color: $text-muted;
}
.diag-head {
  gap: 12rpx;
  flex-wrap: wrap;
}
.manual-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 16rpx;
}
.diag-line {
  display: block;
  margin-top: 10rpx;
  font-size: 21rpx;
  line-height: 1.5;
  color: $text-secondary;
  word-break: break-all;
}

/* flat-press:2026-11-06 */
.mini-btn:active,
.city-row:active,
.manual-btn:active {
  transform: scale(0.97);
  opacity: 0.9;
}

/* 自带返回头（2026-11-06 去掉原生导航栏后补上） */
.page-back {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8rpx 24rpx 4rpx;
}
.back-btn {
  display: flex;
  align-items: center;
  gap: 4rpx;
  height: 64rpx;
  padding: 0 20rpx 0 14rpx;
  border-radius: 999rpx;
  background: var(--bg-card);
  border: 1rpx solid var(--line);
  transition: transform 0.12s var(--ease), background-color 0.18s var(--ease);
}
.back-btn:active {
  transform: scale(0.96);
}
.back-ico {
  font-size: 40rpx;
  line-height: 1;
  color: var(--text-1);
  margin-top: -4rpx;
}
.back-txt {
  font-size: 24rpx;
  color: var(--text-2);
}
.page-name {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--text-1);
}
/* 占位让标题真正居中 */
.back-ph {
  width: 128rpx;
}

/* back-method:2026-11-06 */
</style>
