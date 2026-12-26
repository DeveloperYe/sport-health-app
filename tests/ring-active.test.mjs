import test from 'node:test'
import assert from 'node:assert/strict'
import { ringGeometryOf, activeRingGeometry, capCenters } from '../src/utils/ring-geometry.js'

const geo = ringGeometryOf(270)

test('未选中任何环：三环几何与原始一致', () => {
  const g = activeRingGeometry(geo, null)
  assert.equal(g.steps.r, geo.rOuter)
  assert.equal(g.calorie.r, geo.rMid)
  assert.equal(g.water.r, geo.rInner)
  for (const k of ['steps', 'calorie', 'water']) assert.equal(g[k].band, geo.band)
})

test('选中外环：只有它加粗外扩，另两环不动', () => {
  const g = activeRingGeometry(geo, 'steps', { grow: 6 })
  assert.equal(g.steps.band, geo.band + 6)
  assert.equal(g.steps.r, geo.rOuter + 3)
  assert.equal(g.calorie.band, geo.band)
  assert.equal(g.water.band, geo.band)
})

test('选中内环：加粗后仍不与中环相撞（间距 > 0）', () => {
  const g = activeRingGeometry(geo, 'water', { grow: 6 })
  const innerOuterEdge = g.water.r
  const midInnerEdge = g.calorie.r - g.calorie.band
  assert.ok(innerOuterEdge < midInnerEdge, `内环外沿 ${innerOuterEdge} 不应越过中环内沿 ${midInnerEdge}`)
  assert.ok(midInnerEdge - innerOuterEdge >= 4, `两环间隙仅 ${midInnerEdge - innerOuterEdge}px，会糊在一起`)
})

test('选中中环：与内外两环都保持间隙', () => {
  const g = activeRingGeometry(geo, 'calorie', { grow: 6 })
  const midOuter = g.calorie.r
  const outerInner = g.steps.r - g.steps.band
  const midInner = g.calorie.r - g.calorie.band
  const innerOuter = g.water.r
  assert.ok(outerInner - midOuter >= 4, `与外环间隙 ${outerInner - midOuter}px`)
  assert.ok(midInner - innerOuter >= 4, `与内环间隙 ${midInner - innerOuter}px`)
})

test('grow 缺省时默认 5px；传 0 表示不加粗', () => {
  assert.equal(activeRingGeometry(geo, 'steps').steps.band, geo.band + 5)
  assert.equal(activeRingGeometry(geo, 'steps', { grow: 0 }).steps.band, geo.band)
})

test('geo 为 null 时返回全 0（环还没量出来，不渲染）', () => {
  const g = activeRingGeometry(null, 'steps')
  assert.equal(g.steps.r, 0)
  assert.equal(g.steps.band, 0)
})

test('凸起后的环，端帽仍落在它自己的中线上（不会跑到别的环上）', () => {
  const g = activeRingGeometry(geo, 'calorie', { grow: 6 })
  const caps = capCenters({ r: g.calorie.r, ratio: 0.62, key: 'calorie', band: g.calorie.band, cx: geo.cx, capD: g.calorie.band })
  const R = g.calorie.r - g.calorie.band / 2
  const d = Math.hypot(caps[1].x - geo.cx, caps[1].y - geo.cx)
  assert.ok(Math.abs(d - R) < 1e-9, `端帽半径 ${d} 应等于凸起后的中线 ${R}`)
})

test('进度很小时也画起点端帽（起点不能是平切口）—— 页面不再传 minStartRatio', () => {
  const geo = ringGeometryOf(270)
  const caps = capCenters({ r: geo.rOuter, ratio: 0.01, key: 'steps', band: geo.band, cx: geo.cx, capD: geo.band })
  assert.equal(caps.length, 2, '1% 也要两端都画')
  assert.equal(caps[0].key, 'steps-start')
  assert.equal(caps[1].key, 'steps-end')
  // 函数本身仍支持显式传 minStartRatio（页面已不再传）
  const capped = capCenters({ r: geo.rOuter, ratio: 0.01, key: 'steps', band: geo.band, cx: geo.cx, capD: geo.band, minStartRatio: 0.06 })
  assert.equal(capped.length, 1)
})

test('进度 ≥ minStartRatio 时两端都画（默认 0 = 保持原行为）', () => {
  const geo = ringGeometryOf(270)
  assert.equal(capCenters({ r: geo.rOuter, ratio: 0.01, key: 'steps', band: geo.band, cx: geo.cx, capD: geo.band }).length, 2)
  assert.equal(capCenters({ r: geo.rOuter, ratio: 0.2, key: 'steps', band: geo.band, cx: geo.cx, capD: geo.band, minStartRatio: 0.06 }).length, 2)
})
