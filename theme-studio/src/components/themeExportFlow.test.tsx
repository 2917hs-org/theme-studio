import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { strFromU8, unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LANGUAGES } from '../data/languages'
import { AssignmentsProvider } from '../store/AssignmentsContext'
import { useAssignments } from '../store/useAssignments'
import { AssignedColorsPanel } from './AssignedColorsPanel'
import { ExportPanel } from './ExportPanel'
import { PresetPicker } from './PresetPicker'
import { ThemePairStrip } from './ThemePairStrip'

// Drives the real picker, strip and export panel together and opens the file
// they download — the contents are what a user installs, and no single
// component's test sees them.

function Extras() {
  const { setColor, importTheme, setPairedIconTheme, resetAll } = useAssignments()
  const variant = (mode: 'dark' | 'light', color: string) => ({ mode, chrome: {}, assignments: new Map([['keyword', color]]) })
  return (
    <>
      <button onClick={() => setColor('keyword', '#aa0000', 'light')}>hand-color light</button>
      <button onClick={() => importTheme({ name: 'Two Sided', variants: [variant('dark', '#111111'), variant('light', '#eeeeee')] })}>
        import both modes
      </button>
      <button
        onClick={() =>
          setPairedIconTheme({ publisherName: 'pkief', extensionName: 'material-icon-theme', displayName: 'Material', iconUrl: null, vsixUrl: null })
        }
      >
        pair icons
      </button>
      <button onClick={resetAll}>reset</button>
    </>
  )
}

const renderApp = () =>
  render(
    <AssignmentsProvider>
      <Extras />
      <PresetPicker importTab={null} onImportTabChange={() => {}} language={LANGUAGES[0]} code="" />
      <ThemePairStrip />
      <AssignedColorsPanel />
      <ExportPanel onSelectIconTheme={() => {}} />
    </AssignmentsProvider>,
  )

const downloads: Array<{ name: string; blob: Blob }> = []

beforeEach(() => {
  localStorage.clear()
  downloads.length = 0
  let last: Blob
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
    last = b as Blob
    return 'blob:test'
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob: last })
  })
})
afterEach(() => vi.restoreAllMocks())

const pick = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(screen.getByTitle(new RegExp(`^Apply the ${name} preset`)))
  const dialog = screen.queryByRole('alertdialog')
  if (dialog) await user.click(within(dialog).getByRole('button', { name: 'Apply preset' }))
  return Boolean(dialog)
}

async function exportTheme(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /download theme|downloaded/i }))
  const { name, blob } = downloads.at(-1)!
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const files = unzipSync(bytes)
  const json = (path: string) => JSON.parse(strFromU8(files[path]))
  const pkg = json('extension/package.json')
  return {
    name,
    bytes,
    pkg,
    labels: pkg.contributes.themes.map((t: { label: string }) => t.label),
    defaults: pkg.contributes.configurationDefaults,
    theme: (mode: 'dark' | 'light') => (files[`extension/themes/${mode}.json`] ? json(`extension/themes/${mode}.json`) : null),
    readme: strFromU8(files['extension/README.md']),
  }
}

/** Every pair must point VS Code at theme ids the same package really contributes. */
function expectFollowsSystem(result: Awaited<ReturnType<typeof exportTheme>>) {
  const idFor = (ui: string) => result.pkg.contributes.themes.find((t: { uiTheme: string }) => t.uiTheme === ui).id
  expect(result.defaults).toEqual({
    'window.autoDetectColorScheme': true,
    'workbench.preferredDarkColorTheme': idFor('vs-dark'),
    'workbench.preferredLightColorTheme': idFor('vs'),
  })
}

describe('exporting a single theme', () => {
  it.each([
    ['Tokyo Night', 'dark', 'light', 'vsts-tokyo-night-dark.vsix'],
    ['GitHub Light Default', 'light', 'dark', 'vsts-github-light-default-light.vsix'],
  ] as const)('%s ships alone, without following the system', async (name, mode, other, filename) => {
    const user = userEvent.setup()
    renderApp()
    await pick(user, name)
    const result = await exportTheme(user)
    expect(result.name).toBe(filename)
    expect(result.labels).toEqual([name])
    expect(result.theme(mode)).not.toBeNull()
    expect(result.theme(other)).toBeNull()
    expect(result.defaults).toBeUndefined()
    expect(result.readme).not.toContain('autoDetectColorScheme')
  })

  it('goes back to a plain single theme when one of a pair is removed', async () => {
    const user = userEvent.setup()
    renderApp()
    await pick(user, 'Tokyo Night')
    await pick(user, 'GitHub Light Default')
    await user.click(screen.getByRole('button', { name: 'Remove Light theme' }))
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    const result = await exportTheme(user)
    expect(result.labels).toEqual(['Tokyo Night'])
    expect(result.defaults).toBeUndefined()
  })
})

