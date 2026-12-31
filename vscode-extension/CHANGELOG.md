# Changelog

## 0.10.0

- New **Background contrast** slider: make the background softer or sharper, keeping its color.
- New **Code contrast** slider: make the code colors softer or sharper without changing the background.
- New **Letter thickness** slider: make code thinner or bolder. Applying sets VS Code's `editor.fontWeight`, and **Undo apply** puts yours back. Many fonts only have regular and bold.
- Each slider has its own reset, which brings back the original.
- The studio shows how readable your text and weakest color are, and warns when a color is hard to read.

## 0.9.0

- **Apply to VS Code** and **Undo apply** are always at the top of the studio, and `Cmd+S` / `Ctrl+S` applies too.
- The Apply button shows whether VS Code is using the colors in the studio.
- Switching between presets only asks first if you've changed colors.
- The studio opens in the dark or light mode VS Code is using.
- Suggested theme names are easier to read, like "Tokyo Night" instead of "vsts-tokyo-night-dark".
- A short walkthrough on the Welcome page.
- Fixed: after a restart, VS Code could go back to an older saved dark and light pair.
- Fixed: after an extension update, the window could show the default colors instead of the ones you applied.
- Fixed: saving a dark and light pair could say it was showing the dark theme when the light one was on screen.
- Fixed: with two windows open, the undo button could stay visible after everything was undone in the other window.
- Fixed: a damaged entry in the undo history no longer blocks undo.

## 0.8.4

- New logo.

## 0.8.3

- Fixed the screenshots on the extension page.

## 0.8.2

- Changed where the extension page loads its screenshots from.

## 0.8.1

- Fixed: permanent themes with names like "日本語" or "🎨" could replace each other.

## 0.8.0

- Keyboard shortcuts for opening the studio and undoing an apply.
- Settings to hide the status bar button and to choose how many applies you can undo.
- Screenshots on the extension page.

## 0.7.0

- Full details, commands and privacy information on the extension page.

## 0.6.0

- **Restart extension** button and command, to load a new version without losing your place.

## 0.5.0

- Line numbers, the cursor, indent guides and whitespace marks follow the theme's colors.

## 0.4.0

- The current-line highlight and text selection follow the theme's colors, in the studio preview too.

## 0.3.0

- Themes color the whole window: sidebar, activity bar, tabs, title bar, panel, status bar, menus and pop-ups.

## 0.2.0

- **Undo** button and command that go back one apply at a time.
- **TintCode** button in the status bar.

## 0.1.0

- First version: the studio in an editor tab, **Apply to VS Code**, and **Save as permanent theme**.
