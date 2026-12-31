import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAssignments } from '../store/useAssignments';
import { REGULAR_WEIGHT } from '../theme/fontWeight';
import type { ThemeMode } from '../theme/mode';
import { buildVSCodeTheme } from '../theme/themeBuilder';
import { onRunApply, useHostState, type VsCodeHost } from '../vscode/host';
import { isLive } from '../vscode/isLive';
import { CheckCircleIcon, RotateCcwIcon } from './icons';

const MODES: ThemeMode[] = ['dark', 'light'];
const MODE_LABEL: Record<ThemeMode, string> = { dark: 'Dark', light: 'Light' };
const SHORTCUT = /mac/i.test(navigator.userAgent) ? '⌘S' : 'Ctrl+S';

interface ApplyControlsProps {
  host: VsCodeHost;
  /** What VS Code says happened, or what to do first. */
  onMessage: (message: string) => void;
  /** Null once a new attempt starts. */
  onError: (error: string | null) => void;
}

/** Applying and undoing, always in reach at the top of the studio. Only inside the VS Code extension. */
export function ApplyControls({ host, onMessage, onError }: ApplyControlsProps) {
  const { mode, assignmentsFor, chromeFor, hasThemeIn, fontWeight } = useAssignments();
  const weightToApply = fontWeight === REGULAR_WEIGHT ? null : fontWeight;
  const { canUndo, ...hostState } = useHostState();
  const [action, setAction] = useState<'apply' | 'undo' | null>(null);

  const themes = useMemo(
    () =>
      MODES.filter(hasThemeIn).map((m) => ({
        mode: m,
        theme: buildVSCodeTheme(`TintCode ${MODE_LABEL[m]}`, m, assignmentsFor(m), chromeFor(m)),
      })),
    [hasThemeIn, assignmentsFor, chromeFor],
  );
  const live = isLive(themes, mode, weightToApply, hostState);

  const run = useCallback(
    async (next: 'apply' | 'undo', request: Parameters<VsCodeHost['request']>[0]) => {
      onError(null);
      setAction(next);
      try {
        onMessage(String(await host.request(request)));
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      } finally {
        setAction(null);
      }
    },
    [host, onMessage, onError],
  );

  const apply = useCallback(() => {
    if (action) return;
    if (themes.length === 0) {
      onMessage('Pick a preset or color a token first.');
      return;
    }
    void run('apply', { type: 'apply-theme', activeMode: mode, themes, fontWeight: weightToApply });
  }, [action, themes, mode, weightToApply, run, onMessage]);

  useEffect(() => onRunApply(apply), [apply]);

  return (
    <div className="apply-controls">
      {canUndo && (
        <button
          className="reset-app-btn"
          onClick={() => void run('undo', { type: 'undo-apply' })}
          disabled={action !== null}
          title="Go back to how VS Code looked before the last apply. Your colors in the studio stay as they are."
        >
          <RotateCcwIcon size={12} /> {action === 'undo' ? 'Undoing…' : 'Undo apply'}
        </button>
      )}
      <button
        className={live ? 'apply-btn apply-btn-live' : 'apply-btn'}
        onClick={apply}
        disabled={themes.length === 0 || action !== null}
        title={
          themes.length === 0
            ? 'Pick a preset or color a token first'
            : live
              ? 'VS Code is using these colors'
              : `Use these colors in VS Code (${SHORTCUT})`
        }
      >
        {live && <CheckCircleIcon size={13} />}
        {action === 'apply' ? 'Applying…' : live ? 'Applied' : 'Apply to VS Code'}
      </button>
    </div>
  );
}