describe('exporting a pair', () => {
  it.each([
    ['dark first', ['Tokyo Night', 'GitHub Light Default']],
    ['light first', ['GitHub Light Default', 'Tokyo Night']],
  ])('is the same package whichever is picked first (%s)', async (_, order) => {
    const user = userEvent.setup()
    renderApp()
    for (const name of order) expect(await pick(user, name)).toBe(false)
    const result = await exportTheme(user)
    expect(result.name).toBe('vsts-tokyo-night-github-light-default.vsix')
    expect(result.labels).toEqual(['Tokyo Night', 'GitHub Light Default'])
    expect(result.theme('dark').colors['editor.background']).toBe('#1a1b26')
    expect(result.theme('light').colors['editor.background']).toBe('#ffffff')
    expectFollowsSystem(result)
  })

  it('replacing one theme asks first and leaves the other alone', async () => {
    const user = userEvent.setup()
    renderApp()
    await pick(user, 'Tokyo Night')
    await pick(user, 'GitHub Light Default')
    expect(await pick(user, 'Night Owl')).toBe(true)
    const result = await exportTheme(user)
    expect(result.labels).toEqual(['Night Owl', 'GitHub Light Default'])
    expectFollowsSystem(result)
  })

  it('names both after a typed name', async () => {
    const user = userEvent.setup()
    renderApp()
    await pick(user, 'Tokyo Night')
    await pick(user, 'GitHub Light Default')
    await user.clear(screen.getByLabelText('Theme name'))
    await user.type(screen.getByLabelText('Theme name'), 'My Pair')
    const result = await exportTheme(user)
    expect(result.name).toBe('my-pair.vsix')
    expect(result.labels).toEqual(['My Pair Dark', 'My Pair Light'])
    expectFollowsSystem(result)
  })

  it('labels a hand-colored half as custom', async () => {
    const user = userEvent.setup()
    renderApp()
    await pick(user, 'Tokyo Night')
    await user.click(screen.getByText('hand-color light'))
    const result = await exportTheme(user)
    expect(result.labels).toEqual(['Tokyo Night', 'Custom Light'])
    expectFollowsSystem(result)
  })

  it('distinguishes the halves of one theme imported with both modes', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByText('import both modes'))
    const result = await exportTheme(user)
    expect(result.labels).toEqual(['Two Sided Dark', 'Two Sided Light'])
    expectFollowsSystem(result)
  })

  it('keeps ids and defaults in step when an icon theme is paired', async () => {
    const user = userEvent.setup()
    renderApp()
    await pick(user, 'Tokyo Night')
    await pick(user, 'GitHub Light Default')
    await user.click(screen.getByText('pair icons'))
    const result = await exportTheme(user)
    expect(result.pkg.extensionPack).toEqual(['pkief.material-icon-theme'])
    expectFollowsSystem(result)
  })

  it('reset empties both slots', async () => {
    const user = userEvent.setup()
    renderApp()
    await pick(user, 'Tokyo Night')
    await pick(user, 'GitHub Light Default')
    await user.click(screen.getByText('reset'))
    expect(screen.getAllByText('None yet')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /download theme/i })).toBeDisabled()
  })

  it('reset refills the name box after a typed name', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.type(screen.getByLabelText('Theme name'), ' mine')
    await user.click(screen.getByText('reset'))
    expect(screen.getByLabelText('Theme name')).toHaveValue('vsts')
  })

  it('"Clear All" on one half removes it from the export', async () => {
    const user = userEvent.setup()
    renderApp()
    await pick(user, 'Tokyo Night')
    await pick(user, 'GitHub Light Default')
    await user.click(screen.getAllByRole('button', { name: 'Clear All' })[1])
    const result = await exportTheme(user)
    expect(result.labels).toEqual(['Tokyo Night'])
    expect(result.defaults).toBeUndefined()
  })
})

describe('exporting a pair to a single-file format', () => {
  async function setupPair(user: ReturnType<typeof userEvent.setup>) {
    renderApp()
    await pick(user, 'Tokyo Night')
    await pick(user, 'GitHub Light Default')
    await user.selectOptions(screen.getByLabelText('Export format'), 'zed')
  }

  async function downloadEachMode(user: ReturnType<typeof userEvent.setup>) {
    const files = []
    for (const mode of ['Dark', 'Light']) {
      await user.click(screen.getByRole('button', { name: new RegExp(`^Show ${mode} theme`) }))
      await user.click(screen.getByRole('button', { name: /download theme|downloaded/i }))
      const { name, blob } = downloads.at(-1)!
      const { themes } = JSON.parse(await blob.text())
      files.push({ name, theme: themes[0].name, appearance: themes[0].appearance })
    }
    return files
  }

  it('names each file after the one theme it holds', async () => {
    const user = userEvent.setup()
    await setupPair(user)
    expect(await downloadEachMode(user)).toEqual([
      { name: 'vsts-tokyo-night-dark-zed-theme.json', theme: 'vsts-tokyo-night-dark', appearance: 'dark' },
      { name: 'vsts-github-light-default-light-zed-theme.json', theme: 'vsts-github-light-default-light', appearance: 'light' },
    ])
    // Going back to VS Code covers both again.
    await user.selectOptions(screen.getByLabelText('Export format'), 'vscode')
    expect(screen.getByLabelText('Theme name')).toHaveValue('vsts-tokyo-night-github-light-default')
  })

  it('adds the mode to a typed name', async () => {
    const user = userEvent.setup()
    await setupPair(user)
    await user.clear(screen.getByLabelText('Theme name'))
    await user.type(screen.getByLabelText('Theme name'), 'My Pair')
    expect(await downloadEachMode(user)).toEqual([
      { name: 'my-pair-dark-zed-theme.json', theme: 'My Pair Dark', appearance: 'dark' },
      { name: 'my-pair-light-zed-theme.json', theme: 'My Pair Light', appearance: 'light' },
    ])
  })
})
