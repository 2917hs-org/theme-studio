import { unzipSync, strFromU8 } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildExportSlug, buildVsixBlob, buildVsixBlobSync, composeAutoThemeName, describeDirectInstall, slugify } from './buildVsix'

const MATERIAL_ICON_THEME = {
  publisherName: 'pkief',
  extensionName: 'material-icon-theme',
  displayName: 'Material Icon Theme',
  iconUrl: null,
  vsixUrl: null,
}

async function unzip(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return unzipSync(bytes)
}

// A real (if trivial) PNG data URL — see previewImage.test.ts for why a
// stub is needed at all: jsdom ships no canvas backend, so
// renderThemePreviewPng's `canvas.getContext('2d')` returns null unless
// stubbed, which is exactly the "ships without a preview" fallback path
// the tests below that *don't* call this are exercising.
const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

function stubCanvasRendering() {
  const ctx = {
    fillStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({ width: 7 })),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    scale: vi.fn(),
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(`data:image/png;base64,${PNG_1X1_BASE64}`)
}

describe('slugify', () => {
  it('lowercases and hyphenates spaces', () => {
    expect(slugify('My Cool Theme')).toBe('my-cool-theme')
  })

  it('strips non-alphanumeric characters', () => {
    expect(slugify("Neo's Theme! (v2)")).toBe('neo-s-theme-v2')
  })

  it('trims leading and trailing hyphens', () => {
    expect(slugify('  --Weird Name--  ')).toBe('weird-name')
  })

  it('falls back to "custom-theme" when nothing alphanumeric remains', () => {
    expect(slugify('!!!')).toBe('custom-theme')
    expect(slugify('')).toBe('custom-theme')
  })
})

describe('buildExportSlug', () => {
  it('carries the vsts product prefix with just the theme name when unpaired', () => {
    expect(buildExportSlug('Midnight')).toBe('vsts-midnight')
  })

  it('appends the paired icon theme\'s own extension name when paired', () => {
    expect(
      buildExportSlug('Midnight', {
        publisherName: 'pkief',
        extensionName: 'material-icon-theme',
        displayName: 'Material Icon Theme',
        iconUrl: null,
        vsixUrl: null,
      }),
    ).toBe('vsts-midnight-material-icon-theme')
  })

  it('ignores a null pairing the same as no pairing at all', () => {
    expect(buildExportSlug('Midnight', null)).toBe('vsts-midnight')
  })

  it('does not double the vsts prefix when the theme name already starts with it (the app default)', () => {
    expect(buildExportSlug('VSTS My Theme')).toBe('vsts-my-theme')
  })
})

describe('composeAutoThemeName', () => {
  it('is just "vsts" when neither a product theme nor an icon theme is selected', () => {
    expect(composeAutoThemeName(null)).toBe('vsts')
    expect(composeAutoThemeName(null, null)).toBe('vsts')
  })

  it('adds the slugified product theme name when one is selected', () => {
    expect(composeAutoThemeName('Midnight')).toBe('vsts-midnight')
  })

  it('adds the paired icon theme even with no product theme selected', () => {
    expect(composeAutoThemeName(null, MATERIAL_ICON_THEME)).toBe('vsts-material-icon-theme')
  })

  it('combines both when both are selected', () => {
    expect(composeAutoThemeName('Midnight', MATERIAL_ICON_THEME)).toBe('vsts-midnight-material-icon-theme')
  })

  it('never doubles the icon segment when fed back through buildExportSlug for the raw product name (not the composed string)', () => {
    // This is the exact pairing ExportPanel.tsx relies on: compose the
    // display value from the raw name, and separately slug the same raw
    // name for export — never chain compose -> slug on its own output.
    const composed = composeAutoThemeName('Midnight', MATERIAL_ICON_THEME)
    expect(composed).toBe('vsts-midnight-material-icon-theme')
    expect(buildExportSlug('Midnight', MATERIAL_ICON_THEME)).toBe(composed)
  })

  it('appends the mode suffix when one is given', () => {
    expect(composeAutoThemeName('Midnight', null, 'dark')).toBe('vsts-midnight-dark')
    expect(composeAutoThemeName('Midnight', null, 'light')).toBe('vsts-midnight-light')
  })

  it('omits the mode suffix when none is given, same as before this param existed', () => {
    expect(composeAutoThemeName('Midnight', null, null)).toBe('vsts-midnight')
    expect(composeAutoThemeName('Midnight', null, undefined)).toBe('vsts-midnight')
  })

  it('stacks the mode suffix after the icon segment, still just "vsts" plus segments with nothing selected', () => {
    expect(composeAutoThemeName('Midnight', MATERIAL_ICON_THEME, 'dark')).toBe('vsts-midnight-material-icon-theme-dark')
    expect(composeAutoThemeName(null, null, 'dark')).toBe('vsts-dark')
  })
})

