# VS Code Theme Studio

Assign your own colors to real syntax categories across 13 languages and export a genuinely installable VS Code theme extension (`.vsix`) — no JSON editing, ever.

Click any token in the live Monaco editor to see its real TextMate scope (the same scopes VS Code itself uses for highlighting), assign it a color with the picker, and export a ready-to-install `.vsix` for both dark and light variants.

## Getting started

```bash
npm install
npm run dev
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check (`tsc -b`) and build for production |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Lint with [oxlint](https://oxc.rs) |
| `npm test` | Run the test suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with coverage |

## How it works

- **Tokenization**: real TextMate grammars (`public/grammars/*.tmLanguage.json`) are compiled with `vscode-textmate` + `vscode-oniguruma` (WASM) and wired into Monaco as a custom tokens provider (`src/textmate/`), so the editor highlights exactly the way VS Code does — not Monaco's built-in Monarch tokenizers.
- **Color assignment**: clicking a token resolves its full scope chain and hands the deepest scope to the inspector (`src/components/InspectorPanel.tsx`); colors are kept per scope, per theme mode (dark/light) in `src/store/AssignmentsContext.tsx`.
- **Presets**: `src/components/PresetPicker.tsx` applies one of several built-in color schemes (`src/theme/presets.ts`) in a click, as a starting point or a fast way to see the app in action.
- **Live preview**: the assigned colors are compiled into a Monaco theme on every change (`src/theme/themeBuilder.ts`) so the editor always reflects exactly what will be exported.
- **Contrast**: two sliders under the background color (`src/theme/contrast.ts`) make a mode's background, or its code colors, softer or sharper. The picked colors are kept and the adjusted ones worked out from them, so it never drifts; the store hands out only adjusted colors, which is how the preview, exports and share links all match.
- **Letter thickness**: a VS Code theme file can't set this, so the `.vsix` carries it as a default for the `editor.fontWeight` setting (`src/theme/fontWeight.ts`). It applies while the extension is enabled, whichever theme is selected. The single-file formats leave it out.
- **Export**: `src/vsix/buildVsix.ts` packages a real VS Code extension — `package.json`, `extension.vsixmanifest`, an icon, and one theme JSON file per mode you've actually colored — into a `.vsix` zip with [`fflate`](https://github.com/101arrowz/fflate), entirely client-side. The dark and light slots are filled independently, so any dark theme can be paired with any light one. When both are filled they ship in a single package (two `contributes.themes` entries) whose `configurationDefaults` make VS Code follow the OS's dark/light mode; a single theme ships without those defaults. Alongside the VSIX, `src/export/` (`exportFormats.ts`) compiles the same color assignments into single-file, single-mode formats for Windows Terminal, iTerm2, and Zed — these describe whatever the currently active mode has colored, unlike the VSIX's dark+light bundling.
- **Icon theme pairing**: `src/components/IconThemePanel.tsx` searches the Marketplace for icon themes (`src/marketplace/searchMarketplace.ts`) so you can pair one with your color theme. This app doesn't create or edit icon themes — a pairing is a reference to someone else's real, published extension, added to the export as an `extensionPack` entry (`src/vsix/buildVsix.ts`) rather than copied in, so it stays independently versioned and attributed.
- **Sharing**: `src/share/shareLink.ts` encodes an entire theme in progress — assignments, chrome, name, paired icon theme — into a compact, versioned `?t=` URL param. No backend: opening the link renders (and can remix) the exact theme it was copied from.
- **Community Gallery**: `src/data/gallery.ts` lists community-submitted themes, each stored as nothing but a shareable link plus attribution. Submission is a pull request adding an entry, not an upload — see the comment at the top of that file for the exact steps.
- **Analytics**: `src/analytics/track.ts` fires a small, fixed set of funnel events to Plausible — production builds only, and only once a domain is configured. Never logs color values or anything else a user typed.
- **Guided tour**: `src/components/SiteTour.tsx` walks first-time visitors through the core loop — pick a starting point, click a token, assign a color, export or share. Offered once via `TourInvite`; replayable anytime from the Tour button in the header.

Your work autosaves to this browser's `localStorage` as you go (`src/store/persistedTheme.ts`) and is restored on your next visit here, with a toast confirming it. That's a convenience, not a backup — a different browser, a different device, or clearing site data still loses it for good, which is why `App.tsx`'s `beforeunload` guard still warns before you navigate away with uncommitted colors.

## Expanding the Oxlint configuration

For type-aware lint rules, install `oxlint-tsgolint` and edit `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## License

[MIT](../LICENSE)
