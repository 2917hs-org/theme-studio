import type { PresetField } from '../theme/presetPalette';
import { accentColorsByField } from '../export/baseRoles';
import { baselineColorsFor } from '../theme/baseline';
import { editorColorsFor } from '../theme/workbenchColors';
import { hexToRgb, rgbToHex } from '../theme/colorParse';
import type { ChromeOverride } from '../theme/chrome';
import type { ThemeMode } from '../theme/mode';

interface Span {
  text: string;
  field?: PresetField;
}
type Line = Span[];

const kw = (text: string): Span => ({ text, field: 'keywords' });
const str = (text: string): Span => ({ text, field: 'strings' });
const fn = (text: string): Span => ({ text, field: 'functions' });
const fnBuiltin = (text: string): Span => ({ text, field: 'functionsBuiltin' });
const type = (text: string): Span => ({ text, field: 'types' });
const cmt = (text: string): Span => ({ text, field: 'comments' });
const variable = (text: string): Span => ({ text, field: 'variables' });
const prop = (text: string): Span => ({ text, field: 'variablesProperty' });
const con = (text: string): Span => ({ text, field: 'constants' });
const plain = (text: string): Span => ({ text });

// A small, fixed mock snippet touching most of the roles a hand-colored
// theme actually assigns — deliberately not the real TextMate tokenizer
// (see previewTokenize.ts for that path): that needs an async grammar load,
// which would force buildVsixBlobSync's caller to await it, breaking the
// same-tick Safari download requirement documented on downloadBlob below.
// A fixed, hand-tagged snippet renders with nothing but data already in
// memory, so it stays fully synchronous.
const SAMPLE_LINES: Line[] = [
  [cmt('// A tiny greeter, colored with your theme')],
  [kw('class'), plain(' '), type('Greeter'), plain(' {')],
  [plain('  '), fn('constructor'), plain('('), variable('name'), plain(') {')],
  [plain('    '), kw('this'), plain('.'), prop('name'), plain(' = '), variable('name'), plain(';')],
  [plain('  }')],
  [plain('')],
  [plain('  '), fn('greet'), plain('() {')],
  [
    plain('    '),
    kw('return'),
    plain(' `'),
    str('Hello, '),
    plain('${'),
    kw('this'),
    plain('.'),
    prop('name'),
    plain('}'),
    str('!'),
    plain('`;'),
  ],
  [plain('  }')],
  [plain('}')],
  [plain('')],
  [kw('const'), plain(' '), variable('user'), plain(' = '), kw('new'), plain(' '), type('Greeter'), plain('('), str('"Ada"'), plain(');')],
  [
    variable('console'),
    plain('.'),
    fnBuiltin('log'),
    plain('('),
    variable('user'),
    plain('.'),
    fn('greet'),
    plain('(), '),
    con('true'),
    plain(');'),
  ],
];

function mix(hexA: string, hexB: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(hexA);
  const [br, bg, bb] = hexToRgb(hexB);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Uint8Array | null {
  const dataUrl = canvas.toDataURL('image/png');
  const comma = dataUrl.indexOf(',');
  const base64 = comma === -1 ? '' : dataUrl.slice(comma + 1);
  if (!base64) return null;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Re-encodes rendered PNG bytes as a `data:` URI for embedding directly in
 * markdown. VS Code only resolves a README's *relative* image paths
 * against the `repository` field's raw-content host — that's how the
 * Marketplace renders them, but it means a locally-installed (sideloaded
 * .vsix) extension's own bundled image never loads there, since there's no
 * published repo for those relative paths to resolve against (see
 * microsoft/vscode#11136, #23910). A self-contained data URI has no path
 * to resolve, so it renders identically whether the extension came from a
 * .vsix or the Marketplace.
 */
export function pngBytesToDataUri(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:image/png;base64,${btoa(binary)}`;
}

const FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

/**
 * Renders a static PNG "screenshot" of `title` colored per `assignments` —
 * embedded in the exported .vsix so VS Code's Extensions "Details" tab
 * (which renders the bundled README verbatim, see buildVsix.ts) has
 * something to show instead of a blank preview. Returns null wherever
 * canvas 2D isn't available (e.g. jsdom in tests) — the caller ships
 * without a preview image rather than failing the whole export, the same
 * fallback shape buildVsix.ts already uses for the extension icon.
 */
export function renderThemePreviewPng(
  mode: ThemeMode,
  assignments: Map<string, string>,
  chrome: ChromeOverride | undefined,
  title: string,
): Uint8Array | null {
  try {
    const canvas = document.createElement('canvas');
    const dpr = 2;
    const fontSize = 13;
    const lineHeight = 20;
    const padX = 18;
    const padTop = 14;
    const padBottom = 14;
    const titleBarHeight = 32;
    const gutterWidth = 30;
    const width = 620;
    const height = titleBarHeight + padTop + padBottom + SAMPLE_LINES.length * lineHeight;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(dpr, dpr);

    const baseline = baselineColorsFor(mode, chrome);
    const background = baseline['editor.background'];
    const foreground = baseline['editor.foreground'];
    const lineNumberColor = editorColorsFor(mode, assignments, chrome)['editorLineNumber.foreground'];
    const fieldColors = accentColorsByField(assignments);

    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    const titleBarColor = mix(background, foreground, 0.06);
    ctx.fillStyle = titleBarColor;
    ctx.fillRect(0, 0, width, titleBarHeight);

    const dotColors = ['#ff5f56', '#ffbd2e', '#27c93f'];
    dotColors.forEach((color, i) => {
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.arc(padX + i * 18, titleBarHeight / 2, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = mix(background, foreground, 0.55);
    ctx.font = `600 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, width / 2, titleBarHeight / 2);

    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `${fontSize}px ${FONT_FAMILY}`;
    const gutterColor = mix(background, lineNumberColor, 0.9);
    SAMPLE_LINES.forEach((_, i) => {
      const y = titleBarHeight + padTop + i * lineHeight + fontSize;
      ctx.fillStyle = gutterColor;
      ctx.fillText(String(i + 1), padX + gutterWidth - 8, y);
    });

    ctx.textAlign = 'left';
    SAMPLE_LINES.forEach((line, i) => {
      const y = titleBarHeight + padTop + i * lineHeight + fontSize;
      let x = padX + gutterWidth + 8;
      for (const span of line) {
        ctx.fillStyle = (span.field && fieldColors[span.field]) || foreground;
        ctx.fillText(span.text, x, y);
        x += ctx.measureText(span.text).width;
      }
    });

    return canvasToPngBytes(canvas);
  } catch (err) {
    console.error('Failed to render theme preview image:', err);
    return null;
  }
}
