import type { ChromeOverride } from './chrome';
import type { ThemeMode } from './mode';
import { expandPalette } from './presetPalette';
import { THEME_PRESETS } from './presets';

/** Whether a mode holds exactly one of the presets, so replacing it loses nothing: one click brings it back. */
export function isUntouchedPreset(mode: ThemeMode, assignments: Map<string, string>, chrome: ChromeOverride): boolean {
  return THEME_PRESETS.some((preset) => {
    if (preset.mode !== mode || chrome.background !== preset.background || chrome.foreground !== preset.text) return false;
    const original = expandPalette(preset);
    return original.size === assignments.size && [...original].every(([scope, color]) => assignments.get(scope) === color);
  });
}
