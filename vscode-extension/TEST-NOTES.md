# TintCode extension: test notes

- **Date:** 26 December 2026
- **Tested:** version 0.8.4, branch `release-vscode-extension` (commit a38e061)
- **Environment:** VS Code 1.151.1, macOS (Apple silicon), system in light mode
- **Method:** built the VSIX from a copy of the branch, installed it in a separate VS Code profile, and drove the real window with a script.

**Update, same day:** all five bugs below are fixed on the `bug-fixing` branch. The descriptions are of 0.8.4 before the fixes; the table shows the retest.

| Bug | Retest of the fixed build |
|---|---|
| 1. Older saved pair after a restart | The last pair saved stays |
| 2. Default colors after an update | Applied colors shown 5 out of 5 times; the old build still failed in the same setup |
| 3. Wrong "Showing the…" message | Correct from a light and a dark start, with the system in dark mode; the old build was wrong from a light start |
| 4. Stale Undo button | Disappears in the other window, 2 out of 2 times |
| 5. Damaged history entry | Skipped; undo carries on with the entry before it |

Two things to know:

- After an update, the default colors may still flash for a second or more before the applied ones return.
- The first time a pair is saved, the confirmation can take about 1.5 seconds longer when the system's mode matches the one already showing.

## Bugs

### 1. After a restart, VS Code can go back to an older saved theme pair (high)

**Steps:** on a profile with no preferred dark/light themes set, save three dark + light pairs as permanent themes: "Zeta", "Alpha", then "Mid". Restart VS Code.

**Expected:** Mid. **Actual:** Zeta, the first one saved. Happened 2 out of 2 times.

**Cause:** `updateSetting` in `src/themeSelection.ts` skips writing when `config.get(key) === value`. A newly installed pair sets itself as the *default*, so the value already matches and nothing is saved in the user's settings. With several pairs installed, each sets the same defaults, and a different one wins after a restart.

**Fix:** compare with the user's or workspace's own value instead of the effective one.

### 2. After an extension update, the window can show the default colors (high)

**Steps:** apply Night Owl, open a chat in its own window ("Chat: New Window"), quit, update the extension, start VS Code.

**Expected:** Night Owl. **Actual:** the default Tokyo Night colors, until the next restart. Happened every time with the extra Chat window open (3 out of 3 in the final 0.8.4 to 0.8.5 test), and never without it.

**Cause:** the update replaces the theme file. `restoreApplied` puts the right colors back in the file, but VS Code doesn't pick up the change. Rewriting the file later does work, so the likely reason is that VS Code isn't watching the file yet. That part is inferred, not confirmed in VS Code's code.

**Fix:** after restoring a file, rewrite it again 1, 2, 4, 8 and 16 seconds later. A single rewrite after 500 ms was too early.

### 3. "Showing the dark one" while the window is light (low)

**Steps:** with a dark theme active and the system in light mode, save a dark + light pair.

**Actual:** VS Code switches to the light theme, but the message says "Installed as a permanent theme. Showing the dark one." Happened on every first pair saved.

**Cause:** `selectThemes` reads the current mode before VS Code has finished switching to follow the system.

**Fix:** wait for the mode to change, up to 1.5 seconds, before writing the message.

### 4. Undo button can go out of date with two windows (low)

Open the studio in two windows and undo everything in one. The other still shows **Undo**. History is shared, but the "can undo" update only reaches the window that did the undo.

**Fix:** every window watches the shared history file.

### 5. A damaged history entry blocks Undo (low, unlikely)

If `history.json` has an entry without its `before`/`after` data, every undo fails with "Cannot read properties of undefined" and the entry is never removed. A completely unreadable file is handled fine. I had to damage the file by hand to see this.

**Fix:** ignore damaged entries.

## Usability

**Update, same day:** on the `dev-ux` branch, the white first screen, the confirmation on every preset, the technical names, the empty Gallery (now hidden) and the "Downloads as…" wording are fixed. Saving a pair now mentions the system's dark/light mode. Undo still leaves the studio's colors alone, so work in progress isn't lost, but the Apply button now shows when they differ from VS Code's.

- **The first screen is white** in a dark VS Code window, because the studio always starts in light mode. It could start in VS Code's current mode.
- **Undo doesn't cover "Save as permanent theme."** Saving a pair also makes VS Code follow the system's dark/light mode. The README explains this, but the studio doesn't mention it.
- **Undo changes VS Code but not the studio.** The studio keeps the newer colors, so applying again brings them back.
- **Trying presets is slow.** Every switch within the same mode asks "Replace your dark theme?", even if nothing was edited.
- **Default names look technical**, and accents are dropped: "vsts-night-owl-ros-pine-dawn" (from Rosé).
- **The Gallery is empty** ("Nothing here yet").
- **Wording:** "Downloads as…" appears next to a "Save file…" button.

## Project health

- The extension's own code has no automated tests. The 507 passing tests cover the studio.
- CI runs only for `main` and `release`, so nothing checks `release-vscode-extension` automatically.
- `npm audit` reports high-severity issues in `dompurify`, which comes with the bundled Monaco editor, and in `parse5`. I didn't check whether the studio is actually exposed.
- Live apply depends on `_watch`, an undocumented VS Code flag (already noted in `DEVELOPMENT.md`). It works in 1.151.1.

## What worked in 0.8.4

| Area | Result |
|---|---|
| Type check, lint, 507 tests, packaging | Pass, with 1 lint warning; VSIX is 1.23 MB |
| Opening from the status bar and the keyboard shortcut | Pass; first open took about 0.7 s |
| Applying dark, light and pairs | Pass, instantly, without a reload |
| Undo, step by step back to the original theme | Pass, including with the studio closed |
| Applying the same theme twice | Pass, no extra undo step |
| Theme set in workspace settings | Pass; changed and restored in the right place |
| Switching theme by hand, then Undo | Pass; the user's choice is kept |
| Following the system's mode | Pass, with a clear message |
| `undoSteps` and `showStatusBarButton` settings | Pass |
| Work kept after closing the studio; Restart extension | Pass |
| Applying in one window with two open | Pass; both update live |
| Updating the extension with no extra window | Pass |
| Permanent themes: single, pair, same name again, "日本語 🎨" | Install correctly (see bugs 1 and 3) |
| Marketplace search and import (Dracula) | Pass |
| Importing JSON, including comments and invalid files | Pass, with clear errors |
| Describe a theme | Suggestions pass; "Use this theme" not tested |
| Export to Windows Terminal, iTerm2 and Zed | Files are valid; not opened in those apps |
| Copy share link | Shows "Copied!"; the link was not opened |

## Not tested

Windows and Linux, VS Code 1.90 (the oldest version claimed), icon theme pairing, `.vsix` file import, remote workspaces, high-contrast themes, screen readers, and the system switching between dark and light while running.
