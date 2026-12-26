import { homedir } from 'node:os';
import { basename } from 'node:path';
import * as vscode from 'vscode';
import type {
  HostMessage,
  HostRequest,
  HostResponse,
  LoadStateResult,
  SaveFileRequest,
  WebviewMessage,
} from '../../theme-studio/src/vscode/protocol';
import { currentMode } from './themeSelection';
import type { ThemeStore } from './themeStore';

const STATE_KEY = 'studioState';
const REOPEN_KEY = 'reopenStudio';

/** The studio itself: the website's app, built for a webview into media/. */
export class StudioPanel implements vscode.Disposable {
  private readonly context: vscode.ExtensionContext;
  private readonly themes: ThemeStore;
  private panel: vscode.WebviewPanel | undefined;

  constructor(context: vscode.ExtensionContext, themes: ThemeStore) {
    this.context = context;
    this.themes = themes;
  }

  dispose(): void {
    this.panel?.dispose();
  }

  async open(): Promise<void> {
    if (this.panel) {
      this.panel.reveal();
      return;
    }
    const media = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const panel = vscode.window.createWebviewPanel('tintcode.studio', 'TintCode Studio', vscode.ViewColumn.Active, {
      enableScripts: true,
      // Rebuilding Monaco and its grammars on every tab switch is slow, and
      // would lose the selected token and any open dialog.
      retainContextWhenHidden: true,
      localResourceRoots: [media],
    });
    this.panel = panel;
    panel.iconPath = vscode.Uri.joinPath(this.context.extensionUri, 'images', 'icon.png');
    const stateChanges = this.themes.onDidChangeState(() => {
      this.sendState(panel).catch((err) => console.error('TintCode could not update the studio:', err));
    });
    panel.onDidDispose(() => {
      stateChanges.dispose();
      this.panel = undefined;
    });
    panel.webview.onDidReceiveMessage((message: WebviewMessage) => this.receive(panel.webview, message));
    panel.webview.html = await this.html(panel.webview, media);
  }

  /** Applies what's in the studio, as its own Apply button does. */
  applyFromStudio(): void {
    void this.panel?.webview.postMessage({ type: 'run-apply' } satisfies HostMessage);
  }

  private async sendState(panel: vscode.WebviewPanel): Promise<void> {
    const host = await this.themes.state();
    if (this.panel !== panel) return; // Closed in the meantime.
    await panel.webview.postMessage({ type: 'host-state', host } satisfies HostMessage);
  }

  /** VS Code only swaps in a newly installed version when the window reloads. */
  async restart(): Promise<void> {
    await this.context.workspaceState.update(REOPEN_KEY, this.panel !== undefined);
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
  }

  /** Brings the studio back if it was open when `restart` was called. */
  async reopenAfterRestart(): Promise<void> {
    if (!this.context.workspaceState.get(REOPEN_KEY)) return;
    await this.context.workspaceState.update(REOPEN_KEY, undefined);
    await this.open();
  }

  private async html(webview: vscode.Webview, media: vscode.Uri): Promise<string> {
    const page = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(media, 'vscode.html')));
    const source = webview.cspSource;
    // Same reasoning as the policy in the website's index.html, with the
    // webview's own resource origin standing in for 'self'.
    const policy = [
      "default-src 'none'",
      `script-src ${source} 'wasm-unsafe-eval'`,
      `style-src ${source} 'unsafe-inline'`,
      `img-src ${source} data: blob: https://*.gallerycdn.vsassets.io`,
      `font-src ${source} data:`,
      `connect-src ${source} https://marketplace.visualstudio.com https://*.gallerycdn.vsassets.io`,
      `base-uri ${source}`,
    ].join('; ');
    // Relative URLs in the build, including the ones fetched at runtime,
    // resolve against <base>, so it has to come before anything that uses one.
    return page.replace(
      '<!--tintcode-head-->',
      `<meta http-equiv="Content-Security-Policy" content="${policy}" />\n<base href="${webview.asWebviewUri(media)}/" />`,
    );
  }

  private async receive(webview: vscode.Webview, message: WebviewMessage): Promise<void> {
    if (message.type === 'save-state') {
      await this.context.globalState.update(STATE_KEY, message.state);
      return;
    }
    if (message.type === 'reload') {
      this.panel?.dispose();
      await this.open();
      return;
    }
    if (message.type === 'restart') {
      await this.restart();
      return;
    }
    const { requestId } = message;
    let response: HostResponse;
    try {
      response = { type: 'response', requestId, ok: true, result: await this.handle(message) };
    } catch (err) {
      console.error(`TintCode ${message.type} failed:`, err);
      response = { type: 'response', requestId, ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    await webview.postMessage(response);
  }

  private async loadState(): Promise<LoadStateResult> {
    return { state: this.context.globalState.get(STATE_KEY) ?? null, mode: currentMode(), host: await this.themes.state() };
  }

  private handle(request: HostRequest): Promise<unknown> {
    switch (request.type) {
      case 'load-state':
        return this.loadState();
      case 'apply-theme':
        return this.themes.apply(request);
      case 'undo-apply':
        return this.themes.undo();
      case 'install-theme':
        return this.themes.install(request);
      case 'save-file':
        return saveFile(request);
    }
  }
}

/** Resolves to false when the user closes the save dialog without choosing a file. */
async function saveFile({ filename, content }: SaveFileRequest): Promise<boolean> {
  const target = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.joinPath(vscode.Uri.file(homedir()), basename(filename)),
  });
  if (!target) return false;
  await vscode.workspace.fs.writeFile(target, new TextEncoder().encode(content));
  return true;
}
