import { accentColorsByField } from '../export/baseRoles';
import { defaultBackgroundFor, defaultForegroundFor } from './baseline';
import type { ChromeOverride } from './chrome';
import { contrastRatio, hexToRgb, relativeLuminance, rgbToHex } from './colorParse';
import type { ThemeMode } from './mode';

// WCAG AA for text, and for things that only need to be made out (borders, icons).
const TEXT_CONTRAST = 4.5;
const ACCENT_CONTRAST = 3;

const FALLBACK_ACCENT: Record<ThemeMode, string> = { dark: '#3794ff', light: '#005fb8' };

/** `amount` 0 is all `from`, 1 is all `to`. */
function mix(from: string, to: string, amount: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return rgbToHex(...(a.map((v, i) => v + (b[i] - v) * amount) as [number, number, number]));
}

function textOn(background: string): string {
  return contrastRatio('#ffffff', background) >= contrastRatio('#000000', background) ? '#ffffff' : '#000000';
}

/** Moves `color` toward black or white only as far as it takes to stand out on every one of `backgrounds`. */
function readable(color: string, backgrounds: string[], minimum: number): string {
  const passes = (c: string) => backgrounds.every((b) => contrastRatio(c, b) >= minimum);
  const target = textOn(backgrounds[0]);
  for (let amount = 0; amount < 1; amount += 0.1) {
    const candidate = mix(color, target, amount);
    if (passes(candidate)) return candidate;
  }
  return target;
}

/** The syntax color that best stands for the whole theme, before any contrast adjustment. */
function accentOf(mode: ThemeMode, assignments: Map<string, string>): string {
  const syntax = accentColorsByField(assignments);
  return syntax.functions ?? syntax.keywords ?? syntax.types ?? FALLBACK_ACCENT[mode];
}

/**
 * Everything in the editor besides the code itself: line numbers, cursor,
 * indent guides, the current-line band and the selection. The studio's preview
 * uses these too, so it shows exactly what gets applied.
 */
export function editorColorsFor(
  mode: ThemeMode,
  assignments: Map<string, string>,
  chrome?: ChromeOverride,
): Record<string, string> {
  const background = defaultBackgroundFor(mode, chrome);
  const foreground = defaultForegroundFor(mode, chrome);
  const accent = readable(accentOf(mode, assignments), [background], ACCENT_CONTRAST);

  // As strong as it can be while selected code stays legible. Colors that
  // are faint to begin with, like many comments, only have to stay close to
  // how they already looked.
  const codeColors = new Set([foreground, ...assignments.values()]);
  const keepsCodeLegible = (selection: string) =>
    [...codeColors].every(
      (c) => contrastRatio(c, selection) >= Math.min(ACCENT_CONTRAST, contrastRatio(c, background) * 0.75),
    );
  const strengths = [0.35, 0.3, 0.25, 0.2];
  const strength = strengths.find((s) => keepsCodeLegible(mix(background, accent, s))) ?? 0.2;

  const currentLine = mix(background, foreground, 0.06);

  return {
    'editorLineNumber.foreground': readable(mix(background, foreground, 0.45), [background], ACCENT_CONTRAST),
    'editorLineNumber.activeForeground': readable(foreground, [background, currentLine], TEXT_CONTRAST),
    'editorCursor.foreground': accent,
    'editorWhitespace.foreground': mix(background, foreground, 0.2),
    'editorIndentGuide.background1': mix(background, foreground, 0.15),
    'editorIndentGuide.activeBackground1': mix(background, foreground, 0.35),
    'editor.lineHighlightBackground': currentLine,
    'editor.selectionBackground': mix(background, accent, strength),
  };
}

/**
 * Colors for everything around the code — sidebar, tabs, status bar, menus —
 * derived from the few colors a theme here actually has: its background, its
 * text color, and an accent taken from its syntax colors. Without these, VS
 * Code fills in its own stock dark or light colors, which clash with most
 * backgrounds.
 */
