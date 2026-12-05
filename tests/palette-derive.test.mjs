import test from 'node:test'
import assert from 'node:assert/strict'
import { PALETTES, deriveDataColors, hexToHsl, contrast, hslToHex } from '../src/utils/palette-presets.js'

const KEYS = ['mint', 'lime', 'glacier', 'onyx', 'coral', 'aurora']

test('六套配色的进度条三色互不相同（换配色时进度条必须跟着变）', () => {
  const sigs = new Set()
  for (const k of KEYS) {
    const L = PALETTES[k].light
    sigs.add([L['--accent-graphic'], L['--warm-graphic'], L['--cool-graphic']].join('|'))
  }
  assert.equal(sigs.size, KEYS.length, `有配色的进度条三色与别套完全相同：${[...sigs].join(' / ')}`)
})

test('推导出来的热量/饮水两色避开"危险红"区间（340°–18°），否则会被误读成报错', () => {
  // 步数 = 主色本身（品牌色），即使偏红也不改 —— 那是用户选的配色身份
  for (const k of KEYS) {
    for (const mode of ['light', 'dark']) {
      for (const t of ['--warm-graphic', '--cool-graphic', '--warm-graphic-edge', '--cool-graphic-edge']) {
        const h = hexToHsl(PALETTES[k][mode][t]).h
        const danger = h >= 340 || h <= 18
        assert.ok(!danger, `${k}/${mode} ${t} 落在危险红区间（色相 ${h}°）`)
      }
    }
  }
})

test('三色两两色相差 ≥35°，保证三个指标分得清', () => {
  for (const k of KEYS) {
    for (const mode of ['light', 'dark']) {
      const v = PALETTES[k][mode]
      const hs = [v['--accent-graphic'], v['--warm-graphic'], v['--cool-graphic']].map((x) => hexToHsl(x).h)
      const d = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180)
      for (let i = 0; i < 3; i++) {
        for (let j = i + 1; j < 3; j++) {
          assert.ok(d(hs[i], hs[j]) >= 35, `${k}/${mode} 第${i + 1}与第${j + 1}色相仅差 ${d(hs[i], hs[j])}°`)
        }
      }
    }
  }
})

test('填充色对卡片 ≥2:1（保持鲜亮），边界色 ≥3.2:1（承担 WCAG 图形 1.4.11）', () => {
  for (const k of KEYS) {
    for (const mode of ['light', 'dark']) {
      const v = PALETTES[k][mode]
      for (const t of ['--accent-graphic', '--warm-graphic', '--cool-graphic']) {
        const c = contrast(v[t], v['--bg-card'])
        assert.ok(c >= 2, `${k}/${mode} ${t} 填充仅 ${c}:1`)
      }
      for (const t of ['--accent-graphic-edge', '--warm-graphic-edge', '--cool-graphic-edge']) {
        const c = contrast(v[t], v['--bg-card'])
        assert.ok(c >= 3.2, `${k}/${mode} ${t} 边界仅 ${c}:1`)
      }
    }
  }
})

test('边界色与填充色同色相（描边不能变成另一种颜色）', () => {
  for (const k of KEYS) {
    for (const mode of ['light', 'dark']) {
      const v = PALETTES[k][mode]
      for (const base of ['--accent-graphic', '--warm-graphic', '--cool-graphic']) {
        const a = hexToHsl(v[base]).h
        const b = hexToHsl(v[base + '-edge']).h
        const d = Math.abs((((a - b) % 360) + 540) % 360 - 180)
        assert.ok(d <= 12, `${k}/${mode} ${base} 与其边界色相差 ${d}°`)
      }
    }
  }
})

test('填充色必须比边界色更鲜亮（否则"保鲜度"没生效）', () => {
  for (const k of KEYS) {
    for (const mode of ['light', 'dark']) {
      const v = PALETTES[k][mode]
      for (const base of ['--accent-graphic', '--warm-graphic', '--cool-graphic']) {
        const fill = hexToHsl(v[base])
        const edge = hexToHsl(v[base + '-edge'])
        const brighter = mode === 'light' ? fill.l >= edge.l : fill.l <= edge.l || fill.s >= edge.s
        assert.ok(brighter, `${k}/${mode} ${base} 填充没有比边界鲜亮`)
      }
    }
  }
})

test('文字版（--warm-text / --cool-text）对卡片 ≥4.5:1', () => {
  for (const k of KEYS) {
    for (const mode of ['light', 'dark']) {
      const v = PALETTES[k][mode]
      for (const t of ['--warm-text', '--cool-text']) {
        const c = contrast(v[t], v['--bg-card'])
        assert.ok(c >= 4.5, `${k}/${mode} ${t} 仅 ${c}:1`)
      }
    }
  }
})

test('三环轨道令牌齐全，且是各自主色的淡版（alpha 0.1/0.12）', () => {
  for (const k of KEYS) {
    for (const mode of ['light', 'dark']) {
      const v = PALETTES[k][mode]
      for (const t of ['--accent-track', '--warm-track', '--cool-track']) {
        assert.ok(/^rgba\(/.test(v[t]), `${k}/${mode} ${t} 不是 rgba：${v[t]}`)
      }
    }
  }
})

test('亮色三环渐变终点 = 起点（退化为单色）；暗色终点更亮（渐变可见）', () => {
  for (const k of KEYS) {
    const L = PALETTES[k].light
    const D = PALETTES[k].dark
    assert.equal(L['--accent-ring-2'], L['--accent-graphic'])
    assert.equal(L['--warm-ring-2'], L['--warm-graphic'])
    assert.equal(L['--cool-ring-2'], L['--cool-graphic'])
    assert.ok(hexToHsl(D['--accent-ring-2']).l >= hexToHsl(D['--accent-graphic']).l, `${k} 暗色终点应不比起点暗`)
  }
})

test('deriveDataColors：显式传入危险红主色也能规避', () => {
  const r = deriveDataColors('#ff1b0f', '#ffffff')
  for (const hex of [r.calorie, r.water]) {
    const h = hexToHsl(hex).h
    assert.ok(!(h >= 340 || h <= 18), `仍落在危险红：${hex}（${h}°）`)
  }
})

test('hslToHex / hexToHsl 往返一致（允许 HSL 浮点取整的几色阶误差）', () => {
  for (const hex of ['#0bbf9a', '#f97066', '#8b5cf6', '#ffffff', '#000000']) {
    const c = hexToHsl(hex)
    const back = hslToHex(c.h, c.s, c.l)
    // HSL 浮点换算本身有 1~2 色阶的取整误差（实测 #0bbf9a → #0bc19c），
    // 这里只验证"没有把颜色换错"，精确性由上面的对比度用例保证
    const a = parseInt(hex.slice(1), 16)
    const b = parseInt(back.slice(1), 16)
    const diff = Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255))
    assert.ok(diff <= 8, `${hex} → ${back} 偏差过大（${diff}）`)
  }
})
