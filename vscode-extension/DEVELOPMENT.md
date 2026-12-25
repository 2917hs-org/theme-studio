# Developing the extension

```bash
npm --prefix ../theme-studio install
npm install
npm run package
```

This produces `tintcode.vsix`, which you can install from the Extensions view: "…" menu → **Install from VSIX…**

The logo is `images/icon.svg`; VS Code needs a PNG, so export `images/icon.png` (256×256) again after changing it. The studio's header draws the same logo in `App.tsx`.

The README's screenshots live in `images/`. VS Code and the Marketplace only show images served over https, so the package links to them on GitHub's `release-vscode-extension` branch. They look broken until they're pushed there, and again if that branch is ever deleted or renamed; the branch name is in the `package` script.

- `src/` is the extension: it opens the studio, writes the theme files, and changes the theme setting.
- The studio itself lives in `../theme-studio`. `npm run build:studio` builds it into `media/` using `vite.vscode.config.ts`.
- `../theme-studio/src/vscode/` is the studio's side of the connection. Both sides share `protocol.ts`.
- `themes/`, `media/` and `out/` are generated; don't edit them.

Applying live relies on `_watch` in `package.json`, a theme flag VS Code supports but doesn't document. If a future version drops it, applied colors would only show after a window reload.
