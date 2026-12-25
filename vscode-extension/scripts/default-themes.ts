import type { ThemeMode } from '../../theme-studio/src/theme/mode';
import { THEME_PRESETS } from '../../theme-studio/src/theme/presets';
import { expandPalette } from '../../theme-studio/src/theme/presetPalette';
import { buildVSCodeTheme } from '../../theme-studio/src/theme/themeBuilder';

// What the two TintCode themes look like before anything has been applied.
function defaultTheme(label: string, mode: ThemeMode) {
  const preset = THEME_PRESETS.find((p) => p.mode === mode);
  if (!preset) throw new Error(`No ${mode} preset to build a default theme from.`);
  return buildVSCodeTheme(label, mode, expandPalette(preset), { background: preset.background, foreground: preset.text });
}

export const defaultThemes = {
  dark: defaultTheme('TintCode Dark', 'dark'),
  light: defaultTheme('TintCode Light', 'light'),
};
