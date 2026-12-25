import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { strFromU8, unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import { ExportPanel } from '../components/ExportPanel'
import { buildShareLink } from '../share/shareLink'
import { AssignmentsProvider } from '../store/AssignmentsContext'
import { loadPersistedTheme, savePersistedTheme, type PersistedTheme } from '../store/persistedTheme'
import { connectVsCodeHost, disconnectVsCodeHost } from './host'
import type { WebviewMessage } from './protocol'

const SESSION: PersistedTheme = {
  version: 1,
  mode: 'dark',
  themeName: 'My Theme',
  themeNameAutoTracked: false,
  assignments: { dark: [['comment', '#ff0000']], light: [] },
  chrome: { dark: { background: '#101010' }, light: {} },
}

type Answer = { ok: true; result: unknown } | { ok: false; error: string }

let sent: WebviewMessage[]
let answer: (message: WebviewMessage) => Answer

beforeEach(async () => {
  localStorage.clear()
  sent = []
  answer = (m) => ({ ok: true, result: m.type === 'load-state' ? { state: SESSION, canUndo: false } : `${m.type} done` })
  await connectVsCodeHost({
    postMessage(message) {
      sent.push(message)
      if (!('requestId' in message)) return
      const data = { type: 'response', requestId: message.requestId, ...answer(message) }
      window.dispatchEvent(new MessageEvent('message', { data }))
    },
  })
})
afterEach(disconnectVsCodeHost)

function renderPanel() {
  render(
    <AssignmentsProvider>
      <ExportPanel onSelectIconTheme={() => {}} />
    </AssignmentsProvider>,
  )
}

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
    await connectVsCodeHost({
      postMessage: (m) =>
        'requestId' in m &&
        window.dispatchEvent(
          new MessageEvent('message', { data: { type: 'response', requestId: m.requestId, ok: true, result: { state: { version: 99 }, canUndo: false } } }),
        ),
    })
    expect(loadPersistedTheme()).toBeNull()
  })

  it('applies only the modes that have colors', async () => {
    renderPanel()
    await userEvent.click(screen.getByRole('button', { name: 'Apply to VS Code' }))
    const request = find('apply-theme')
    expect(request?.activeMode).toBe('dark')
    expect(request?.themes.map((t) => t.mode)).toEqual(['dark'])
    expect(request?.themes[0].theme).toMatchObject({ type: 'dark', colors: { 'editor.background': '#101010' } })
    expect((await screen.findByRole('status')).textContent).toBe('apply-theme done')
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
    answer = () => ({ ok: false, error: 'The disk is full.' })
    renderPanel()
    const button = screen.getByRole('button', { name: 'Apply to VS Code' })
    await userEvent.click(button)
    expect(await screen.findByText('The disk is full.')).toBeTruthy()
    expect((button as HTMLButtonElement).disabled).toBe(false)
  })

  it('offers Undo only while there is an apply to go back from', async () => {
    renderPanel()
    const undoState = (canUndo: boolean) =>
      act(() => window.dispatchEvent(new MessageEvent('message', { data: { type: 'undo-state', canUndo } })))
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()

    undoState(true)
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(find('undo-apply')).toBeDefined()
    expect((await screen.findByRole('status')).textContent).toBe('undo-apply done')

    // As after an undo from the Command Palette: the old message no longer holds.
    undoState(false)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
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
