import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ThemeMode } from '../theme/mode';
import type { ChromeOverride } from '../theme/chrome';
import { clampFontWeight, REGULAR_WEIGHT } from '../theme/fontWeight';
import { clampContrast, emptySlot, lockContrast, resolveSlot, type ThemeSlot } from '../theme/contrast';
import type { ImportedTheme } from '../theme/importTheme';
import type { PairedIconTheme } from '../marketplace/searchMarketplace';
import { clearPersistedTheme, hasMeaningfulContent, loadPersistedTheme, savePersistedTheme, type PersistedTheme } from './persistedTheme';
import { getVsCodeHost } from '../vscode/host';
import { DEFAULT_THEME_NAME } from './defaultThemeName';
import { AssignmentsContext } from './assignmentsContextCore';

export type { ChromeOverride };

const MODES: ThemeMode[] = ['dark', 'light'];
const MAX_RECENT_COLORS = 12;
// Debounced so dragging a color picker (which fires setColor continuously)
// doesn't write to localStorage on every frame.
const PERSIST_DEBOUNCE_MS = 500;

function emptySlots(): Record<ThemeMode, ThemeSlot> {
  return { dark: emptySlot(), light: emptySlot() };
}

function restoredSlot(state: PersistedTheme, m: ThemeMode): ThemeSlot {
  return {
    assignments: new Map(state.assignments[m] ?? []),
    chrome: state.chrome[m] ?? {},
    contrast: clampContrast(state.contrast?.[m]?.amount),
    backgroundContrast: clampContrast(state.contrast?.[m]?.background),
    lockedText: state.contrast?.[m]?.lockedText,
  };
}

function emptyNamesByMode(): Record<ThemeMode, string | null> {
  return { dark: null, light: null };
}

/** The mode to start in with nothing colored yet. Inside VS Code, that's the one it's already showing. */
const defaultMode = (): ThemeMode => getVsCodeHost()?.initialMode ?? 'light';

const otherMode = (m: ThemeMode): ThemeMode => (m === 'dark' ? 'light' : 'dark');

