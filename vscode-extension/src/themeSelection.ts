import * as vscode from 'vscode';
import type { HostThemeMode } from '../../theme-studio/src/vscode/protocol';

export const MODE_LABEL: Record<HostThemeMode, string> = { dark: 'Dark', light: 'Light' };

const PREFERRED_SETTING: Record<HostThemeMode, string> = {
  dark: 'workbench.preferredDarkColorTheme',
  light: 'workbench.preferredLightColorTheme',
};

// How long VS Code gets to switch modes after it starts following the system.
const MODE_SWITCH_MS = 1500;

export function currentMode(): HostThemeMode {
  const { kind } = vscode.window.activeColorTheme;
  return kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight ? 'light' : 'dark';
}

const THEME_SETTINGS = ['workbench.colorTheme', PREFERRED_SETTING.dark, PREFERRED_SETTING.light];

/** The user's own values for the settings that pick a theme. Missing means not set there. */
export type SelectionSnapshot = Record<string, { user?: string; workspace?: string }>;

export function snapshotSelection(): SelectionSnapshot {
  const config = vscode.workspace.getConfiguration();
  return Object.fromEntries(
    THEME_SETTINGS.map((key) => {
      const setting = config.inspect<string>(key);
      return [key, { user: setting?.globalValue, workspace: setting?.workspaceValue }];
    }),
  );
}

/** Puts back what an apply changed from `before` to `after`, leaving alone any setting the user has changed since. */
export async function restoreSelection(before: SelectionSnapshot, after: SelectionSnapshot): Promise<void> {
  const current = snapshotSelection();
  const config = vscode.workspace.getConfiguration();
  for (const key of THEME_SETTINGS) {
    for (const [scope, target] of [
      ['user', vscode.ConfigurationTarget.Global],
      ['workspace', vscode.ConfigurationTarget.Workspace],
    ] as const) {
      const previous = before[key]?.[scope];
      const applied = after[key]?.[scope];
      if (previous !== applied && current[key][scope] === applied) await config.update(key, previous, target);
    }
  }
}

export function followsSystem(defaultValue?: boolean): boolean {
  const setting = vscode.workspace.getConfiguration().inspect<boolean>('window.autoDetectColorScheme');
  return setting?.workspaceValue ?? setting?.globalValue ?? defaultValue ?? setting?.defaultValue ?? false;
}

/** The id of the theme VS Code is set to use in each mode. Without following the system, one theme covers both. */
export function selectedThemeIds(): Partial<Record<HostThemeMode, string>> {
  const config = vscode.workspace.getConfiguration();
  if (!followsSystem()) {
    const id = config.get<string>('workbench.colorTheme');
    return { dark: id, light: id };
  }
  return { dark: config.get<string>(PREFERRED_SETTING.dark), light: config.get<string>(PREFERRED_SETTING.light) };
}

/** Whether a settings change can affect which theme is selected. */
export function affectsSelection(event: vscode.ConfigurationChangeEvent): boolean {
  return [...THEME_SETTINGS, 'window.autoDetectColorScheme'].some((key) => event.affectsConfiguration(key));
}

/** The id of the theme VS Code is showing. */
export function currentThemeId(): string | undefined {
  const key = followsSystem() ? PREFERRED_SETTING[currentMode()] : 'workbench.colorTheme';
  return vscode.workspace.getConfiguration().get<string>(key);
}

async function updateSetting(key: string, value: string): Promise<void> {
  const config = vscode.workspace.getConfiguration();
  const setting = config.inspect<string>(key);
  // A workspace value would hide a user-level one, so write where the current
  // value lives — the same thing VS Code's own theme picker does.
  const inWorkspace = setting?.workspaceValue !== undefined;
  // A matching default isn't enough to skip this: every saved dark + light pair
  // sets its own, and which one wins can change when VS Code restarts.
  if ((inWorkspace ? setting?.workspaceValue : setting?.globalValue) === value) return;
  await config.update(key, value, inWorkspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global);
}

/** The mode on screen once VS Code, which was showing `previous`, has started following the system. */
function modeAfterSwitch(previous: HostThemeMode): Promise<HostThemeMode> {
  if (currentMode() !== previous) return Promise.resolve(currentMode());
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      listener.dispose();
      resolve(currentMode());
    };
    // No change by then means the system's mode is the one already showing.
    const timer = setTimeout(finish, MODE_SWITCH_MS);
    const listener = vscode.window.onDidChangeActiveColorTheme(() => {
      if (currentMode() !== previous) finish();
    });
  });
}

/**
 * Points VS Code at the given themes and returns the mode it will show.
 * VS Code ignores `workbench.colorTheme` while it follows the system's
 * dark/light mode, so that case sets the preferred theme per mode instead.
 * Pass `modeBeforeFollowing` when following the system was only just turned on.
 */
export async function selectThemes(
  ids: Partial<Record<HostThemeMode, string>>,
  activeMode: HostThemeMode,
  options: { followsSystemByDefault?: boolean; modeBeforeFollowing?: HostThemeMode } = {},
): Promise<HostThemeMode> {
  if (followsSystem(options.followsSystemByDefault)) {
    for (const mode of ['dark', 'light'] as const) {
      const id = ids[mode];
      if (id) await updateSetting(PREFERRED_SETTING[mode], id);
    }
    return options.modeBeforeFollowing ? modeAfterSwitch(options.modeBeforeFollowing) : currentMode();
  }
  const mode = ids[activeMode] ? activeMode : activeMode === 'dark' ? 'light' : 'dark';
  const id = ids[mode];
  if (id) await updateSetting('workbench.colorTheme', id);
  return mode;
}

/** Explains what just happened, including when the system's mode means the new theme isn't on screen yet. */
export function describeSelection(modes: HostThemeMode[], shown: HostThemeMode): string {
  if (modes.length === 1 && modes[0] !== shown) {
    return `VS Code follows your system's ${shown} mode right now, so you'll see it when the system switches to ${modes[0]}.`;
  }
  return modes.length > 1 ? `Showing the ${shown} one.` : '';
}
