import { useEffect, useMemo, useRef, useState } from 'react';
import { useAssignments } from '../store/useAssignments';
import type { ThemeMode } from '../theme/mode';
import { buildVsixBlobSync, composeAutoThemeName, describeDirectInstall, downloadBlob, slugify } from '../vsix/buildVsix';
import { detectOS, installCommandFor } from '../vsix/installCommand';
import {
  buildSingleFileExport,
  EXPORT_FORMATS,
  hasEnoughForSingleFileExport,
  isSingleFileFormat,
  type ExportFormatId,
} from '../export/exportFormats';
import { buildVSCodeTheme } from '../theme/themeBuilder';
import { getVsCodeHost, useUndoState } from '../vscode/host';
import { track } from '../analytics/track';
import { CheckCircleIcon, CopyIcon, ExportIcon, RotateCcwIcon } from './icons';

const MODES: ThemeMode[] = ['dark', 'light'];
const MODE_LABEL: Record<ThemeMode, string> = { dark: 'Dark', light: 'Light' };

interface ExportPanelProps {
  /** Opens the icon theme picker. */
  onSelectIconTheme: () => void;
}

export function ExportPanel({ onSelectIconTheme }: ExportPanelProps) {
  const {
    mode,
    assignmentsFor,
    chromeFor,
    themeName,
    setThemeName,
    themeNameAutoTracked,
    setThemeNameAutoTracked,
    productThemeName,
    productThemeNameFor,
    hasThemeIn,
    pairedIconTheme,
    setPairedIconTheme,
  } = useAssignments();
  const [justExported, setJustExported] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const exportTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The real downloaded filename from the most recent successful export —
  // drives the install-command block below. Kept separate from `justExported`
  // (which is a brief "Downloaded" confirmation) since the command should
  // stay visible well after that fades, as long as it still matches the last
  // file actually saved.
  const [lastExportedFilename, setLastExportedFilename] = useState<string | null>(null);
  const [justCopiedCommand, setJustCopiedCommand] = useState(false);
  const [copyCommandError, setCopyCommandError] = useState(false);
  // The browser doesn't change mid-session, so this only ever needs computing once.
  const [detectedOS] = useState(detectOS);
  const [format, setFormat] = useState<ExportFormatId>('vscode');
  // Set only inside the VS Code extension, which applies and installs themes
  // itself instead of downloading them.
  const host = getVsCodeHost();
  const appliesDirectly = host !== null && format === 'vscode';
  const [hostAction, setHostAction] = useState<'apply' | 'undo' | 'install' | 'save' | null>(null);
  const [hostMessage, setHostMessage] = useState<string | null>(null);
  const undoState = useUndoState();
  // An undo from the Command Palette makes an "Applied…" message here untrue.
  // The panel's own actions set their message after this, once VS Code answers.
  useEffect(() => setHostMessage(null), [undoState]);

  useEffect(
    () => () => {
      if (exportTimeoutRef.current) clearTimeout(exportTimeoutRef.current);
    },
    [],
  );

  // Bundles every mode with real content into one .vsix — Dark and Light
  // are designed as a pair everywhere else in this app (the mode switcher,
  // the assignments panel), so the export shouldn't quietly drop whichever
  // one isn't currently active. A mode with no scope colors and no
  // background/foreground override contributes nothing worth shipping, so
  // it's left out rather than exported as an untouched default.
  const modesToExport = useMemo(() => MODES.filter(hasThemeIn), [hasThemeIn]);
  // Falls back to the active mode alone only if neither has anything yet —
  // canExport below already keeps the export buttons disabled in that case.
  const exportModes = modesToExport.length > 0 ? modesToExport : [mode];
  // Only names the export after a mode when it actually ships just one —
  // computed from modesToExport (what's *really* colored), not the
  // exportModes fallback above, so an untouched, nothing-colored-yet state
  // doesn't misleadingly stamp a mode onto the still-empty default name.
  const modeSuffix = modesToExport.length === 1 ? modesToExport[0] : null;

  // The Theme name box auto-fills "vsts-[product theme]-[icon theme]-
  // [mode]" as each gets picked, but stays editable — the moment a
  // keystroke makes the field diverge from what was last auto-filled, this
  // stops touching it, so a custom name typed after the fact is never
  // silently clobbered by a later preset click or icon pairing.
  //
  // Whether the field is still auto-tracking lives in context
  // (`themeNameAutoTracked`), not as a ref comparing name strings here —
  // this used to infer "still tracking" from `themeName === <last auto
  // value>`, kept in a component-local ref. That broke across a Reset:
  // resetAll() clears `themeName`/`productThemeName` in context but has no
  // way to reach into this ref, so it went on holding the *pre-reset* auto
  // name. The next preset pick after a reset would then compare the
  // freshly-emptied `themeName` against that stale value, find a mismatch,
  // and skip the fill — the box just stayed blank from then on. A real
  // boolean flag that resetAll can set directly has no such staleness.
  //
  // Single-file formats ship only the mode on screen, so there the name
  // follows that one theme — otherwise a pair's dark and light files would
  // both be named after the pair and overwrite each other.
  const singleFile = isSingleFileFormat(format);
  const autoThemeName =
    singleFile && modesToExport.length > 1
      ? composeAutoThemeName(productThemeNameFor(mode), pairedIconTheme, mode)
      : composeAutoThemeName(productThemeName, pairedIconTheme, modeSuffix);
  // Remembers the last name it filled so that React's dev-mode double run of
  // mount effects can't fill it again over the name a shared link just set.
  const lastAutoFilledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!themeNameAutoTracked) {
      lastAutoFilledRef.current = null; // so Reset fills the box again after a typed name
      return;
    }
    if (lastAutoFilledRef.current === autoThemeName) return;
    lastAutoFilledRef.current = autoThemeName;
    setThemeName(autoThemeName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoThemeName, themeNameAutoTracked]);

  const trimmedThemeName = themeName.trim();
  // A typed name covers the pair, so it needs the mode added for the same reason.
  const singleFileThemeName =
    !themeNameAutoTracked && modesToExport.length > 1 ? `${trimmedThemeName} ${MODE_LABEL[mode]}` : trimmedThemeName;

  // The non-VS Code targets (Windows Terminal, iTerm2, Zed) are single-file,
  // single-mode exports — unlike the VSIX's Dark+Light bundling, there's
  // nothing to merge across modes, so they always describe whatever the
  // *currently active* mode has colored.
  const currentAssignments = assignmentsFor(mode);
  const currentChrome = chromeFor(mode);
  const singleFileFormatReady = isSingleFileFormat(format) && hasEnoughForSingleFileExport(mode, currentAssignments, currentChrome);

  function vsixContents() {
    // The *friendly* label VS Code shows inside the theme itself
    // (package.json displayName, the picker entry) — deliberately separate
    // from the filename below, and still allowed to fall back to the raw
    // product name/'vsts' the way it always has; unlike the filename, nothing
    // requires this to look like a slug.
    const productComponent = (themeNameAutoTracked ? productThemeName : trimmedThemeName) || 'vsts';
    // A pair of two different themes keeps each one's own name in VS Code's
    // picker. A typed name, or one theme's own dark and light, falls back to
    // the builder's "<name> Dark" / "<name> Light".
    const isMixedPair = exportModes.length > 1 && productThemeNameFor('dark') !== productThemeNameFor('light');
    const variants = exportModes.map((m) => ({
      mode: m,
      assignments: assignmentsFor(m),
      chrome: chromeFor(m),
      ...(themeNameAutoTracked && isMixedPair ? { label: productThemeNameFor(m) ?? `Custom ${MODE_LABEL[m]}` } : {}),
    }));
    return { productComponent, variants };
  }

  // Synchronous end to end — Safari only honors the anchor `download`
  // attribute on a blob: URL when the click that triggers it runs with no
  // async gap beforehand, so nothing here may sit behind an `await`.
  function buildCurrentVsix(): { blob: Blob; filename: string } {
    const { productComponent, variants } = vsixContents();
    const blob = buildVsixBlobSync(productComponent, variants, pairedIconTheme);
    // Slugifies the box's *own* text directly, rather than re-deriving a
    // name from productThemeName/pairedIconTheme the way this used to —
    // that second derivation is exactly what let a custom-typed box value
    // and the downloaded file disagree: the box showed your literal text,
    // but the file was rebuilt from scratch out of the underlying
    // selection, silently dropping or reformatting whatever you'd actually
    // typed. This way the two can't drift apart — the file's base name IS
    // the box, always (see the "Downloads as…" hint below, which shows the
    // exact same computation).
    const filename = `${slugify(trimmedThemeName)}.vsix`;
    return { blob, filename };
  }

  /** Runs one request against VS Code, which answers with the message to show. */
  async function runInVsCode(action: 'apply' | 'undo' | 'install' | 'save', run: () => Promise<string | null>) {
    setExportError(null);
    setHostMessage(null);
    setHostAction(action);
    try {
      setHostMessage(await run());
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setHostAction(null);
    }
  }

  function handleApply() {
    if (!host) return;
    void runInVsCode('apply', async () => {
      const themes = exportModes.map((m) => ({
        mode: m,
        theme: buildVSCodeTheme(`TintCode ${MODE_LABEL[m]}`, m, assignmentsFor(m), chromeFor(m)),
      }));
      return String(await host.request({ type: 'apply-theme', activeMode: mode, themes }));
    });
  }

  function handleUndo() {
    if (!host) return;
    void runInVsCode('undo', async () => String(await host.request({ type: 'undo-apply' })));
  }

  function handleInstall() {
    if (!host) return;
    void runInVsCode('install', async () => {
      const { productComponent, variants } = vsixContents();
      const blob = buildVsixBlobSync(productComponent, variants, pairedIconTheme, {
        version: `1.0.${Math.floor(Date.now() / 1000)}`,
      });
      const vsix = new Uint8Array(await blob.arrayBuffer());
      const { extensionId, themes } = describeDirectInstall(productComponent, variants, pairedIconTheme);
      return String(await host.request({ type: 'install-theme', activeMode: mode, extensionId, vsix, themes }));
    });
  }

  function handleSaveFile() {
    if (!host || !isSingleFileFormat(format)) return;
    const file = buildSingleFileExport(format, singleFileThemeName, mode, currentAssignments, currentChrome);
    void runInVsCode('save', async () => {
      const saved = await host.request({ type: 'save-file', filename: file.filename, content: file.content });
      return saved ? 'File saved.' : null;
    });
  }

  function handleExport() {
    setExportError(null);
    setIsExporting(true);
    track('export_clicked');
    track('export_format', { format });
    try {
      const { blob, filename } = isSingleFileFormat(format)
        ? (() => {
            const { content, filename: singleFileName } = buildSingleFileExport(
              format,
              singleFileThemeName,
              mode,
              currentAssignments,
              currentChrome,
            );
            // Same opaque MIME buildVsix.ts uses for the VSIX itself — an
            // explicit `download` attribute already forces a save in every
            // evergreen browser, but Safari in particular is more reliable
            // with a MIME type it has no built-in viewer for.
            return { blob: new Blob([content], { type: 'application/octet-stream' }), filename: singleFileName };
          })()
        : buildCurrentVsix();
      downloadBlob(blob, filename);
      setJustExported(true);
      setLastExportedFilename(format === 'vscode' ? filename : null);
      setJustCopiedCommand(false);
      setCopyCommandError(false);
      // Only fires once the blob actually built and the download call ran —
      // never from the click alone, so a broken export doesn't inflate the
      // success count.
      track('export_completed');
      if (exportTimeoutRef.current) clearTimeout(exportTimeoutRef.current);
      exportTimeoutRef.current = setTimeout(() => setJustExported(false), 2800);
    } catch (err) {
      console.error('Failed to generate export:', err);
      setExportError('Something went wrong generating the file. Please try again.');
      track('export_failed');
    } finally {
      setIsExporting(false);
    }
  }

  async function handleCopyInstallCommand() {
    if (!lastExportedFilename) return;
    const command = installCommandFor(detectedOS, lastExportedFilename);
    try {
      await navigator.clipboard.writeText(command);
      setJustCopiedCommand(true);
      setCopyCommandError(false);
      setTimeout(() => setJustCopiedCommand(false), 2000);
    } catch {
      // Clipboard permission denied/unavailable — the command is already
      // shown as plain, selectable text below, so nothing is actually lost.
      setCopyCommandError(true);
    }
  }

  const currentModeHasAnyColor = currentAssignments.size > 0 || Boolean(currentChrome.background || currentChrome.foreground);
  const hasColors = singleFile ? currentModeHasAnyColor : modesToExport.length > 0;
  // Blocks export on a blank/whitespace-only name rather than letting
  // `slugify`'s own 'custom-theme' fallback silently kick in — that
  // fallback exists for callers outside this UI (tests, buildVsixBlobSync
  // used directly), not to hand someone a file named after nothing they
  // typed while the box in front of them still shows empty.
  const hasValidName = trimmedThemeName.length > 0;
  const canExport = singleFile ? hasColors && hasValidName && singleFileFormatReady : hasColors && hasValidName;
  const formatLabel = EXPORT_FORMATS.find((f) => f.id === format)?.label ?? format;
  const singleFileFilename =
    singleFile && hasValidName ? buildSingleFileExport(format, singleFileThemeName, mode, currentAssignments, currentChrome).filename : null;

  // Falls back to a "Custom Theme" label rather than leaving a row blank —
  // nothing was picked from Quick Start/Marketplace/Gallery, but whatever's
  // been hand-colored is still *a* theme worth naming as such.
  const themeRows =
    modesToExport.length > 1
      ? (singleFile ? [mode] : modesToExport).map((m) => ({ key: `${MODE_LABEL[m]} Theme`, name: productThemeNameFor(m) ?? 'Custom Theme' }))
      : [{ key: 'Product Theme', name: productThemeName ?? 'Custom Theme' }];
  const iconThemeLabel = pairedIconTheme ? pairedIconTheme.displayName : 'None';

  return (
    <>
      <div className="export-theme-summary">
        {themeRows.map(({ key, name }) => (
          <div className="export-theme-summary-row" key={key}>
            <span className="export-theme-summary-key">{key}</span>
            <span className="export-theme-summary-sep">:</span>
            <span className="export-theme-summary-value" title={name}>
              {name}
            </span>
          </div>
        ))}
        <div className="export-theme-summary-row">
          <span className="export-theme-summary-key">Icon Theme</span>
          <span className="export-theme-summary-sep">:</span>
          <span className="export-theme-summary-value" title={iconThemeLabel}>
            {iconThemeLabel}
          </span>
          <button
            type="button"
            className="export-theme-summary-link"
            onClick={onSelectIconTheme}
            aria-label={pairedIconTheme ? 'Change icon theme' : 'Select an icon theme'}
          >
            {pairedIconTheme ? 'Change' : 'Select'}
          </button>
          {pairedIconTheme && (
            <button
              type="button"
              className="export-theme-summary-link"
              onClick={() => setPairedIconTheme(null)}
              aria-label="Remove icon theme"
            >
              Remove
            </button>
          )}
        </div>
      </div>

      <label className="field-label">
        <div className="field-label-row">
          <span className="field-label-title">Format</span>
          <select
            className="export-format-select"
            value={format}
            onChange={(e) => {
              setFormat(e.target.value as ExportFormatId);
              setHostMessage(null);
            }}
            aria-label="Export format"
          >
            {EXPORT_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      </label>

      {appliesDirectly && (
        <div className="export-apply">
          <div className="export-apply-row">
            <button className="export-btn" onClick={handleApply} disabled={!hasColors || hostAction !== null}>
              <CheckCircleIcon size={15} /> {hostAction === 'apply' ? 'Applying…' : 'Apply to VS Code'}
            </button>
            {undoState.canUndo && (
              <button
                className="export-btn export-btn-secondary"
                onClick={handleUndo}
                disabled={hostAction !== null}
                title="Go back to how VS Code looked before the last apply"
              >
                <RotateCcwIcon size={13} /> {hostAction === 'undo' ? 'Undoing…' : 'Undo'}
              </button>
            )}
          </div>
          <span className="field-hint">
            Updates your TintCode theme. To keep this one separately, give it a name and save it.
          </span>
        </div>
      )}

      <div className="export-actions">
        <input
          type="text"
          className="export-name-input"
          value={themeName}
          onChange={(e) => {
            setThemeName(e.target.value);
            if (themeNameAutoTracked) setThemeNameAutoTracked(false);
          }}
          placeholder="e.g. Midnight Coder"
          aria-label="Theme name"
          aria-invalid={hasColors && !hasValidName}
          title={themeName || undefined}
          maxLength={60}
        />
        <button
          className={appliesDirectly ? 'export-btn export-btn-secondary' : 'export-btn'}
          onClick={host ? (appliesDirectly ? handleInstall : handleSaveFile) : handleExport}
          disabled={!canExport || isExporting || hostAction !== null}
        >
          {appliesDirectly ? (
            <>
              <ExportIcon size={15} /> {hostAction === 'install' ? 'Saving…' : 'Save as permanent theme'}
            </>
          ) : host ? (
            <>
              <ExportIcon size={15} /> {hostAction === 'save' ? 'Saving…' : 'Save file…'}
            </>
          ) : justExported ? (
            <>
              <CheckCircleIcon size={15} /> Downloaded
            </>
          ) : (
            <>
              <ExportIcon size={15} /> {isExporting ? 'Building…' : 'Download theme'}
            </>
          )}
        </button>
      </div>

      {hostMessage && (
        <div className="export-host-message" role="status">
          {hostMessage}
        </div>
      )}

      <div className="export-hints">
        <span className={`field-hint${hasColors && (!hasValidName || (singleFile && !singleFileFormatReady)) ? ' field-hint-error' : ''}`}>
          {!hasColors
            ? `Color at least one token to enable ${appliesDirectly ? 'applying' : 'export'}.`
            : singleFile && !singleFileFormatReady
              ? `Color a few more tokens — a keyword, a string, a function — for a coherent ${formatLabel} palette.`
              : !hasValidName
                ? `Give your theme a name to enable ${appliesDirectly ? 'saving it' : 'export'}.`
                : singleFile
                  ? `Exporting ${mode === 'dark' ? 'Dark' : 'Light'} as ${formatLabel} — whatever you've colored so far.`
                  : appliesDirectly
                    ? `Includes ${exportModes.map((m) => MODE_LABEL[m]).join(' + ')} — whatever you've colored so far.`
                  : exportModes.length > 1
                    ? "Exporting Dark + Light as one extension — VS Code switches between them with your system's dark/light mode."
                    : `Exporting ${MODE_LABEL[exportModes[0]]} — whatever you've colored so far.`}
        </span>
        {hasValidName && !appliesDirectly && (
          <span className="field-hint export-filename-hint">
            Downloads as <span className="export-filename">{singleFile ? singleFileFilename : `${slugify(trimmedThemeName)}.vsix`}</span>
          </span>
        )}
        {!singleFile && pairedIconTheme && (
          <span className="field-hint">
            {appliesDirectly ? 'Saving also' : 'Also'} installs <b>{pairedIconTheme.displayName}</b> as a recommended icon theme.
          </span>
        )}
        <span className="field-hint">
          {format === 'vscode' && !host && 'Go to VS Code: Extensions → "…" menu → Install from VSIX…'}
          {format === 'windows-terminal' && 'Paste the downloaded JSON into Windows Terminal\'s settings.json, inside the "schemes" array.'}
          {format === 'iterm2' && 'In iTerm2: Preferences → Profiles → Colors → Color Presets… → Import…, then select the downloaded file.'}
          {format === 'zed' && (
            <>
              In Zed: save the file to <span className="export-filename">~/.config/zed/themes/</span>, then pick it from the theme
              selector.
            </>
          )}
        </span>
      </div>

      {exportError && <div className="inspector-error">{exportError}</div>}

      {format === 'vscode' && lastExportedFilename && (
        <div className="install-command-block">
          <div className="install-command-label">Or install it with one command</div>
          <div className="install-command-row">
            <code className="install-command-code">{installCommandFor(detectedOS, lastExportedFilename)}</code>
            <button
              type="button"
              className="install-command-copy-btn"
              onClick={handleCopyInstallCommand}
              title="Copy install command"
              aria-label="Copy install command"
            >
              {justCopiedCommand ? <CheckCircleIcon size={13} /> : <CopyIcon size={13} />}
            </button>
          </div>
          {copyCommandError && (
            <span className="field-hint field-hint-error">Couldn't copy — select the command above instead.</span>
          )}
          <span className="field-hint">
            Assumes your browser saved the file to this OS's default Downloads folder — if yours is different, adjust
            the path. Requires the <span className="export-filename">code</span> CLI on PATH —{' '}
            <a
              href="https://code.visualstudio.com/docs/configure/command-line#_launching-from-command-line"
              target="_blank"
              rel="noreferrer noopener"
            >
              set it up here
            </a>{' '}
            if this doesn't run.
          </span>
        </div>
      )}
    </>
  );
}
