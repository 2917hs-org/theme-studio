// Messages between the studio running in a VS Code webview and the extension
// that hosts it (../../../vscode-extension). Both sides import these types, so
// this file stays free of imports from either one.

export type HostThemeMode = 'dark' | 'light';

/** Applying rewrites the extension's own "TintCode Dark" / "TintCode Light" themes and switches to them. */
export interface ApplyThemeRequest {
  type: 'apply-theme';
  /** The mode on screen in the studio — the one to show when VS Code isn't following the system's dark/light mode. */
  activeMode: HostThemeMode;
  /** Only the modes with something in them; the other TintCode theme is left as it was. */
  themes: Array<{ mode: HostThemeMode; theme: object }>;
  /** For `editor.fontWeight`. Null takes back a thickness set by an earlier apply, and otherwise leaves the setting alone. */
  fontWeight: number | null;
}

/** Installs a generated .vsix as its own extension, independent of TintCode. */
export interface InstallThemeRequest {
  type: 'install-theme';
  activeMode: HostThemeMode;
  extensionId: string;
  vsix: Uint8Array;
  /** The id VS Code stores in its settings for each theme inside the .vsix. */
  themes: Array<{ mode: HostThemeMode; id: string }>;
}

/** Goes back to how things were before the most recent apply. */
export interface UndoApplyRequest {
  type: 'undo-apply';
}

export interface SaveFileRequest {
  type: 'save-file';
  filename: string;
  content: string;
}

export interface LoadStateRequest {
  type: 'load-state';
}

/** What VS Code has right now, so the studio can tell whether its own colors are live. */
export interface HostState {
  canUndo: boolean;
  /** The contents of the TintCode theme files. */
  themeFiles: Partial<Record<HostThemeMode, string>>;
  /** The modes for which VS Code is set to use a TintCode theme. Only ever one unless it follows the system. */
  selected: HostThemeMode[];
  /** Whether VS Code follows the system's dark/light mode. */
  followsSystem: boolean;
  /** The letter thickness an apply set, while it's still in use. */
  fontWeight: number | null;
}

export interface LoadStateResult {
  state: unknown;
  /** The mode VS Code is showing, for a studio with nothing in it yet. */
  mode: HostThemeMode;
  host: HostState;
}

export type HostRequest = ApplyThemeRequest | InstallThemeRequest | UndoApplyRequest | SaveFileRequest | LoadStateRequest;

/**
 * Sent without waiting for an answer. `reload` only reopens the studio;
 * `restart` reloads the whole VS Code window, which also loads a newly
 * installed version of the extension.
 */
export type HostNotification = { type: 'save-state'; state: unknown } | { type: 'reload' } | { type: 'restart' };

export type WebviewMessage = (HostRequest & { requestId: number }) | HostNotification;

/** Sent by the extension after every apply or undo, and whenever VS Code switches themes. */
export interface HostStateMessage {
  type: 'host-state';
  host: HostState;
}

/** The apply command or its keyboard shortcut, which VS Code handles before the studio could. */
export interface RunApplyMessage {
  type: 'run-apply';
}

export type HostMessage = HostResponse | HostStateMessage | RunApplyMessage;

export type HostResponse =
  | { type: 'response'; requestId: number; ok: true; result: unknown }
  | { type: 'response'; requestId: number; ok: false; error: string };
