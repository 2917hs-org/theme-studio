import { describe, expect, it } from 'vitest'
import { contrastRatio } from './colorParse'
import type { ThemeMode } from './mode'
import { expandPalette } from './presetPalette'
import { THEME_PRESETS } from './presets'
import { buildMonacoTheme, buildVSCodeTheme } from './themeBuilder'
import { editorColorsFor, workbenchColorsFor } from './workbenchColors'

// Text next to the surface it's drawn on.
const TEXT_PAIRS = [
  ['sideBar.foreground', 'sideBar.background'],
  ['list.activeSelectionForeground', 'list.activeSelectionBackground'],
  ['list.hoverForeground', 'list.hoverBackground'],
  ['list.highlightForeground', 'sideBar.background'],
  ['list.highlightForeground', 'list.activeSelectionBackground'],
  ['statusBar.foreground', 'statusBar.background'],
  ['statusBar.noFolderForeground', 'statusBar.noFolderBackground'],
  ['statusBar.debuggingForeground', 'statusBar.debuggingBackground'],
  ['statusBarItem.remoteForeground', 'statusBarItem.remoteBackground'],
  ['titleBar.activeForeground', 'titleBar.activeBackground'],
  ['titleBar.inactiveForeground', 'titleBar.inactiveBackground'],
  ['tab.activeForeground', 'tab.activeBackground'],
  ['tab.inactiveForeground', 'tab.inactiveBackground'],
  ['activityBarBadge.foreground', 'activityBarBadge.background'],
  ['button.foreground', 'button.background'],
  ['input.placeholderForeground', 'input.background'],
  ['menu.selectionForeground', 'menu.selectionBackground'],
  ['textLink.foreground', 'editorWidget.background'],
  ['terminal.foreground', 'terminal.background'],
]

const cases: Array<[string, ThemeMode, Map<string, string>, { background?: string; foreground?: string }]> = [
  ...THEME_PRESETS.map((p): (typeof cases)[number] => [
    p.name,
    p.mode,
    expandPalette(p),
    { background: p.background, foreground: p.text },
  ]),
  ['untouched dark', 'dark', new Map(), {}],
  ['untouched light', 'light', new Map(), {}],
  ['pure black', 'dark', new Map(), { background: '#000000', foreground: '#ffffff' }],
  ['mid-gray', 'dark', new Map([['keyword', '#808080']]), { background: '#808080', foreground: '#909090' }],
  ['pale background in dark mode', 'dark', new Map([['keyword', '#ffff00']]), { background: '#fafafa' }],
  ['text the same as the background', 'light', new Map(), { background: '#ffffff', foreground: '#ffffff' }],
]

describe('workbenchColorsFor', () => {
  it.each(cases)('keeps every piece of text readable: %s', (_name, mode, assignments, chrome) => {
    const colors = workbenchColorsFor(mode, assignments, chrome)
    const tooFaint = TEXT_PAIRS.filter(([fg, bg]) => contrastRatio(colors[fg], colors[bg]) < 4.5)
    expect(tooFaint).toEqual([])
  })

  it('only ever produces plain hex colors', () => {
    const [, mode, assignments, chrome] = cases[0]
    for (const color of Object.values(workbenchColorsFor(mode, assignments, chrome))) expect(color).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('follows the theme: its background for the open tab, its function color as the accent', () => {
    const colors = workbenchColorsFor('dark', new Map([['entity.name.function', '#82aaff']]), { background: '#011627' })
    expect(colors['tab.activeBackground']).toBe('#011627')
    expect(colors['activityBarBadge.background']).toBe('#82aaff')
  })
})

describe('editorColorsFor', () => {
  const presets = cases.slice(0, THEME_PRESETS.length)

  it.each(presets)('shows a selection without hiding the code in it: %s', (_name, mode, assignments, chrome) => {
    const colors = editorColorsFor(mode, assignments, chrome)
    const selection = colors['editor.selectionBackground']
    const line = colors['editor.lineHighlightBackground']
    expect(contrastRatio(selection, chrome.background!)).toBeGreaterThan(1.15)
    expect(selection).not.toBe(line)
    expect(contrastRatio(chrome.foreground!, selection)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(chrome.foreground!, line)).toBeGreaterThanOrEqual(contrastRatio(chrome.foreground!, chrome.background!) * 0.75)
  })

  it.each(cases)('keeps line numbers and the cursor visible: %s', (_name, mode, assignments, chrome) => {
    const { 'editor.background': background, ...colors } = buildVSCodeTheme('x', mode, assignments, chrome).colors
    expect(contrastRatio(colors['editorLineNumber.foreground'], background)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(colors['editorLineNumber.activeForeground'], background)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(colors['editorCursor.foreground'], background)).toBeGreaterThanOrEqual(3)
  })

  it('gives the studio preview the same colors as the applied theme', () => {
    const [, mode, assignments, chrome] = cases[0]
    const applied = buildVSCodeTheme('x', mode, assignments, chrome).colors
    const preview = buildMonacoTheme(mode, assignments, { chrome }).colors
    expect(applied).toMatchObject(preview)
    expect(preview).toMatchObject(editorColorsFor(mode, assignments, chrome))
  })
})
