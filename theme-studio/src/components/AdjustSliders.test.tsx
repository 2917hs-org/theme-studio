import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AssignmentsProvider } from '../store/AssignmentsContext'
import type { AssignmentsContextValue } from '../store/assignmentsContextCore'
import { loadPersistedTheme } from '../store/persistedTheme'
import { useAssignments } from '../store/useAssignments'
import { decodeShareUrl } from '../share/shareLink'
import { contrastRatio } from '../theme/colorParse'
import { buildVSCodeTheme } from '../theme/themeBuilder'
import { AdjustSliders } from './AdjustSliders'
import { SharePanel } from './SharePanel'

let store: AssignmentsContextValue
function Probe() {
  store = useAssignments()
  return null
}

const THEME = {
  name: 'Night',
  variants: [
    {
      mode: 'dark' as const,
      chrome: { background: '#1a1b26', foreground: '#c0caf5' },
      assignments: new Map([['keyword', '#bb9af7'], ['string', '#9ece6a']]),
    },
  ],
}

function setup() {
  return render(
    <AssignmentsProvider>
      <Probe />
      <AdjustSliders />
      <SharePanel onCopied={() => {}} />
    </AssignmentsProvider>,
  )
}
const slider = (name = 'Code contrast') => screen.getByRole<HTMLInputElement>('slider', { name })
const slide = (value: number, name?: string) => fireEvent.change(slider(name), { target: { value: String(value) } })
const sharedPayload = () => {
  const post = screen.getByRole<HTMLAnchorElement>('link', { name: 'Share on Hacker News' })
  const decoded = decodeShareUrl(new URL(post.href).searchParams.get('u')!)
  if (!decoded.ok) throw new Error(decoded.reason)
  return decoded.payload
}

describe('AdjustSliders', () => {
  beforeEach(() => localStorage.clear())

  it('is disabled until something is colored', () => {
    setup()
    expect(slider()).toBeDisabled()
    act(() => store.importTheme(THEME))
    expect(slider()).toBeEnabled()
  })

  it('returns to the exact original colors after any amount of dragging', () => {
    setup()
    act(() => store.importTheme(THEME))
    for (const v of [-100, 40, 100, -35]) slide(v)
    expect(store.assignments.get('keyword')).not.toBe('#bb9af7')
    fireEvent.click(screen.getByRole('button', { name: 'Reset code contrast' }))
    expect(store.assignments).toEqual(THEME.variants[0].assignments)
    expect(store.chrome).toEqual(THEME.variants[0].chrome)
    expect(screen.queryByRole('button', { name: 'Reset code contrast' })).toBeNull()
  })

  it('keeps a color picked afterwards exact, and the others as they looked', () => {
    setup()
    act(() => store.importTheme(THEME))
    slide(-50)
    const softString = store.assignments.get('string')
    act(() => {
      store.setColor('keyword', '#ff8800')
      store.setColor('type', '#00ccff')
    })
    expect(store.assignments.get('keyword')).toBe('#ff8800')
    expect(store.assignments.get('type')).toBe('#00ccff')
    expect(store.assignments.get('string')).toBe(softString)
    expect(slider().value).toBe('0')
  })

  it('warns below 4.5:1 and names the color', () => {
    setup()
    act(() => store.importTheme(THEME))
    expect(screen.queryByText(/Hard to read/)).toBeNull()
    slide(-100)
    expect(screen.getByText(/Hard to read/)).toBeInTheDocument()
  })

  it('keeps each mode’s setting separate, and a new theme starts from the middle', () => {
    setup()
    act(() => store.importTheme(THEME))
    slide(30)
    act(() => store.setColor('keyword', '#0000ff', 'light'))
    act(() => store.setMode('light'))
    expect(slider().value).toBe('0')
    act(() => store.setMode('dark'))
    expect(slider().value).toBe('30')
    act(() => store.importTheme(THEME))
    expect(slider().value).toBe('0')
  })

  it('exports and shares the adjusted colors', () => {
    setup()
    act(() => store.importTheme(THEME))
    slide(-80)
    const shown = store.assignments.get('keyword')!
    expect(contrastRatio(shown, '#1a1b26')).toBeLessThan(contrastRatio('#bb9af7', '#1a1b26'))

    const exported = buildVSCodeTheme('x', 'dark', store.assignmentsFor('dark'), store.chromeFor('dark'))
    expect(exported.tokenColors.find((t) => t.scope === 'keyword')?.settings.foreground).toBe(shown)
    expect(exported.colors['editor.foreground']).toBe(store.chrome.foreground)

    expect(new Map(sharedPayload().assignments.dark).get('keyword')).toBe(shown)
    expect(sharedPayload().chrome.dark).toEqual(store.chrome)
  })

  it('survives a reload and can still be reset', () => {
    vi.useFakeTimers()
    const { unmount } = setup()
    act(() => store.importTheme(THEME))
    slide(45)
    slide(-30, 'Background contrast')
    slide(700, 'Letter thickness')
    const shown = store.assignments.get('keyword')
    act(() => {
      vi.advanceTimersByTime(600)
    })
    vi.useRealTimers()
    unmount()
    expect(loadPersistedTheme()?.contrast?.dark?.amount).toBe(45)
    setup()
    expect(slider().value).toBe('45')
    expect(slider('Background contrast').value).toBe('-30')
    expect(store.fontWeight).toBe(700)
    expect(store.assignments.get('keyword')).toBe(shown)
    slide(0)
    expect(store.assignments.get('keyword')).toBe('#bb9af7')
  })

  it('background contrast moves only the background, and goes back exactly', () => {
    setup()
    act(() => store.importTheme(THEME))
    slide(50, 'Background contrast')
    expect(contrastRatio(store.chrome.background!, '#c0caf5')).toBeGreaterThan(contrastRatio('#1a1b26', '#c0caf5'))
    expect(store.assignments).toEqual(THEME.variants[0].assignments)
    expect(store.chrome.foreground).toBe('#c0caf5')
    expect(sharedPayload().chrome.dark?.background).toBe(store.chrome.background)
    fireEvent.click(screen.getByRole('button', { name: 'Reset background contrast' }))
    expect(store.chrome).toEqual(THEME.variants[0].chrome)
  })

  it('the two contrast sliders leave each other’s colors alone', () => {
    setup()
    act(() => store.importTheme(THEME))
    slide(-40)
    const code = store.assignments
    slide(-60, 'Background contrast')
    expect(store.assignments).toEqual(code)
    const { background } = store.chrome
    act(() => store.setColor('type', '#00ccff'))
    expect(store.chrome.background).toBe(background)
    expect(slider('Background contrast').value).toBe('-60')
  })

  it('uses a background picked afterwards exactly', () => {
    setup()
    act(() => store.importTheme(THEME))
    slide(70, 'Background contrast')
    act(() => store.setChrome('dark', { background: '#202020' }))
    expect(store.chrome.background).toBe('#202020')
    expect(slider('Background contrast').value).toBe('0')
  })

  it('shares letter thickness, and leaves it out when regular', () => {
    setup()
    expect(sharedPayload()).not.toHaveProperty('fontWeight')
    slide(600, 'Letter thickness')
    expect(store.fontWeight).toBe(600)
    expect(sharedPayload().fontWeight).toBe(600)
    fireEvent.click(screen.getByRole('button', { name: 'Reset letter thickness' }))
    expect(store.fontWeight).toBe(400)
  })
})