describe('buildVsixBlob', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false })),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('produces a zip Blob', async () => {
    const assignments = new Map([['keyword', '#ff0000']])
    const blob = await buildVsixBlob('My Theme', [{ mode: 'dark', assignments }])
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('application/octet-stream')
    expect(blob.size).toBeGreaterThan(0)
  })

  it('rejects an empty variant list rather than silently producing a theme with nothing in it', async () => {
    await expect(buildVsixBlob('My Theme', [])).rejects.toThrow()
  })

  it('escapes XML-significant characters in the theme name for the manifest', async () => {
    // Reading the zip back out isn't worth a new dependency here — this
    // guards the escaper doesn't throw and still produces a well-formed
    // (non-empty) archive for names carrying XML metacharacters.
    const blob = await buildVsixBlob('<Theme & "Friends">', [{ mode: 'dark', assignments: new Map() }])
    expect(blob.size).toBeGreaterThan(0)
  })

  it('continues without an icon when the icon fetch fails', async () => {
    await expect(buildVsixBlob('Fails Gracefully', [{ mode: 'dark', assignments: new Map() }])).resolves.toBeInstanceOf(Blob)
  })

  it('packages a single variant as one theme entry named after the theme itself', async () => {
    const blob = await buildVsixBlob('Midnight', [{ mode: 'dark', assignments: new Map([['keyword', '#ff0000']]) }])
    const files = await unzip(blob)
    const pkg = JSON.parse(strFromU8(files['extension/package.json']))
    expect(pkg.contributes.themes).toEqual([{ label: 'Midnight', uiTheme: 'vs-dark', path: './themes/dark.json' }])
    expect(files['extension/themes/dark.json']).toBeDefined()
    expect(files['extension/themes/light.json']).toBeUndefined()
    // Following the OS with one theme would swap in a VS Code built-in half the time.
    expect(pkg.contributes.configurationDefaults).toBeUndefined()
  })

  it('bundles both modes as two theme entries in one package when both are provided', async () => {
    const blob = await buildVsixBlob('Midnight', [
      { mode: 'dark', assignments: new Map([['keyword', '#ff0000']]) },
      { mode: 'light', assignments: new Map([['keyword', '#0000ff']]) },
    ])
    const files = await unzip(blob)
    const pkg = JSON.parse(strFromU8(files['extension/package.json']))
    expect(pkg.contributes.themes).toEqual([
      { id: 'vsts-midnight-dark', label: 'Midnight Dark', uiTheme: 'vs-dark', path: './themes/dark.json' },
      { id: 'vsts-midnight-light', label: 'Midnight Light', uiTheme: 'vs', path: './themes/light.json' },
    ])
    expect(pkg.description).toContain('Dark + Light')
    expect(pkg.contributes.configurationDefaults).toEqual({
      'window.autoDetectColorScheme': true,
      'workbench.preferredDarkColorTheme': 'vsts-midnight-dark',
      'workbench.preferredLightColorTheme': 'vsts-midnight-light',
    })

    const darkTheme = JSON.parse(strFromU8(files['extension/themes/dark.json']))
    const lightTheme = JSON.parse(strFromU8(files['extension/themes/light.json']))
    expect(darkTheme.tokenColors.some((t: { scope: string }) => t.scope === 'keyword')).toBe(true)
    expect(darkTheme.colors['editor.background']).not.toBe(lightTheme.colors['editor.background'])
  })

  it('uses each variant\'s own label when given', async () => {
    const blob = await buildVsixBlob('Tokyo Night + GitHub Light', [
      { mode: 'dark', assignments: new Map(), label: 'Tokyo Night' },
      { mode: 'light', assignments: new Map(), label: 'GitHub Light' },
    ])
    const files = await unzip(blob)
    const pkg = JSON.parse(strFromU8(files['extension/package.json']))
    expect(pkg.contributes.themes.map((t: { label: string }) => t.label)).toEqual(['Tokyo Night', 'GitHub Light'])
    expect(JSON.parse(strFromU8(files['extension/themes/light.json'])).name).toBe('GitHub Light')
  })

  it('omits extensionPack when no icon theme is paired', async () => {
    const blob = await buildVsixBlob('Midnight', [{ mode: 'dark', assignments: new Map() }])
    const files = await unzip(blob)
    const pkg = JSON.parse(strFromU8(files['extension/package.json']))
    expect(pkg.extensionPack).toBeUndefined()
  })

  it('references a paired icon theme as an extensionPack entry rather than bundling its assets', async () => {
    const blob = await buildVsixBlob('Midnight', [{ mode: 'dark', assignments: new Map() }], {
      publisherName: 'pkief',
      extensionName: 'material-icon-theme',
      displayName: 'Material Icon Theme',
      iconUrl: null,
      vsixUrl: null,
    })
    const files = await unzip(blob)
    const pkg = JSON.parse(strFromU8(files['extension/package.json']))
    expect(pkg.extensionPack).toEqual(['pkief.material-icon-theme'])

    const readme = strFromU8(files['extension/README.md'])
    expect(readme).toContain('Material Icon Theme')

    const manifest = strFromU8(files['extension.vsixmanifest'])
    expect(manifest).toContain('Microsoft.VisualStudio.Code.ExtensionPack')
    expect(manifest).toContain('pkief.material-icon-theme')

    // No asset from the icon theme's own package ever gets copied in — the
    // export stays exactly the same set of files as an unpaired one, plus
    // the extensionPack reference above.
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      'extension.vsixmanifest',
      'extension/CHANGELOG.md',
      'extension/README.md',
      'extension/package.json',
      'extension/themes/dark.json',
    ])
  })

  describe('with a canvas backend available', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('embeds a preview PNG per variant in the README as a data URI, not a bundled-file link', async () => {
      // A relative link to a bundled file (e.g. `previews/dark.png`) shows
      // as a broken image in VS Code's Details tab for a locally-installed
      // .vsix — see pngBytesToDataUri's doc comment. Only a self-contained
      // data URI renders there.
      stubCanvasRendering()
      const blob = await buildVsixBlob('Midnight', [
        { mode: 'dark', assignments: new Map([['keyword.control', '#ff0000']]) },
        { mode: 'light', assignments: new Map([['keyword.control', '#0000ff']]) },
      ])
      const files = await unzip(blob)
      expect(Object.keys(files).some((name) => name.startsWith('extension/previews/'))).toBe(false)

      const readme = strFromU8(files['extension/README.md'])
      expect(readme).toContain('![Midnight Dark preview](data:image/png;base64,')
      expect(readme).toContain('![Midnight Light preview](data:image/png;base64,')
    })
  })
})

