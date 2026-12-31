import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { strFromU8, unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import { ExportPanel } from '../components/ExportPanel'
import { buildShareLink } from '../share/shareLink'
import { AssignmentsProvider } from '../store/AssignmentsContext'
import { loadPersistedTheme, savePersistedTheme, type PersistedTheme } from '../store/persistedTheme'
import { connectVsCodeHost, disconnectVsCodeHost } from './host'
import type { HostMessage, HostState, WebviewMessage } from './protocol'
import { THEME_PRESETS } from '../theme/presets'
import { buildVSCodeTheme } from '../theme/themeBuilder'

const SESSION: PersistedTheme = {
  version: 1,
  mode: 'dark',
  themeName: 'My Theme',
  themeNameAutoTracked: false,
  assignments: { dark: [['comment', '#ff0000']], light: [] },
  chrome: { dark: { background: '#101010' }, light: {} },
}

const HOST: HostState = { canUndo: false, themeFiles: {}, selected: [], followsSystem: false, fontWeight: null }

type Answer = { ok: true; result: unknown } | { ok: false; error: string }

let sent: WebviewMessage[]
let answer: (message: WebviewMessage) => Answer

async function connect(state: unknown = SESSION) {
  answer = (m) => ({ ok: true, result: m.type === 'load-state' ? { state, mode: 'dark', host: HOST } : `${m.type} done` })
  await connectVsCodeHost({
    postMessage(message) {
      sent.push(message)
      if (!('requestId' in message)) return
      const data = { type: 'response', requestId: message.requestId, ...answer(message) }
      window.dispatchEvent(new MessageEvent('message', { data }))
    },
  })
}

beforeEach(async () => {
  localStorage.clear()
  sent = []
  await connect()
})
afterEach(disconnectVsCodeHost)

function renderPanel() {
  render(
    <AssignmentsProvider>
      <ExportPanel onSelectIconTheme={() => {}} />
    </AssignmentsProvider>,
  )
}

const fromVsCode = (message: HostMessage) => act(() => window.dispatchEvent(new MessageEvent('message', { data: message })))

const find = <T extends WebviewMessage['type']>(type: T) =>
  sent.find((m): m is Extract<WebviewMessage, { type: T }> => m.type === type)

describe('the studio inside VS Code', () => {
  it('keeps the session in VS Code instead of localStorage', () => {
    expect(loadPersistedTheme()).toEqual(SESSION)
    savePersistedTheme(SESSION)
    expect(find('save-state')?.state).toEqual(SESSION)
    expect(localStorage.length).toBe(0)
  })

  it('starts fresh when the stored session is not usable', async () => {
    await connect({ version: 99 })
    expect(loadPersistedTheme()).toBeNull()
  })

  it('starts in the mode VS Code is showing when nothing is colored yet', async () => {
    await connect(null)
    render(<App />)
    expect(document.documentElement.getAttribute('data-app-theme')).toBe('dark')
  })

  it('applies only the modes that have colors', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Apply to VS Code' }))
    const request = find('apply-theme')
    expect(request?.activeMode).toBe('dark')
    expect(request?.themes.map((t) => t.mode)).toEqual(['dark'])
    expect(request?.themes[0].theme).toMatchObject({ type: 'dark', colors: { 'editor.background': '#101010' } })
    expect(await screen.findByText('apply-theme done')).toBeTruthy()
  })

  it('installs a .vsix whose ids match the ones it tells VS Code to select', async () => {
    renderPanel()
    await userEvent.click(screen.getByRole('button', { name: 'Save as permanent theme' }))
    await waitFor(() => expect(find('install-theme')).toBeDefined())
    const request = find('install-theme')!
    const manifest = JSON.parse(strFromU8(unzipSync(request.vsix)['extension/package.json']))
    expect(request.extensionId).toBe(`${manifest.publisher}.${manifest.name}`)
    expect(request.themes).toEqual([{ mode: 'dark', id: manifest.contributes.themes[0].id }])
    expect(manifest.contributes.themes[0].label).toBe('My Theme')
    expect(manifest.version).not.toBe('1.0.0')
  })

  it('shows why VS Code could not apply a theme, and lets you retry', async () => {
    render(<App />)
    answer = () => ({ ok: false, error: 'The disk is full.' })
    const button = screen.getByRole('button', { name: 'Apply to VS Code' })
    await userEvent.click(button)
    expect(await screen.findByText('The disk is full.')).toBeTruthy()
    expect((button as HTMLButtonElement).disabled).toBe(false)
  })

  it('offers Undo only while there is an apply to go back from', async () => {
    render(<App />)
    expect(screen.queryByRole('button', { name: 'Undo apply' })).toBeNull()

    fromVsCode({ type: 'host-state', host: { ...HOST, canUndo: true } })
    await userEvent.click(screen.getByRole('button', { name: 'Undo apply' }))
    expect(find('undo-apply')).toBeDefined()
    expect(await screen.findByText('undo-apply done')).toBeTruthy()

    fromVsCode({ type: 'host-state', host: HOST })
    expect(screen.queryByRole('button', { name: 'Undo apply' })).toBeNull()
  })

  it('says when the colors are live, and when they no longer are', () => {
    render(<App />)
    const theme = buildVSCodeTheme('TintCode Dark', 'dark', new Map([['comment', '#ff0000']]), { background: '#101010' })
    const themeFiles = { dark: JSON.stringify(theme, null, 2) }
    fromVsCode({ type: 'host-state', host: { ...HOST, themeFiles, selected: ['dark'] } })
    expect(screen.getByRole('button', { name: 'Applied' })).toBeTruthy()

    // The user picked another theme in VS Code.
    fromVsCode({ type: 'host-state', host: { ...HOST, themeFiles } })
    expect(screen.getByRole('button', { name: 'Apply to VS Code' })).toBeTruthy()
  })

  it('applies from the keyboard shortcut', async () => {
    render(<App />)
    fromVsCode({ type: 'run-apply' })
    expect(find('apply-theme')).toBeDefined()
    expect(await screen.findByText('apply-theme done')).toBeTruthy()
  })

  it('sends the letter thickness, and nothing for regular', async () => {
    render(<App />)
    const slider = screen.getByRole('slider', { name: 'Letter thickness' })
    fireEvent.change(slider, { target: { value: '600' } })
    await userEvent.click(screen.getByRole('button', { name: 'Apply to VS Code' }))
    expect(find('apply-theme')?.fontWeight).toBe(600)

    sent = []
    fireEvent.change(slider, { target: { value: '400' } })
    await userEvent.click(screen.getByRole('button', { name: 'Apply to VS Code' }))
    expect(find('apply-theme')?.fontWeight).toBeNull()
  })

  it('explains the shortcut when there is nothing to apply', async () => {
    await connect(null)
    render(<App />)
    fromVsCode({ type: 'run-apply' })
    expect(find('apply-theme')).toBeUndefined()
    expect(screen.getByText('Pick a preset or color a token first.')).toBeTruthy()
  })

  it('switches between untouched presets without asking, but not over edited colors', async () => {
    await connect(null)
    render(<App />)
    const [first, second] = THEME_PRESETS.filter((p) => p.mode === 'dark')
    const pick = (name: string) => userEvent.click(screen.getByTitle(new RegExp(`^Apply the ${name} preset`)))
    await pick(first.name)
    await pick(second.name)
    expect(screen.queryByRole('alertdialog')).toBeNull()

    fireEvent.change(screen.getByLabelText('Type a hex, rgb(), or hsl() background color'), { target: { value: '#123456' } })
    await pick(first.name)
    expect(screen.getByRole('alertdialog')).toBeTruthy()
  })

  it('suggests a name that reads well in the theme picker', () => {
    renderPanel()
    expect((screen.getByRole('textbox', { name: 'Theme name' }) as HTMLInputElement).value).toBe('My Theme')
  })

  it('asks VS Code to restart from the top bar', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Restart extension' }))
    expect(find('restart')).toBeDefined()
  })

  it('makes share links that open on the website', () => {
    const link = buildShareLink({ ...SESSION, productThemeName: null, pairedIconTheme: null })
    expect(link.startsWith('https://www.tintcode.com/?t=')).toBe(true)
  })
})
