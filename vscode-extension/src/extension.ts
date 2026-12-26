import * as vscode from 'vscode';
import { StudioPanel } from './studioPanel';
import { ThemeStore } from './themeStore';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const themes = new ThemeStore(context);
  const studio = new StudioPanel(context, themes);
  const button = vscode.window.createStatusBarItem('tintcode.openStudio', vscode.StatusBarAlignment.Right);
  button.name = 'TintCode';
  button.text = '$(symbol-color) TintCode';
  button.tooltip = 'Open TintCode Studio';
  button.command = 'tintcode.openStudio';
  const updateButton = () => {
    if (vscode.workspace.getConfiguration('tintcode').get('showStatusBarButton', true)) button.show();
    else button.hide();
  };
  updateButton();
  context.subscriptions.push(
    themes,
    studio,
    button,
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('tintcode.showStatusBarButton')) updateButton();
    }),
    vscode.commands.registerCommand('tintcode.openStudio', () => studio.open()),
    vscode.commands.registerCommand('tintcode.applyTheme', () => studio.applyFromStudio()),
    vscode.commands.registerCommand('tintcode.restart', () => studio.restart()),
    vscode.commands.registerCommand('tintcode.undoApply', async () => {
      try {
        void vscode.window.showInformationMessage(await themes.undo());
      } catch (err) {
        void vscode.window.showErrorMessage(`Couldn't undo: ${err instanceof Error ? err.message : String(err)}`);
      }
    }),
  );
  try {
    await themes.restoreApplied();
  } catch (err) {
    console.error('TintCode could not restore the applied theme:', err);
  }
  try {
    await themes.watchHistory();
  } catch (err) {
    console.error('TintCode could not watch its undo history:', err);
  }
  await studio.reopenAfterRestart();
}
