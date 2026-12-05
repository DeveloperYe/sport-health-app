import test from 'node:test'
import assert from 'node:assert/strict'
import { MINT, LIME, PALETTES, paletteVars, auditPalette, contrast, saturation } from '../src/utils/palette-presets.js'

test('两套方案双主题齐全，键集一致', () => {
  for (const key of ['mint', 'lime']) {
    const p = PALETTES[key]
    assert.ok(p && p.light && p.dark, `${key} 缺主题`)
    assert.deepEqual(Object.keys(p.light).sort(), Object.keys(p.dark).sort(), `${key} 两主题键集不一致`)
  }
})

test('薄荷活力：双主题全部对比度达标（正文 ≥4.5，图形 ≥3）', () => {
  assert.deepEqual(auditPalette('mint'), [], auditPalette('mint').join('\n'))
})

test('青柠冲刺：双主题全部对比度达标', () => {
  assert.deepEqual(auditPalette('lime'), [], auditPalette('lime').join('\n'))
})

test('两套方案的页面底色都有色相（饱和度 > 2%），不再是中性灰', () => {
  for (const key of ['mint', 'lime']) {
    for (const mode of ['light', 'dark']) {
      const s = saturation(PALETTES[key][mode]['--bg-page'])
      assert.ok(s > 0.02, `${key}/${mode} 底色饱和度仅 ${Math.round(s * 100)}%`)
    }
  }
})

test('paletteVars：取出的是扁平变量对象，可直接铺到元素 style', () => {
  const v = paletteVars('mint', 'light')
  assert.equal(typeof v['--accent'], 'string')
  assert.ok(v['--accent'].startsWith('#'))
  assert.deepEqual(paletteVars('unknown'), {})
})

test('contrast：已知基准值（白/黑 = 21，同值 = 1）', () => {
  assert.equal(contrast('#ffffff', '#000000'), 21)
  assert.equal(contrast('#ffffff', '#ffffff'), 1)
})

test('主色与辅色在四组里不撞（薄荷青绿 ≠ 青柠）', () => {
  assert.notEqual(MINT.light['--accent'], LIME.light['--accent'])
  assert.notEqual(MINT.dark['--accent'], LIME.dark['--accent'])
})
