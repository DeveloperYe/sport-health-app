import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPaletteCss } from '../src/utils/palette-apply.js'
import { PALETTES } from '../src/utils/palette-presets.js'

test('buildPaletteCss：三个选择器都产出，且覆盖 page / .t-dark / .t-light', () => {
  const css = buildPaletteCss('glacier')
  assert.ok(css.includes('page{'), css.slice(0, 60))
  assert.ok(css.includes('.t-dark{'))
  assert.ok(css.includes('.t-light{'))
})

test('buildPaletteCss：注入的令牌与预设一致（抽查主色与页面底色）', () => {
  const css = buildPaletteCss('coral')
  assert.ok(css.includes(`--accent:${PALETTES.coral.light['--accent']}`))
  assert.ok(css.includes(`--bg-page:${PALETTES.coral.light['--bg-page']}`))
  assert.ok(css.includes(`--accent:${PALETTES.coral.dark['--accent']}`))
})

test('buildPaletteCss：未知 key 返回空串（不注入垃圾 CSS）', () => {
  assert.equal(buildPaletteCss('nope'), '')
  assert.equal(buildPaletteCss(''), '')
})

test('六套配色都能生成 CSS，且互不相同', () => {
  const set = new Set()
  for (const k of Object.keys(PALETTES)) {
    const css = buildPaletteCss(k)
    assert.ok(css.length > 100, `${k} 的 CSS 太短`)
    set.add(css)
  }
  assert.equal(set.size, Object.keys(PALETTES).length)
})

test('注入的 CSS 不含玻璃与圆角令牌（那些与主题无关，避免覆盖 theme.scss）', () => {
  const css = buildPaletteCss('mint')
  for (const t of ['--glass-bg', '--glass-blur', '--radius-card', '--shadow-card']) {
    assert.ok(!css.includes(t), `不该覆盖 ${t}`)
  }
})
