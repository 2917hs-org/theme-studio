import * as vscode from 'vscode';
import type { ApplyThemeRequest, HostState, HostThemeMode, InstallThemeRequest } from '../../theme-studio/src/vscode/protocol';
import {
  affectsSelection,
  currentMode,
  currentThemeId,
  describeSelection,
  followsSystem,
  fontWeightInUse,
  MODE_LABEL,
  restoreSelection,
  selectedThemeIds,
  type SelectionSnapshot,
  selectThemes,
  setFontWeight,
  snapshotSelection,
  type AppliedFontWeight,
} from './themeSelection';

const MODES: HostThemeMode[] = ['dark', 'light'];
const THEME_IDS: Record<HostThemeMode, string> = { dark: 'tintcode-dark', light: 'tintcode-light' };
// How long VS Code gets to start watching a theme file after switching to it.
const WATCH_SETTLE_MS = 500;
const INSTALL_TIMEOUT_MS = 10_000;
// When to rewrite a theme file again after restoring it on startup.
const RESTORE_RETRY_MS = [1000, 2000, 4000, 8000, 16_000];

/** What one apply replaced. */
interface HistoryEntry {
  /** The theme files' previous contents, for the modes that were applied. */
  files: Partial<Record<HostThemeMode, string>>;
  before: SelectionSnapshot;
  after: SelectionSnapshot;
  /** The letter thickness an even earlier apply had set. */
  fontWeight?: AppliedFontWeight;
}

const { fs } = vscode.workspace;

/**
 * Owns the "TintCode Dark" and "TintCode Light" theme files.
 *
 * Their package.json entries set `_watch`, which makes VS Code reload the
 * theme on screen whenever its file changes. Extension updates replace the
 * extension's folder, so every applied theme is also kept in global storage
 * and copied back on startup.
 */