export function workbenchColorsFor(
  mode: ThemeMode,
  assignments: Map<string, string>,
  chrome?: ChromeOverride,
): Record<string, string> {
  const background = defaultBackgroundFor(mode, chrome);
  const foreground = defaultForegroundFor(mode, chrome);
  // Goes by the real background, since nothing stops a dark theme from being given a pale one.
  const isDark = relativeLuminance(background) < 0.18;

  const surface = mix(background, '#000000', isDark ? 0.2 : 0.04);
  const raised = mix(background, foreground, 0.05);
  const hover = mix(surface, foreground, 0.07);
  const selected = mix(surface, foreground, 0.14);
  const border = mix(background, foreground, 0.15);

  const everywhere = [surface, background, raised, hover, selected];
  const text = readable(foreground, everywhere, TEXT_CONTRAST);
  const mutedText = readable(mix(surface, foreground, 0.65), [surface, background, raised], TEXT_CONTRAST);

  const accent = readable(accentOf(mode, assignments), [surface, background], ACCENT_CONTRAST);
  const onAccent = textOn(accent);
  const link = readable(accent, [surface, background, raised], TEXT_CONTRAST);

  return {
    foreground: text,
    descriptionForeground: mutedText,
    'icon.foreground': text,
    focusBorder: accent,
    'widget.border': border,
    'textLink.foreground': link,
    'textLink.activeForeground': link,
    'progressBar.background': accent,

    'titleBar.activeBackground': surface,
    'titleBar.activeForeground': text,
    'titleBar.inactiveBackground': surface,
    'titleBar.inactiveForeground': mutedText,
    'titleBar.border': border,
    'commandCenter.background': raised,
    'commandCenter.foreground': mutedText,
    'commandCenter.border': border,

    'activityBar.background': surface,
    'activityBar.foreground': text,
    'activityBar.inactiveForeground': mutedText,
    'activityBar.border': border,
    'activityBar.activeBorder': accent,
    'activityBarTop.foreground': text,
    'activityBarTop.inactiveForeground': mutedText,
    'activityBarTop.activeBorder': accent,
    'activityBarBadge.background': accent,
    'activityBarBadge.foreground': onAccent,

    'sideBar.background': surface,
    'sideBar.foreground': text,
    'sideBar.border': border,
    'sideBarTitle.foreground': text,
    'sideBarSectionHeader.background': surface,
    'sideBarSectionHeader.foreground': text,
    'sideBarSectionHeader.border': border,

    'list.hoverBackground': hover,
    'list.hoverForeground': text,
    'list.activeSelectionBackground': selected,
    'list.activeSelectionForeground': text,
    'list.activeSelectionIconForeground': text,
    'list.inactiveSelectionBackground': selected,
    'list.inactiveSelectionForeground': text,
    'list.focusBackground': selected,
    'list.focusForeground': text,
    'list.highlightForeground': readable(link, everywhere, TEXT_CONTRAST),

    'editorGroup.border': border,
    'editorGroupHeader.tabsBackground': surface,
    'editorGroupHeader.tabsBorder': border,
    'tab.activeBackground': background,
    'tab.activeForeground': text,
    'tab.activeBorderTop': accent,
    'tab.inactiveBackground': surface,
    'tab.inactiveForeground': mutedText,
    'tab.hoverBackground': background,
    'tab.border': border,
    'breadcrumb.background': background,
    'breadcrumb.foreground': mutedText,
    'breadcrumb.focusForeground': text,

    'panel.background': surface,
    'panel.border': border,
    'panelTitle.activeForeground': text,
    'panelTitle.inactiveForeground': mutedText,
    'panelTitle.activeBorder': accent,
    'terminal.background': surface,
    'terminal.foreground': text,

    'statusBar.background': surface,
    'statusBar.foreground': text,
    'statusBar.border': border,
    'statusBar.noFolderBackground': surface,
    'statusBar.noFolderForeground': text,
    'statusBar.debuggingBackground': accent,
    'statusBar.debuggingForeground': onAccent,
    'statusBarItem.hoverBackground': hover,
    'statusBarItem.hoverForeground': text,
    'statusBarItem.remoteBackground': accent,
    'statusBarItem.remoteForeground': onAccent,

    'input.background': raised,
    'input.foreground': text,
    'input.border': border,
    'input.placeholderForeground': mutedText,
    'dropdown.background': raised,
    'dropdown.foreground': text,
    'dropdown.border': border,
    'button.background': accent,
    'button.foreground': onAccent,
    'button.hoverBackground': mix(accent, onAccent, 0.1),
    'button.secondaryBackground': selected,
    'button.secondaryForeground': text,
    'badge.background': accent,
    'badge.foreground': onAccent,

    'menu.background': raised,
    'menu.foreground': text,
    'menu.selectionBackground': selected,
    'menu.selectionForeground': text,
    'menu.separatorBackground': border,
    'menu.border': border,
    'quickInput.background': raised,
    'quickInput.foreground': text,
    'quickInputList.focusBackground': selected,
    'quickInputList.focusForeground': text,
    'pickerGroup.foreground': link,
    'pickerGroup.border': border,
    'notifications.background': raised,
    'notifications.foreground': text,
    'notifications.border': border,
    'notificationCenterHeader.background': surface,
    'notificationCenterHeader.foreground': text,

    'editorWidget.background': raised,
    'editorWidget.foreground': text,
    'editorWidget.border': border,
    'editorHoverWidget.background': raised,
    'editorHoverWidget.foreground': text,
    'editorHoverWidget.border': border,
    'editorSuggestWidget.background': raised,
    'editorSuggestWidget.foreground': text,
    'editorSuggestWidget.border': border,
    'editorSuggestWidget.selectedBackground': selected,
    'editorSuggestWidget.selectedForeground': text,
  };
}
