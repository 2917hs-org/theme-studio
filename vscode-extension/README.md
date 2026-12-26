# TintCode Theme Studio

Design a color theme inside VS Code and apply it with one click. No JSON editing, no files to download or install by hand.

This is the same studio as [tintcode.com](https://www.tintcode.com/), running in an editor tab.

![The TintCode studio open in a VS Code tab, with the Tokyo Night preset applied to the whole window](images/studio.png)

## Features

### Color real code

Click any token in the sample code, see exactly what VS Code calls it, and pick a color.

![A function name selected in the sample code, with its color picker open](images/token.png)

### Apply it to the whole window

Your theme shows up right away, without a reload. The sidebar, tabs, status bar, menus, line numbers, cursor and selection are derived from your theme's colors, and text is adjusted to stay readable.

![A project in VS Code with a dark TintCode theme](images/dark.png)

![The same project with a light TintCode theme](images/light.png)

### And more

- **Undo.** Step back through your last applies, all the way to the theme you had before.
- **Dark and light together.** Design one of each, and VS Code can switch between them with your system.
- **Start from something.** Use a built-in preset, a theme from the Marketplace, your own `.json` or `.vsix` file, or a short description of what you want.
- **Preview in 17 languages.** TypeScript, JavaScript, Python, Java, C#, C++, C, Go, Rust, PHP, PowerShell, Kotlin, Dart, HTML, CSS, JSON and SQL.
- **Keep it or take it elsewhere.** Save a theme as its own extension, share it with a link, or export it for Windows Terminal, iTerm2 or Zed.

## Getting started

1. Click **TintCode** in the status bar, or run **TintCode: Open Studio** from the Command Palette.
2. Pick a preset, import a theme, or click a token in the sample code and color it.
3. Click **Apply to VS Code** at the top, or press `Cmd+S` (`Ctrl+S` on Windows and Linux).

The button says **Applied** while VS Code is using the colors in the studio. Changed your mind? Click **Undo apply** next to it. Your colors in the studio stay as they are.

To keep a theme for good, or use it in another app, open **Save or export**.

## Apply or save?

| | Apply to VS Code | Save as permanent theme |
|---|---|---|
| **What it does** | Updates the "TintCode Dark" and "TintCode Light" themes and switches to them | Installs your theme as a separate extension, under the name you typed, and switches to it |
| **When you change colors later** | Apply again to update it | It stays as it was, unless you save again under the same name |
| **How to go back** | **Undo apply**, or pick another theme | Pick another theme, then uninstall it from the Extensions view |
| **Best for** | Trying things out | A theme you want to keep |

If you paired an icon theme, saving also installs that icon theme from the Marketplace. Turn it on with **Preferences: File Icon Theme**.

## Commands

| Command | Shortcut | What it does |
|---|---|---|
| **TintCode: Open Studio** | `Cmd+K Cmd+Shift+T` | Opens the studio in an editor tab |
| **TintCode: Apply Theme from Studio** | `Cmd+S` in the studio | Applies the colors in the studio |
| **TintCode: Undo Last Apply** | `Cmd+K Cmd+Shift+Z` | Goes back one apply, even with the studio closed |
| **TintCode: Restart Extension** | | Reloads the VS Code window to load a new version, then reopens the studio if it was open |

On Windows and Linux, use `Ctrl` instead of `Cmd`. You can change the shortcuts under **Preferences: Open Keyboard Shortcuts**.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `tintcode.showStatusBarButton` | `true` | Shows the TintCode button in the status bar |
| `tintcode.undoSteps` | `20` | How many applies you can undo, from 1 to 100 |

## What it changes in VS Code

Applying or saving a theme only changes which theme is selected:

- `workbench.colorTheme`, or
- `workbench.preferredDarkColorTheme` and `workbench.preferredLightColorTheme`, if VS Code follows your system's dark/light mode (`window.autoDetectColorScheme`).

A saved dark and light pair also makes VS Code follow your system by default, unless you've set `window.autoDetectColorScheme` yourself. Uninstalling the pair removes that default.

## Privacy

- No account, no analytics, no tracking.
- Your theme and undo history stay on your computer.
- TintCode goes online only when you use Marketplace themes or icon themes, which come directly from the VS Code Marketplace.
- A share link contains the theme itself. It goes only to the people or sites you send it to.

## Good to know

- If VS Code follows your system, a dark theme only shows while your system is in dark mode, and a light one in light mode. TintCode tells you when that's the case.
- Imported themes keep their syntax, background and text colors. The rest of the window is derived from those, so it can differ from the original.
- Your own `workbench.colorCustomizations` and `editor.tokenColorCustomizations` settings still win over any theme.

## Requirements

VS Code 1.90 or newer on the desktop. It doesn't run in VS Code for the Web.

## Uninstalling

Pick another theme under **Preferences: Color Theme**, then uninstall TintCode from the Extensions view. Themes you saved permanently are separate extensions and keep working until you uninstall them too.

## Help and feedback

Found a bug or missing something? [Open an issue on GitHub](https://github.com/2917hs-org/theme-studio/issues).

Released under the [MIT license](https://github.com/2917hs-org/theme-studio/blob/main/LICENSE).
