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

export interface LoadStateResult {
  state: unknown;
  canUndo: boolean;
}

export type HostRequest = ApplyThemeRequest | InstallThemeRequest | UndoApplyRequest | SaveFileRequest | LoadStateRequest;

/**
 * Sent without waiting for an answer. `reload` only reopens the studio;
 * `restart` reloads the whole VS Code window, which also loads a newly
 * installed version of the extension.
 */
export type HostNotification = { type: 'save-state'; state: unknown } | { type: 'reload' } | { type: 'restart' };

export type WebviewMessage = (HostRequest & { requestId: number }) | HostNotification;

/** Sent by the extension after every apply or undo, including an undo run from the Command Palette. */
export interface UndoStateMessage {
  type: 'undo-state';
  canUndo: boolean;
}

export type HostResponse =
  | { type: 'response'; requestId: number; ok: true; result: unknown }
  | { type: 'response'; requestId: number; ok: false; error: string };
