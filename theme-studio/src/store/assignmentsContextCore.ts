import { createContext } from 'react';
import type { ThemeMode } from '../theme/mode';
import type { ChromeOverride } from '../theme/chrome';
import type { ImportedTheme } from '../theme/importTheme';
import type { PairedIconTheme } from '../marketplace/searchMarketplace';

// The context object and its value type, split out from AssignmentsContext.tsx
// so that file exports only the AssignmentsProvider component — a file
// exporting a React context (even alongside a component) breaks Fast Refresh
// for the component (react/only-export-components: "Move your React
// context(s) to a separate file").
export interface AssignmentsContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  /** The active mode's assignments, contrast applied — what the editor/inspector should use. */
  assignments: Map<string, string>;
  /** Read either mode's assignments regardless of which is active (for export). */
  assignmentsFor: (mode: ThemeMode) => Map<string, string>;
  /** The active mode's background/text override, if any, contrast applied. */
  chrome: ChromeOverride;
  /** Read either mode's chrome override regardless of which is active (for export). */
  chromeFor: (mode: ThemeMode) => ChromeOverride;
  /** Merges into the existing override for that mode — omit a field to leave it as-is. */
  setChrome: (mode: ThemeMode, chrome: ChromeOverride) => void;
  /** The active mode's code contrast slider, -100 (softest) to 100 (sharpest); 0 shows the colors as picked. Already applied to every color read from here. Picking a color locks in what's on screen and returns this to 0, so the picked color stays exact. */
  contrast: number;
  setContrast: (mode: ThemeMode, contrast: number) => void;
  /** The same for the background alone, already applied to `chrome`. Picking a background returns it to 0. */
  backgroundContrast: number;
  setBackgroundContrast: (mode: ThemeMode, contrast: number) => void;
  /** Letter thickness, 100-900. One value for both modes, because VS Code's own setting can't differ per theme. 400 means not set. */
  fontWeight: number;
  setFontWeight: (weight: number) => void;
  themeName: string;
  setThemeName: (name: string) => void;
  /** Whether the Theme name field should keep following the "vsts-[product]-[icon]" auto-fill as presets/icon pairings change — true until the user directly edits the field, and re-armed by resetAll(). Lives here (not as component-local state in ExportPanel) so resetAll can actually clear it; see ExportPanel.tsx's auto-fill effect for how it's used. */
  themeNameAutoTracked: boolean;
  setThemeNameAutoTracked: (tracked: boolean) => void;
  /** Whether that mode holds anything worth exporting — a scope color, or a background/text override. The one definition of a "filled slot" shared by the theme pair strip, the export, and every "this would replace your theme" check. */
  hasThemeIn: (mode: ThemeMode) => boolean;
  /** Empties one mode's slot — colors, background/text, and theme name — leaving the other alone. Switches to the other mode if the removed one was active and the other still has a theme. */
  removeTheme: (mode: ThemeMode) => void;
  /** The name of the theme picked for that mode, or null if it was hand-colored or is empty. */
  productThemeNameFor: (mode: ThemeMode) => string | null;
  /** The picked themes' names as one string — "Tokyo Night", or "Tokyo Night + GitHub Light Default" for a pair of different themes. Null until one is actually picked (hand-coloring from scratch doesn't set this). Feeds the "vsts-[product-theme]-[icon-theme]" auto-fill in ExportPanel.tsx; distinct from `themeName` so a later selection can still update the auto-fill even after the user has typed a custom name that no longer matches it verbatim. */
  productThemeName: string | null;
  /** Pass a mode to name just that slot; omit it to name both. */
  setProductThemeName: (name: string | null, mode?: ThemeMode) => void;
  /** Defaults to the active mode; pass a mode explicitly to target the other one directly. */
  setColor: (scope: string, color: string, mode?: ThemeMode) => void;
  clearColor: (scope: string, mode?: ThemeMode) => void;
  /** Clears every color assignment in both modes, but leaves the theme name alone. */
  clearAllColors: () => void;
  /** Replaces that mode's entire assignment map with `assignments` — unlike setColor/clearColor (which touch one scope), any existing scope not present in the new map is dropped, not left over. Use this for "apply a whole theme to this mode" (presets, imports), never for a single color edit. */
  replaceAssignments: (mode: ThemeMode, assignments: Map<string, string>) => void;
  /** Applies `theme` to the modes it defines and switches to its first variant. Each of those modes is replaced wholesale, never merged scope by scope; a mode the theme doesn't define keeps whatever it has, which is what lets a dark theme and a light one be picked separately and exported as a pair. Pass `replaceAll` to clear the undefined mode too (opening a shared link, which must match the sender's theme exactly). Names the modes it fills after the theme; deliberately does not touch `themeName` directly — that's ExportPanel's auto-fill's job, so a custom name the user already typed isn't silently overwritten by an import. */
  importTheme: (theme: ImportedTheme, options?: { replaceAll?: boolean }) => void;
  /** Most-recently-used colors across both modes, newest first — a personal palette shortcut. */
  recentColors: string[];
  /** The Marketplace icon theme paired with this color theme, if any — a reference only (publisher + extension id), never downloaded. Independent of color assignments: importing or clearing colors doesn't touch it. */
  pairedIconTheme: PairedIconTheme | null;
  setPairedIconTheme: (theme: PairedIconTheme | null) => void;
  /** Everything this context owns, back to first-load defaults: mode, assignments, chrome overrides, theme name, recent colors, paired icon theme. Also clears the autosaved session. */
  resetAll: () => void;
  /** True for exactly one mount — whether this session's initial state came from a non-empty autosaved session, so the UI can mention it once (e.g. a toast). */
  wasRestored: boolean;
}

export const AssignmentsContext = createContext<AssignmentsContextValue | null>(null);
