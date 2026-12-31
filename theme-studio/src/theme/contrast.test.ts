import { describe, expect, it } from 'vitest'
import { contrastRatio, hexToHsv, relativeLuminance } from './colorParse'
import { adjustBackground, adjustColorContrast, emptySlot, lockContrast, measureContrast, resolveSlot } from './contrast'
import { expandPalette } from './presetPalette'
import { THEME_PRESETS } from './presets'

const AMOUNTS = [-100, -50, -5, 5, 50, 100]

describe('adjustColorContrast', () => {
  it('leaves a color exactly alone at 0', () => {
    expect(adjustColorContrast('#bb9af7', '#1a1b26', 0)).toBe('#bb9af7')
  })

  it.each([
    ['dark', '#7aa2f7', '#1a1b26'],
    ['light', '#0550ae', '#ffffff'],
  ])('softens and sharpens on a %s background, keeping the hue', (_, color, background) => {
    const ratios = [-100, -50, 0, 50, 100].map((a) => contrastRatio(adjustColorContrast(color, background, a), background))
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b))
    expect(new Set(ratios).size).toBe(ratios.length)
    for (const amount of AMOUNTS) {
      const drift = Math.abs(hexToHsv(adjustColorContrast(color, background, amount)).h - hexToHsv(color).h)
      expect(Math.min(drift, 360 - drift)).toBeLessThan(5)
    }
  })

  it('never moves a color to the other side of its background', () => {
    for (const amount of AMOUNTS) {
      expect(contrastRatio(adjustColorContrast('#d4d4d4', '#1e1e1e', amount), '#000000')).toBeGreaterThan(contrastRatio('#1e1e1e', '#000000'))
    }
  })

  it('keeps the order of every preset’s colors, so nothing overtakes what stood out more', () => {
    for (const preset of THEME_PRESETS) {
      const colors = [...new Set(expandPalette(preset).values())]
      const before = colors.map((c) => contrastRatio(c, preset.background))
      for (const amount of [-100, 100]) {
        const after = colors.map((c) => contrastRatio(adjustColorContrast(c, preset.background, amount), preset.background))
        for (let i = 0; i < colors.length; i++) {
          for (let j = 0; j < colors.length; j++) {
            if (before[i] > before[j] * 1.1) expect(after[i], `${preset.name} ${colors[i]} vs ${colors[j]} at ${amount}`).toBeGreaterThan(after[j])
          }
        }
      }
    }
  })
})

describe('adjustBackground', () => {
  it('sharpens to pure black or white, and never crosses to the other mode when softened', () => {
    for (const preset of THEME_PRESETS) {
      expect(adjustBackground(preset.background, preset.mode, 100)).toBe(preset.mode === 'dark' ? '#000000' : '#ffffff')
      const softest = adjustBackground(preset.background, preset.mode, -100)
      expect(softest).not.toBe(preset.background)
      expect(relativeLuminance(softest) < 0.5 ? 'dark' : 'light', `${preset.name} ${softest}`).toBe(preset.mode)
    }
  })
})

describe('slots', () => {
  const slot = { ...emptySlot(), assignments: new Map([['keyword', '#569cd6']]) }

  it('adjusts the default text color too, and leaves the background alone', () => {
    const { chrome } = resolveSlot('dark', { ...slot, chrome: { background: '#101010' }, contrast: -100 })
    expect(chrome.background).toBe('#101010')
    expect(contrastRatio(chrome.foreground!, '#101010')).toBeLessThan(contrastRatio('#d4d4d4', '#101010'))
  })

  it('does nothing until something is colored', () => {
    expect(resolveSlot('dark', { ...emptySlot(), contrast: 100 }).chrome).toEqual({})
  })

  it('locking keeps exactly what was showing', () => {
    const soft = { ...slot, contrast: -60 }
    const locked = lockContrast('dark', soft)
    expect(locked.contrast).toBe(0)
    expect(resolveSlot('dark', locked)).toEqual(resolveSlot('dark', soft))
    // Not a text color the user set, so it isn't stored as one.
    expect(locked.chrome).toEqual({})
  })
})

describe('measureContrast', () => {
  it('reports the weakest color but ignores comments', () => {
    const report = measureContrast('light', new Map([['comment.line', '#eeeeee'], ['keyword', '#777777'], ['string', '#222222']]), {})
    expect(report.text).toBeCloseTo(21, 0)
    expect(report.weakest.scope).toBe('keyword')
    expect(report.weakest.ratio).toBeLessThan(4.5)
  })
})
