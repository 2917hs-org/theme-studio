import { useState } from 'react';
import { useAssignments } from '../store/useAssignments';
import { defaultBackgroundFor } from '../theme/baseline';
import type { ThemeMode } from '../theme/mode';
import { ConfirmDialog } from './ConfirmDialog';
import { CloseIcon, MoonIcon, SunIcon } from './icons';

const SLOTS = [
  { mode: 'dark', label: 'Dark', Icon: MoonIcon },
  { mode: 'light', label: 'Light', Icon: SunIcon },
] as const;

/**
 * The dark and light themes the export will contain. Picking a theme
 * anywhere fills the slot matching its mode; this is where you see both,
 * switch the editor between them, and drop one you don't want to ship.
 * Either slot alone is a complete theme, so an empty one reads as optional.
 */
export function ThemePairStrip() {
  const { mode, setMode, hasThemeIn, chromeFor, productThemeNameFor, removeTheme } = useAssignments();
  const [pendingRemoval, setPendingRemoval] = useState<ThemeMode | null>(null);

  const isEmpty = !hasThemeIn('dark') && !hasThemeIn('light');
  const nameFor = (m: ThemeMode) => productThemeNameFor(m) ?? 'Custom theme';

  return (
    <div id="tour-theme-pair" className="theme-pair">
      <div className="field-label-title">Your theme</div>
      <div className="theme-pair-slots" role="group" aria-label="Your theme's dark and light versions">
        {SLOTS.map(({ mode: m, label, Icon }) => {
          if (!hasThemeIn(m)) {
            return (
              <div key={m} className="theme-pair-slot theme-pair-slot-empty">
                <span className="theme-pair-mode">
                  <Icon size={12} /> {label}
                </span>
                <span className="theme-pair-name">{isEmpty ? 'None yet' : 'Optional'}</span>
              </div>
            );
          }
          const active = m === mode;
          return (
            <div key={m} className={active ? 'theme-pair-slot theme-pair-slot-active' : 'theme-pair-slot'}>
              <button
                type="button"
                className="theme-pair-select"
                onClick={() => setMode(m)}
                aria-pressed={active}
                aria-label={`Show ${label} theme: ${nameFor(m)}`}
                title={nameFor(m)}
              >
                <span className="theme-pair-mode">
                  <Icon size={12} /> {label}
                </span>
                <span className="theme-pair-name">
                  <span className="swatch" style={{ background: defaultBackgroundFor(m, chromeFor(m)) }} />
                  <span className="theme-pair-name-text">{nameFor(m)}</span>
                </span>
              </button>
              <button
                type="button"
                className="theme-pair-remove"
                onClick={() => setPendingRemoval(m)}
                aria-label={`Remove ${label} theme`}
                title={`Remove ${label} theme`}
              >
                <CloseIcon size={11} />
              </button>
            </div>
          );
        })}
      </div>

      {pendingRemoval && (
        <ConfirmDialog
          title={`Remove your ${pendingRemoval} theme?`}
          body={
            <>
              This clears <b>{nameFor(pendingRemoval)}</b>, including any colors you've changed. This can't be undone.
            </>
          }
          confirmLabel="Remove"
          danger
          onConfirm={() => {
            removeTheme(pendingRemoval);
            setPendingRemoval(null);
          }}
          onCancel={() => setPendingRemoval(null)}
        />
      )}
    </div>
  );
}
