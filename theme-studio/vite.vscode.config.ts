import { defineConfig, mergeConfig } from 'vite'
import viteConfig from './vite.config.ts'

// Builds the studio for the VS Code extension's webview (../vscode-extension).
// Asset URLs have to be relative: a webview's resource origin is only known
// once VS Code opens it, and the extension supplies it through <base>.
export default mergeConfig(
  viteConfig,
  defineConfig({
    base: './',
    build: {
      outDir: '../vscode-extension/media',
      emptyOutDir: true,
      rolldownOptions: { input: 'vscode.html' },
    },
  }),
)
