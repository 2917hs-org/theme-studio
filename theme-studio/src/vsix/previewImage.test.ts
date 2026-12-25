import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderThemePreviewPng } from './previewImage'

// A real (if trivial) PNG data URL — just needs to base64-decode to
// something, since renderThemePreviewPng only cares that toDataURL
// produced a non-empty payload, not that it's a rendering of anything.
const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

interface StubCtx {
  fillStyle: string
  font: string
  textAlign: string
  textBaseline: string
  fillRect: ReturnType<typeof vi.fn>
  fillText: ReturnType<typeof vi.fn>
  measureText: ReturnType<typeof vi.fn>
  beginPath: ReturnType<typeof vi.fn>
  arc: ReturnType<typeof vi.fn>
  fill: ReturnType<typeof vi.fn>
  scale: ReturnType<typeof vi.fn>
  calls: { text: string; color: string }[]
}

// jsdom ships no real canvas backend (see the "Not implemented" warning
// buildVsix.test.ts tolerates) — stubbed here so this module's own
// rendering logic (which span gets which color, that a PNG comes out the
// other end) is actually exercised rather than only ever hitting the
// null-context fallback.
function stubCanvas(): StubCtx {
  const calls: { text: string; color: string }[] = []
  const ctx: StubCtx = {
    fillStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: vi.fn(),
    fillText: vi.fn((text: string) => {
      calls.push({ text, color: ctx.fillStyle })
    }),
    measureText: vi.fn(() => ({ width: 7 })),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    scale: vi.fn(),
    calls,
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(`data:image/png;base64,${PNG_1X1_BASE64}`)
  return ctx
}

describe('renderThemePreviewPng', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns null when canvas 2D is unavailable, rather than throwing', () => {
    // jsdom's default (no canvas backend installed): getContext returns null.
    expect(renderThemePreviewPng('dark', new Map(), undefined, 'Midnight')).toBeNull()
  })

  it('decodes the rendered PNG data URL into raw bytes when a 2D context is available', () => {
    stubCanvas()
    const bytes = renderThemePreviewPng('dark', new Map(), undefined, 'Midnight')
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes).not.toBeNull()
    // PNG file signature
    expect(Array.from(bytes!.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  })

  it('colors a sample-code span from its assigned field, and falls back to the theme foreground when unassigned', () => {
    const ctx = stubCanvas()
    renderThemePreviewPng('dark', new Map([['keyword.control', '#ff0000']]), undefined, 'Midnight')

    const classKeyword = ctx.calls.find((c) => c.text === 'class')
    expect(classKeyword?.color).toBe('#ff0000')

    // The sample's plain punctuation (never tagged with a field) always
    // falls back to the editor foreground, dark baseline here since no
    // chrome override was given.
    const punctuation = ctx.calls.find((c) => c.text === '}')
    expect(punctuation?.color).toBe('#d4d4d4')
  })

  it('returns null (rather than throwing) if the canvas produces an empty data URL', () => {
    const ctx = stubCanvas()
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:,')
    expect(renderThemePreviewPng('dark', new Map(), undefined, 'Midnight')).toBeNull()
    expect(ctx.fillRect).toHaveBeenCalled()
  })
})
