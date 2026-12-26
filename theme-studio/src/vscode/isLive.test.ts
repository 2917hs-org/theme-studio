import { describe, expect, it } from 'vitest'
import { isLive } from './isLive'

const dark = { mode: 'dark' as const, theme: { name: 'd' } }
const light = { mode: 'light' as const, theme: { name: 'l' } }
const themeFiles = { dark: JSON.stringify(dark.theme, null, 2), light: JSON.stringify(light.theme, null, 2) }

describe('isLive', () => {
  it('is false with nothing to apply', () => {
    expect(isLive([], 'dark', { themeFiles, selected: ['dark', 'light'], followsSystem: true })).toBe(false)
  })

  it('needs the same colors in every mode', () => {
    const state = { themeFiles: { ...themeFiles, light: '{}' }, selected: ['dark' as const], followsSystem: false }
    expect(isLive([dark], 'dark', state)).toBe(true)
    expect(isLive([dark, light], 'dark', state)).toBe(false)
  })

  it('needs both themes selected when VS Code follows the system', () => {
    expect(isLive([dark, light], 'dark', { themeFiles, selected: ['dark'], followsSystem: true })).toBe(false)
    expect(isLive([dark, light], 'dark', { themeFiles, selected: ['dark', 'light'], followsSystem: true })).toBe(true)
  })

  it('otherwise goes by the mode on screen, as applying does', () => {
    const state = { themeFiles, selected: ['dark' as const], followsSystem: false }
    expect(isLive([dark, light], 'dark', state)).toBe(true)
    expect(isLive([dark, light], 'light', state)).toBe(false)
    expect(isLive([dark], 'light', state)).toBe(true)
  })
})