export class ThemeStore implements vscode.Disposable {
  private readonly context: vscode.ExtensionContext;
  private readonly subscriptions: vscode.Disposable[];
  /** Modification time of the applied theme this window last made VS Code load, per mode. */
  private readonly loaded: Partial<Record<HostThemeMode, number>> = {};
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private restoreTimers: Array<ReturnType<typeof setTimeout>> = [];
  private historyWatcher: vscode.Disposable | undefined;
  /** The history file as this window last wrote or read it. */
  private knownHistory: string | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly stateChanged = new vscode.EventEmitter<void>();
  /** Fires when anything in `state()` may have changed. */
  readonly onDidChangeState = this.stateChanged.event;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
    this.subscriptions = [
      vscode.window.onDidChangeActiveColorTheme(() => this.scheduleRefresh()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (affectsSelection(e)) this.stateChanged.fire();
      }),
    ];
  }

  dispose(): void {
    this.subscriptions.forEach((s) => s.dispose());
    this.stateChanged.dispose();
    this.historyWatcher?.dispose();
    clearTimeout(this.refreshTimer);
    this.restoreTimers.forEach(clearTimeout);
  }

  /** Every window shares one history, so an apply or undo in another window changes what can be undone here. */
  async watchHistory(): Promise<void> {
    await fs.createDirectory(this.context.globalStorageUri);
    // As in `install`, a plain file path: VS Code can't watch a `vscode-userdata:` address.
    const folder = vscode.Uri.file(this.context.globalStorageUri.fsPath);
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, 'history.json'));
    const update = () => {
      this.reportOutsideChange().catch((err) => console.error('TintCode could not read its undo history:', err));
    };
    watcher.onDidCreate(update);
    watcher.onDidChange(update);
    watcher.onDidDelete(update);
    this.historyWatcher = watcher;
  }

  private async reportOutsideChange(): Promise<void> {
    const before = this.knownHistory;
    await this.readHistory();
    // This window's own writes were already reported.
    if (this.knownHistory !== before) this.stateChanged.fire();
  }

  apply(request: ApplyThemeRequest): Promise<string> {
    return this.enqueue(() => this.applyNow(request));
  }

  undo(): Promise<string> {
    return this.enqueue(() => this.undoNow());
  }

  /** Waits for an apply or undo in progress, so it never describes a half-written one. */
  state(): Promise<HostState> {
    return this.enqueue(async () => {
      const themeFiles: HostState['themeFiles'] = {};
      for (const mode of MODES) {
        const content = await readIfExists(this.themeUri(mode));
        if (content) themeFiles[mode] = new TextDecoder().decode(content);
      }
      const ids = selectedThemeIds();
      const font = await this.readFontWeight();
      return {
        canUndo: (await this.readHistory()).length > 0,
        themeFiles,
        selected: MODES.filter((mode) => ids[mode] === THEME_IDS[mode]),
        followsSystem: followsSystem(),
        fontWeight: fontWeightInUse(font) ? Number(font.value) : null,
      };
    });
  }

  /** Applying and undoing both rewrite the same files, so they never overlap. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async applyNow({ activeMode, themes, fontWeight }: ApplyThemeRequest): Promise<string> {
    const modes = MODES.filter((mode) => themes.some((t) => t.mode === mode));
    if (modes.length === 0) throw new Error('There are no colors to apply yet.');

    await fs.createDirectory(this.context.globalStorageUri);
    const before = snapshotSelection();
    const fontBefore = await this.readFontWeight();
    const files: HistoryEntry['files'] = {};
    let colorsChanged = false;
    let shown: HostThemeMode;
    try {
      for (const { mode, theme } of themes) {
        const next = JSON.stringify({ ...theme, name: `TintCode ${MODE_LABEL[mode]}` }, null, 2);
        const previous = await readIfExists(this.themeUri(mode));
        if (previous) files[mode] = new TextDecoder().decode(previous);
        if (files[mode] !== next) colorsChanged = true;
        await this.writeTheme(mode, next);
      }
      shown = await selectThemes(Object.fromEntries(modes.map((mode) => [mode, THEME_IDS[mode]])), activeMode);
      await this.writeFontWeight(await setFontWeight(fontWeight, fontBefore));
    } finally {
      // Also after a failure partway through, so what did change can be undone.
      // Applying the same thing twice leaves nothing to go back to.
      const after = snapshotSelection();
      if (colorsChanged || JSON.stringify(before) !== JSON.stringify(after)) {
        await this.writeHistory([...(await this.readHistory()), { files, before, after, fontWeight: fontBefore }]);
      } else {
        this.stateChanged.fire();
      }
    }
    const what = modes.map((mode) => `TintCode ${MODE_LABEL[mode]}`).join(' and ');
    return `Applied ${what}. ${describeSelection(modes, shown)}`.trim();
  }

  private async undoNow(): Promise<string> {
    const history = await this.readHistory();
    const last = history.pop();
    if (!last) {
      this.stateChanged.fire();
      return 'There is nothing to undo.';
    }

    const wasShowing = this.isShowing();
    for (const mode of MODES) {
      const previous = last.files[mode];
      if (previous !== undefined) await this.writeTheme(mode, previous);
    }
    await restoreSelection(last.before, last.after);
    await this.writeFontWeight(last.fontWeight);
    await this.writeHistory(history);

    if (!wasShowing) return "Undid the last apply. You're using a different theme right now, so that one stays.";
    return this.isShowing() ? 'Went back to your previous TintCode colors.' : 'Went back to the theme you had before TintCode.';
  }

  async install({ activeMode, extensionId, vsix, themes }: InstallThemeRequest): Promise<string> {
    if (!/^[a-z0-9-]+\.[a-z0-9-]+$/i.test(extensionId)) throw new Error(`Unexpected extension id: ${extensionId}`);
    const modeBefore = currentMode();
    const followedBefore = followsSystem();
    await fs.createDirectory(this.context.globalStorageUri);
    // Global storage has a `vscode-userdata:` address, which VS Code refuses to
    // install from, so hand it the plain file path instead.
    const file = vscode.Uri.file(vscode.Uri.joinPath(this.context.globalStorageUri, `${extensionId}.vsix`).fsPath);
    await fs.writeFile(file, vsix);
    try {
      await vscode.commands.executeCommand('workbench.extensions.installExtension', file);
    } finally {
      await fs.delete(file);
    }
    await waitForExtension(extensionId);

    const modes = themes.map((t) => t.mode);
    const shown = await selectThemes(Object.fromEntries(themes.map((t) => [t.mode, t.id])), activeMode, {
      // A dark + light pair turns on following the system by default. That
      // default may not have reached the settings yet at this point.
      ...(themes.length > 1
        ? { followsSystemByDefault: true, ...(followedBefore ? {} : { modeBeforeFollowing: modeBefore }) }
        : {}),
    });
    return `Installed as a permanent theme. ${describeSelection(modes, shown)}`.trim();
  }

  async restoreApplied(): Promise<void> {
    let restored = false;
    for (const mode of MODES) {
      const applied = await readIfExists(this.appliedUri(mode));
      if (!applied) continue;
      const current = await readIfExists(this.themeUri(mode));
      if (current && Buffer.from(applied).equals(Buffer.from(current))) continue;
      await fs.writeFile(this.themeUri(mode), applied);
      restored = true;
    }
    if (!restored) return;
    this.stateChanged.fire();
    // VS Code may have loaded the replaced file already without watching it
    // yet, and there's no way to ask. A write it does see brings the applied
    // colors back, so keep trying for a while.
    this.restoreTimers = RESTORE_RETRY_MS.map((delay) =>
      setTimeout(() => {
        this.enqueue(() => this.rewriteShownTheme()).catch((err) => console.error('TintCode could not refresh its theme:', err));
      }, delay),
    );
  }

  private async rewriteShownTheme(): Promise<void> {
    const mode = MODES.find((m) => THEME_IDS[m] === currentThemeId());
    const applied = mode && (await readIfExists(this.appliedUri(mode)));
    if (applied) await fs.writeFile(this.themeUri(mode), applied);
  }

  private isShowing(): boolean {
    return Object.values(THEME_IDS).includes(currentThemeId() ?? '');
  }

  private async writeTheme(mode: HostThemeMode, content: string): Promise<void> {
    const bytes = new TextEncoder().encode(content);
    await fs.writeFile(this.appliedUri(mode), bytes);
    await fs.writeFile(this.themeUri(mode), bytes);
  }

  // Read from disk every time, because other VS Code windows share it.
  private async readHistory(): Promise<HistoryEntry[]> {
    const bytes = await readIfExists(this.historyUri());
    this.knownHistory = bytes && new TextDecoder().decode(bytes);
    if (!this.knownHistory) return [];
    try {
      const history: unknown = JSON.parse(this.knownHistory);
      // One damaged entry would otherwise make every undo fail.
      return Array.isArray(history) ? history.filter(isHistoryEntry) : [];
    } catch {
      return [];
    }
  }

  private async writeHistory(history: HistoryEntry[]): Promise<void> {
    const steps = Math.max(1, vscode.workspace.getConfiguration('tintcode').get('undoSteps', 20));
    this.knownHistory = JSON.stringify(history.slice(-steps));
    await fs.writeFile(this.historyUri(), new TextEncoder().encode(this.knownHistory));
    // The walkthrough's "Apply" step completes on this.
    void vscode.commands.executeCommand('setContext', 'tintcode.canUndo', history.length > 0);
    this.stateChanged.fire();
  }

  // On disk for the same reason as the history: every window shares it.
  private async readFontWeight(): Promise<AppliedFontWeight | undefined> {
    const bytes = await readIfExists(this.fontWeightUri());
    if (!bytes) return undefined;
    try {
      const applied = JSON.parse(new TextDecoder().decode(bytes)) as AppliedFontWeight | null;
      return typeof applied?.value === 'string' ? applied : undefined;
    } catch {
      return undefined;
    }
  }

  private async writeFontWeight(applied: AppliedFontWeight | undefined): Promise<void> {
    await fs.writeFile(this.fontWeightUri(), new TextEncoder().encode(JSON.stringify(applied ?? null)));
  }

  private fontWeightUri(): vscode.Uri {
    return vscode.Uri.joinPath(this.context.globalStorageUri, 'font-weight.json');
  }

  private historyUri(): vscode.Uri {
    return vscode.Uri.joinPath(this.context.globalStorageUri, 'history.json');
  }

  private appliedUri(mode: HostThemeMode): vscode.Uri {
    return vscode.Uri.joinPath(this.context.globalStorageUri, `${mode}.json`);
  }

  private themeUri(mode: HostThemeMode): vscode.Uri {
    return vscode.Uri.joinPath(this.context.extensionUri, 'themes', `${mode}.json`);
  }

  private scheduleRefresh(): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      this.refreshIfStale().catch((err) => console.error('TintCode could not refresh its theme:', err));
    }, WATCH_SETTLE_MS);
  }

  /**
   * VS Code only watches the theme on screen, and keeps every theme it has
   * loaded in memory. Switching back to a TintCode theme that changed in the
   * meantime (applied from another window, or while the other mode was
   * showing) would bring back its old colors, so rewrite the file once now
   * that it's being watched.
   */
  private async refreshIfStale(): Promise<void> {
    const mode = currentMode();
    if (currentThemeId() !== THEME_IDS[mode]) return;
    const applied = this.appliedUri(mode);
    const modified = await fs.stat(applied).then((s) => s.mtime, () => undefined);
    if (modified === undefined || this.loaded[mode] === modified) return;
    this.loaded[mode] = modified;
    await fs.writeFile(this.themeUri(mode), await fs.readFile(applied));
  }
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
  const isObject = (v: unknown) => typeof v === 'object' && v !== null;
  if (!isObject(value)) return false;
  const { files, before, after } = value as Record<string, unknown>;
  return isObject(files) && isObject(before) && isObject(after);
}

async function readIfExists(uri: vscode.Uri): Promise<Uint8Array | undefined> {
  try {
    return await fs.readFile(uri);
  } catch {
    return undefined;
  }
}

/** Installing resolves slightly before the new extension's themes can be selected. */
function waitForExtension(id: string): Promise<void> {
  if (vscode.extensions.getExtension(id)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      listener.dispose();
      reject(new Error('The theme was installed, but VS Code needs a window reload before it can be selected.'));
    }, INSTALL_TIMEOUT_MS);
    const listener = vscode.extensions.onDidChange(() => {
      if (!vscode.extensions.getExtension(id)) return;
      clearTimeout(timer);
      listener.dispose();
      resolve();
    });
  });
}