export function AssignmentsProvider({ children }: { children: ReactNode }) {
  // Read once, synchronously, before any state initializes — every useState
  // below that seeds from `restored` runs in the same render pass, so this
  // being set first is what makes that safe.
  const [restored] = useState(() => loadPersistedTheme());
  const [wasRestored] = useState(() => Boolean(restored && hasMeaningfulContent(restored)));

  const [mode, setMode] = useState<ThemeMode>(() =>
    // An empty session in VS Code has no colors for its mode to matter to.
    restored && (wasRestored || !getVsCodeHost()) ? restored.mode : defaultMode(),
  );
  // What the user picked, before contrast. Everything outside this file sees
  // the resolved colors below instead, so the preview, exports, share links
  // and VS Code can't disagree about what the slider did.
  const [slots, setSlots] = useState<Record<ThemeMode, ThemeSlot>>(() =>
    restored ? { dark: restoredSlot(restored, 'dark'), light: restoredSlot(restored, 'light') } : emptySlots(),
  );
  const dark = useMemo(() => resolveSlot('dark', slots.dark), [slots.dark]);
  const light = useMemo(() => resolveSlot('light', slots.light), [slots.light]);
  const resolved = useMemo(() => ({ dark, light }), [dark, light]);
  const [themeName, setThemeName] = useState(restored?.themeName ?? DEFAULT_THEME_NAME);
  // Sessions saved before this flag was persisted can't say whether their
  // `themeName` was typed or auto-filled, so it's treated as typed.
  const [themeNameAutoTracked, setThemeNameAutoTracked] = useState(
    () => restored?.themeNameAutoTracked ?? !restored?.themeName,
  );
  const [productNamesByMode, setProductNamesByMode] = useState<Record<ThemeMode, string | null>>(() => ({
    ...emptyNamesByMode(),
    ...restored?.productThemeNames,
  }));
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const [fontWeight, setFontWeightState] = useState(() => clampFontWeight(restored?.fontWeight));
  const setFontWeight = useCallback((weight: number) => setFontWeightState(clampFontWeight(weight)), []);
  const [pairedIconTheme, setPairedIconTheme] = useState<PairedIconTheme | null>(restored?.pairedIconTheme ?? null);

  const setColor = useCallback(
    (scope: string, color: string, targetMode?: ThemeMode) => {
      const m = targetMode ?? mode;
      setSlots((prev) => {
        const slot = lockContrast(m, prev[m]);
        return { ...prev, [m]: { ...slot, assignments: new Map(slot.assignments).set(scope, color) } };
      });
      setRecentColors((prev) => {
        const withoutDupe = prev.filter((c) => c.toLowerCase() !== color.toLowerCase());
        return [color, ...withoutDupe].slice(0, MAX_RECENT_COLORS);
      });
    },
    [mode],
  );

  const clearColor = useCallback(
    (scope: string, targetMode?: ThemeMode) => {
      const m = targetMode ?? mode;
      setSlots((prev) => {
        const assignments = new Map(prev[m].assignments);
        assignments.delete(scope);
        return { ...prev, [m]: { ...prev[m], assignments } };
      });
    },
    [mode],
  );

  const clearAllColors = useCallback(() => {
    setSlots((prev) => ({
      dark: { ...prev.dark, assignments: new Map(), contrast: 0, lockedText: undefined },
      light: { ...prev.light, assignments: new Map(), contrast: 0, lockedText: undefined },
    }));
  }, []);

  const replaceAssignments = useCallback((targetMode: ThemeMode, assignments: Map<string, string>) => {
    setSlots((prev) => ({
      ...prev,
      [targetMode]: { ...prev[targetMode], assignments: new Map(assignments), contrast: 0, lockedText: undefined },
    }));
  }, []);

  const assignmentsFor = useCallback((m: ThemeMode) => resolved[m].assignments, [resolved]);

  const setChrome = useCallback((targetMode: ThemeMode, chrome: ChromeOverride) => {
    setSlots((prev) => ({
      ...prev,
      [targetMode]: {
        ...prev[targetMode],
        chrome: { ...prev[targetMode].chrome, ...chrome },
        // A background picked now is used exactly as picked.
        ...('background' in chrome ? { backgroundContrast: 0 } : {}),
      },
    }));
  }, []);

  const setContrast = useCallback((targetMode: ThemeMode, contrast: number) => {
    setSlots((prev) => ({ ...prev, [targetMode]: { ...prev[targetMode], contrast: clampContrast(contrast) } }));
  }, []);

  const setBackgroundContrast = useCallback((targetMode: ThemeMode, contrast: number) => {
    setSlots((prev) => ({ ...prev, [targetMode]: { ...prev[targetMode], backgroundContrast: clampContrast(contrast) } }));
  }, []);

  const chromeFor = useCallback((m: ThemeMode) => resolved[m].chrome, [resolved]);

  const hasThemeIn = useCallback(
    (m: ThemeMode) => resolved[m].assignments.size > 0 || Boolean(resolved[m].chrome.background || resolved[m].chrome.foreground),
    [resolved],
  );

  const productThemeNameFor = useCallback((m: ThemeMode) => productNamesByMode[m], [productNamesByMode]);

  const setProductThemeName = useCallback((name: string | null, targetMode?: ThemeMode) => {
    setProductNamesByMode((prev) => (targetMode ? { ...prev, [targetMode]: name } : { dark: name, light: name }));
  }, []);

  // A slot emptied color by color keeps its name in state, so names only
  // count while their mode is filled — unless nothing is, when there's no
  // filled slot to prefer.
  const productThemeName = useMemo(() => {
    const filled = MODES.filter(hasThemeIn);
    const names = (filled.length > 0 ? filled : MODES).map((m) => productNamesByMode[m]).filter((n) => n !== null);
    return names.length > 0 ? [...new Set(names)].join(' + ') : null;
  }, [hasThemeIn, productNamesByMode]);

  const removeTheme = useCallback(
    (m: ThemeMode) => {
      setSlots((prev) => ({ ...prev, [m]: emptySlot() }));
      setProductNamesByMode((prev) => ({ ...prev, [m]: null }));
      if (hasThemeIn(otherMode(m))) setMode(otherMode(m));
    },
    [hasThemeIn],
  );

  const importTheme = useCallback((theme: ImportedTheme, { replaceAll = false }: { replaceAll?: boolean } = {}) => {
    setProductNamesByMode((prev) => {
      const next = replaceAll ? emptyNamesByMode() : { ...prev };
      for (const variant of theme.variants) next[variant.mode] = theme.name;
      return next;
    });
    setSlots((prev) => {
      const next = replaceAll ? emptySlots() : { ...prev };
      for (const variant of theme.variants) {
        next[variant.mode] = { ...emptySlot(), assignments: variant.assignments, chrome: variant.chrome };
      }
      return next;
    });
    setMode(theme.variants[0].mode);
    // The picker's "Recently used" swatches are scoped to the theme you're
    // building — carrying them over here would show colors from whatever
    // was just wiped out, unrelated to the theme just imported.
    setRecentColors([]);
  }, []);

  const resetAll = useCallback(() => {
    setMode(defaultMode());
    setSlots(emptySlots());
    setFontWeightState(REGULAR_WEIGHT);
    setThemeName(DEFAULT_THEME_NAME);
    setThemeNameAutoTracked(true);
    setProductNamesByMode(emptyNamesByMode());
    setRecentColors([]);
    setPairedIconTheme(null);
    clearPersistedTheme();
  }, []);

  // Autosave — debounced, and skipped on the very first render so restoring
  // from storage doesn't immediately turn around and rewrite it.
  const isFirstPersistRef = useRef(true);
  const persistTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (isFirstPersistRef.current) {
      isFirstPersistRef.current = false;
      return;
    }
    if (persistTimeoutRef.current) clearTimeout(persistTimeoutRef.current);
    persistTimeoutRef.current = setTimeout(() => {
      savePersistedTheme({
        version: 1,
        mode,
        themeName,
        assignments: {
          dark: [...slots.dark.assignments.entries()],
          light: [...slots.light.assignments.entries()],
        },
        chrome: { dark: slots.dark.chrome, light: slots.light.chrome },
        contrast: {
          dark: { amount: slots.dark.contrast, background: slots.dark.backgroundContrast, lockedText: slots.dark.lockedText },
          light: { amount: slots.light.contrast, background: slots.light.backgroundContrast, lockedText: slots.light.lockedText },
        },
        fontWeight,
        pairedIconTheme,
        productThemeNames: productNamesByMode,
        themeNameAutoTracked,
      });
    }, PERSIST_DEBOUNCE_MS);
    return () => {
      if (persistTimeoutRef.current) clearTimeout(persistTimeoutRef.current);
    };
  }, [mode, themeName, slots, fontWeight, pairedIconTheme, productNamesByMode, themeNameAutoTracked]);

  const value = useMemo(
    () => ({
      mode,
      setMode,
      assignments: resolved[mode].assignments,
      assignmentsFor,
      chrome: resolved[mode].chrome,
      chromeFor,
      setChrome,
      contrast: slots[mode].contrast,
      setContrast,
      backgroundContrast: slots[mode].backgroundContrast,
      setBackgroundContrast,
      fontWeight,
      setFontWeight,
      hasThemeIn,
      removeTheme,
      themeName,
      setThemeName,
      themeNameAutoTracked,
      setThemeNameAutoTracked,
      productThemeName,
      productThemeNameFor,
      setProductThemeName,
      setColor,
      clearColor,
      clearAllColors,
      replaceAssignments,
      importTheme,
      recentColors,
      pairedIconTheme,
      setPairedIconTheme,
      resetAll,
      wasRestored,
    }),
    [
      mode,
      slots,
      resolved,
      assignmentsFor,
      chromeFor,
      setChrome,
      setContrast,
      setBackgroundContrast,
      fontWeight,
      setFontWeight,
      hasThemeIn,
      removeTheme,
      themeName,
      themeNameAutoTracked,
      productThemeName,
      productThemeNameFor,
      setProductThemeName,
      setColor,
      clearColor,
      clearAllColors,
      replaceAssignments,
      importTheme,
      recentColors,
      pairedIconTheme,
      resetAll,
      wasRestored,
    ],
  );

  return <AssignmentsContext.Provider value={value}>{children}</AssignmentsContext.Provider>;
}