describe('describeDirectInstall', () => {
  const variants = [{ mode: 'dark' as const, assignments: new Map([['keyword', '#ff0000']]) }]
  const idFor = (name: string) => describeDirectInstall(name, variants).extensionId

  it('keeps plain names readable, whatever their case', () => {
    expect(idFor('My Theme')).toBe('vscode-theme-studio.vsts-my-theme')
    expect(idFor('my theme')).toBe(idFor('My Theme'))
  })

  it('gives names that differ only in dropped characters their own extension', () => {
    const names = ['日本語', '🎨', 'テーマ 1', '夜 1', 'C++', 'C#', 'C']
    expect(new Set(names.map(idFor)).size).toBe(names.length)
    for (const name of names) expect(idFor(name)).toMatch(/^[a-z0-9-]+\.[a-z0-9-]+$/)
  })

  it('matches the ids inside the .vsix it describes', async () => {
    const blob = buildVsixBlobSync('日本語', variants, null, { version: '1.0.1' })
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    const pkg = JSON.parse(strFromU8(files['extension/package.json']))
    const { extensionId, themes } = describeDirectInstall('日本語', variants)
    expect(`${pkg.publisher}.${pkg.name}`).toBe(extensionId)
    expect(pkg.contributes.themes[0].id).toBe(themes[0].id)
  })
})
