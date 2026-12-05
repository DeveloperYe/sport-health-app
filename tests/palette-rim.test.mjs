import test from 'node:test'
import assert from 'node:assert/strict'
import { PALETTES } from '../src/utils/palette-presets.js'
const KEYS=['mint','lime','glacier','onyx','coral','aurora']
test('0% 空态轨道令牌齐全：比普通轨道深（0% 时空环也看得出是哪一项）', () => {
  for (const k of KEYS) for (const mode of ['light','dark']) {
    const v=PALETTES[k][mode]
    for (const [empty, normal] of [['--accent-track-empty','--accent-track'],['--warm-track-empty','--warm-track'],['--cool-track-empty','--cool-track']]) {
      assert.ok(/^rgba\(/.test(v[empty]), `${k}/${mode} ${empty} 不是 rgba`)
      const a=Number(/,\s*([\d.]+)\)$/.exec(v[empty])[1])
      const b=Number(/,\s*([\d.]+)\)$/.exec(v[normal])[1])
      assert.ok(a > b, `${k}/${mode} ${empty} alpha=${a} 应深于 ${normal} alpha=${b}`)
      assert.ok(a >= 0.2 && a <= 0.45, `${k}/${mode} ${empty} alpha=${a} 应在 0.2~0.45`)
    }
  }
})
test('空态轨道与弧的边界色同色相（不能变成另一种颜色）', () => {
  const hex=(h)=>parseInt(String(h).replace('#',''),16)
  const rgb=(h)=>[(hex(h)>>16)&255,(hex(h)>>8)&255,hex(h)&255]
  for (const k of KEYS) for (const mode of ['light','dark']) {
    const v=PALETTES[k][mode]
    for (const [rim,edge] of [['--accent-track-empty','--accent-graphic-edge'],['--warm-track-empty','--warm-graphic-edge'],['--cool-track-empty','--cool-graphic-edge']]) {
      const m=/rgba\((\d+),\s*(\d+),\s*(\d+)/.exec(v[rim])
      const [r,g,b]=rgb(v[edge])
      const d=Math.abs(+m[1]-r)+Math.abs(+m[2]-g)+Math.abs(+m[3]-b)
      assert.ok(d<=6, `${k}/${mode} ${rim} 与 ${edge} 不同色（差 ${d}）`)
    }
  }
})
