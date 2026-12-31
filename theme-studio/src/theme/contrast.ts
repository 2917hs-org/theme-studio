import type { ChromeOverride } from './chrome';
import type { ThemeMode } from './mode';
import { defaultBackgroundFor, defaultForegroundFor } from './baseline';
import { contrastRatio, hexToHsv, hsvToHex, relativeLuminance } from './colorParse';

/** Slider position: -100 is softest, 0 leaves every color exactly as it is, 100 is sharpest. */
export const CONTRAST_LIMIT = 100;

/** WCAG AA minimum for body text. */
export const READABLE_CONTRAST = 4.5;

export function clampContrast(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(-CONTRAST_LIMIT, Math.min(CONTRAST_LIMIT, value));
}

/**
 * One line through every brightness of a hue: 0 is black, 1 the hue at full
 * brightness, 2 white. Luminance only rises along it, so it can be bisected.
 * A color itself sits at its own HSV value.
 */
function alongHue(hue: number, saturation: number, position: number): string {
  return position <= 1 ? hsvToHex(hue, saturation, position) : hsvToHex(hue, saturation * (2 - position), 1);
}

/**
 * Moves `color` toward or away from `background`, keeping its hue. Contrast is
 * measured as a share of the most this background allows. Softening scales
 * that share down; sharpening bends it up toward the limit without reaching
 * it. Either way, a color that stood out more than another still does.
 */
export function adjustColorContrast(color: string, background: string, amount: number): string {
  if (amount === 0) return color;
  const backgroundLuminance = relativeLuminance(background);
  const lighter = relativeLuminance(color) > backgroundLuminance;
  const strongest = contrastRatio(lighter ? '#ffffff' : '#000000', background);
  const current = contrastRatio(color, background);
  if (current <= 1 || strongest <= 1) return color;

  const strength = Math.abs(amount) / CONTRAST_LIMIT;
  const share = Math.min(1, Math.log(current) / Math.log(strongest));
  const nextShare = amount < 0 ? share * (1 - 0.35 * strength) : Math.pow(share, 1 - 0.45 * strength);
  const target = Math.pow(strongest, nextShare);
  const targetLuminance = lighter ? target * (backgroundLuminance + 0.05) - 0.05 : (backgroundLuminance + 0.05) / target - 0.05;

  const { h, s } = hexToHsv(color);
  let low = 0;
  let high = 2;
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    if (relativeLuminance(alongHue(h, s, mid)) < targetLuminance) low = mid;
    else high = mid;
  }
  return alongHue(h, s, high);
}

// How far the softest setting moves a background's brightness, and the
// mid-grey it stops at so a dark theme never turns light or the reverse.
const BACKGROUND_SHIFT = 0.16;
const BACKGROUND_MIDPOINT = 0.6;

/** Moves a background toward black (dark themes) or white (light ones) when sharper, and toward the middle when softer. Keeps its hue. */
export function adjustBackground(background: string, mode: ThemeMode, amount: number): string {
  if (amount === 0) return background;
  const strength = Math.abs(amount) / CONTRAST_LIMIT;
  const { h, s, v } = hexToHsv(background);
  if (mode === 'dark') {
    const value = amount > 0 ? v * (1 - strength) : Math.min(v + BACKGROUND_SHIFT * strength, Math.max(v, BACKGROUND_MIDPOINT));
    return hsvToHex(h, s, value);
  }
  if (amount > 0) return hsvToHex(h, s * (1 - strength), v + (1 - v) * strength);
  return hsvToHex(h, s, Math.max(v - BACKGROUND_SHIFT * strength, Math.min(v, BACKGROUND_MIDPOINT)));
}

/** Everything one mode's theme is made of, as the user picked it — before the contrast sliders. */
export interface ThemeSlot {
  assignments: Map<string, string>;
  chrome: ChromeOverride;
  /** The code contrast slider. */
  contrast: number;
  /** The background contrast slider. */
  backgroundContrast: number;
  /** Default text color locked in by an earlier contrast change, for themes that don't set their own. */
  lockedText?: string;
}

export function emptySlot(): ThemeSlot {
  return { assignments: new Map(), chrome: {}, contrast: 0, backgroundContrast: 0 };
}

/**
 * The colors a slot really shows and exports, with its contrast applied. Code
 * contrast means nothing until something is colored, and is worked out against
 * the background as picked, so the two sliders never move each other's colors.
 */
export function resolveSlot(mode: ThemeMode, slot: ThemeSlot): Pick<ThemeSlot, 'assignments' | 'chrome'> {
  const { assignments, contrast, backgroundContrast, lockedText } = slot;
  const background = defaultBackgroundFor(mode, slot.chrome);
  const chrome =
    backgroundContrast === 0
      ? slot.chrome
      : { ...slot.chrome, background: adjustBackground(background, mode, backgroundContrast) };
  if (assignments.size === 0 || (contrast === 0 && !lockedText)) return { assignments, chrome };

  // A theme reuses ~20 colors across ~160 scopes, so each is only worked out once.
  const adjusted = new Map<string, string>();
  const adjust = (color: string) => {
    let next = adjusted.get(color);
    if (next === undefined) {
      next = adjustColorContrast(color, background, contrast);
      adjusted.set(color, next);
    }
    return next;
  };
  return {
    assignments: contrast === 0 ? assignments : new Map([...assignments].map(([scope, color]) => [scope, adjust(color)])),
    chrome: { ...chrome, foreground: adjust(chrome.foreground ?? lockedText ?? defaultForegroundFor(mode)) },
  };
}

/** Makes the code colors on screen the slot's own and re-centers code contrast, so a color picked next stays exactly as picked. */
export function lockContrast(mode: ThemeMode, slot: ThemeSlot): ThemeSlot {
  if (slot.assignments.size === 0) return { ...slot, contrast: 0, lockedText: undefined };
  if (slot.contrast === 0) return slot;
  const { assignments, chrome } = resolveSlot(mode, slot);
  return slot.chrome.foreground
    ? { ...slot, assignments, chrome: { ...slot.chrome, foreground: chrome.foreground }, contrast: 0 }
    : { ...slot, assignments, contrast: 0, lockedText: chrome.foreground };
}

// Scopes themes dim on purpose. Presets give quoted text the comment color.
const isMeantToBeDim = (scope: string) => /^(comment|punctuation\.definition\.comment|markup\.quote)(\.|$)/.test(scope);

export interface ContrastReport {
  text: number;
  /** The hardest color to read. Comments and quotes don't count: they're dim on purpose. */
  weakest: { scope: string | null; ratio: number };
}

/** Measures colors as shown, so pass resolved ones. */
export function measureContrast(mode: ThemeMode, assignments: Map<string, string>, chrome: ChromeOverride): ContrastReport {
  const background = defaultBackgroundFor(mode, chrome);
  const text = contrastRatio(defaultForegroundFor(mode, chrome), background);
  let weakest: ContrastReport['weakest'] = { scope: null, ratio: text };
  for (const [scope, color] of assignments) {
    if (isMeantToBeDim(scope)) continue;
    const ratio = contrastRatio(color, background);
    if (ratio < weakest.ratio) weakest = { scope, ratio };
  }
  return { text, weakest };
}
