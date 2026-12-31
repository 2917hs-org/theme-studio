import type { ApplyThemeRequest, HostState, HostThemeMode } from './protocol';

/** Whether applying these themes now would change nothing: VS Code has the same colors and letter thickness, and is set to use them. */
export function isLive(
  themes: ApplyThemeRequest['themes'],
  activeMode: HostThemeMode,
  fontWeight: number | null,
  host: Omit<HostState, 'canUndo'>,
): boolean {
  const { themeFiles, selected, followsSystem } = host;
  if (themes.length === 0 || fontWeight !== host.fontWeight) return false;
  // Written the same way as the extension writes them (see ThemeStore.applyNow).
  if (!themes.every(({ mode, theme }) => themeFiles[mode] === JSON.stringify(theme, null, 2))) return false;
  const modes = themes.map((t) => t.mode);
  if (followsSystem) return modes.every((m) => selected.includes(m));
  // Otherwise only one theme is in use, and applying picks the one on screen in the studio.
  return selected.includes(modes.includes(activeMode) ? activeMode : modes[0]);
}
