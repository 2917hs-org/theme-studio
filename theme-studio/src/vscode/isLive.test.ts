import { describe, expect, it } from 'vitest'
import { isLive } from './isLive'

const dark = { mode: 'dark' as const, theme: { name: 'd' } }
const light = { mode: 'light' as const, theme: { name: 'l' } }
const themeFiles = { dark: JSON.stringify(dark.theme, null, 2), light: JSON.stringify(light.theme, null, 2) }

describe('isLive', () => {
  it('is false with nothing to apply', () => {
    expect(isLive([], 'dark', null, { themeFiles, selected: ['dark', 'light'], followsSystem: true, fontWeight: null })).toBe(false)
  })

  it('needs the same colors in every mode', () => {
    const state = { themeFiles: { ...themeFiles, light: '{}' }, selected: ['dark' as const], followsSystem: false, fontWeight: null }
    expect(isLive([dark], 'dark', null, state)).toBe(true)
    expect(isLive([dark, light], 'dark', null, state)).toBe(false)
  })

  it('needs both themes selected when VS Code follows the system', () => {
    expect(isLive([dark, light], 'dark', null, { themeFiles, selected: ['dark'], followsSystem: true, fontWeight: null })).toBe(false)
    expect(isLive([dark, light], 'dark', null, { themeFiles, selected: ['dark', 'light'], followsSystem: true, fontWeight: null })).toBe(true)
  })

  it('otherwise goes by the mode on screen, as applying does', () => {
    const state = { themeFiles, selected: ['dark' as const], followsSystem: false, fontWeight: null }
    expect(isLive([dark, light], 'dark', null, state)).toBe(true)
    expect(isLive([dark, light], 'light', null, state)).toBe(false)
    expect(isLive([dark], 'light', null, state)).toBe(true)
  })

  it('needs the same letter thickness', () => {
    const state = { themeFiles, selected: ['dark' as const], followsSystem: false, fontWeight: 600 }
    expect(isLive([dark], 'dark', 600, state)).toBe(true)
    expect(isLive([dark], 'dark', 300, state)).toBe(false)
    expect(isLive([dark], 'dark', null, state)).toBe(false)
  })
})
