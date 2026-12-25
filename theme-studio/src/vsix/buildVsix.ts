import { zipSync, strToU8 } from 'fflate';
import { buildVSCodeTheme } from '../theme/themeBuilder';
import { pngBytesToDataUri, renderThemePreviewPng } from './previewImage';
import type { ChromeOverride } from '../theme/chrome';
import type { ThemeMode } from '../theme/mode';
import type { PairedIconTheme } from '../marketplace/searchMarketplace';

// The zip's contents are assembled from three independent pieces —
// `packageJson`, `vsixManifest`, and one theme JSON file per variant below.
// A future export format (e.g. a plain .json theme file with no VSIX
// wrapper, for users who just want the color values) would slot in as a
// sibling `buildXyzBlob` function reusing `buildVSCodeTheme` directly,
// without needing to touch the VSIX-specific packaging here.

export interface ThemeVariant {
  mode: ThemeMode;
  assignments: Map<string, string>;
  chrome?: ChromeOverride;
  /** The name shown in VS Code's theme picker. Defaults to the extension's own name, plus the mode when it ships both. */
  label?: string;
}

const MODE_LABEL: Record<ThemeMode, string> = { dark: 'Dark', light: 'Light' };

export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'custom-theme';
}

// The technical identifier baked into the package itself (package.json's
// `name`, the vsixmanifest's `Id`) — distinct from `displayName`, which
// stays exactly what the user typed. Always carries the `vsts` product
// prefix, and folds in the paired icon theme's own extension name (already
// a valid slug, so reused as-is rather than re-derived from its display
// name) when one is paired. `themeName` itself already starting with
// "vsts" (e.g. it's literally "vsts", the no-selection default) is checked
// for rather than blindly prepending, so that case stays `vsts` instead of
// doubling up as `vsts-vsts`.
//
// NOT used for the downloaded filename — see ExportPanel.tsx's
// buildCurrentVsix, which derives that directly from the Theme name box's
// literal text (via `slugify` alone) so the two can never disagree.
export function buildExportSlug(themeName: string, pairedIconTheme?: PairedIconTheme | null): string {
  const themeSlug = slugify(themeName);
  const parts = themeSlug === 'vsts' || themeSlug.startsWith('vsts-') ? [themeSlug] : ['vsts', themeSlug];
  if (pairedIconTheme) parts.push(pairedIconTheme.extensionName);
  return parts.join('-');
}

// The Theme name field's own live display value —
// "vsts-[product]-[icon]-[mode]", each segment present only while that
// thing is actually selected/applicable, "vsts" alone when none are.
// Deliberately takes the *raw* product theme name (e.g. "Midnight"), not
// an already-composed string — feeding this function's own output back
// into itself (or into buildExportSlug above) would double up the icon
// segment, since it's already baked in once.
//
// `modeSuffix` records which VS Code UI mode this specific export actually
// contains — 'dark' or 'light' when it ships only one, omitted when it
// ships both (a two-variant pack isn't "the dark one", it covers both, the
// same as any published theme with a light+dark pair). Pass the export's
// single mode when exactly one has content, or null/undefined otherwise;
// see ExportPanel.tsx for how that's derived from what's actually colored.
export function composeAutoThemeName(
  productThemeName: string | null,
  pairedIconTheme?: PairedIconTheme | null,
  modeSuffix?: ThemeMode | null,
): string {
  const parts = ['vsts'];
  if (productThemeName) parts.push(slugify(productThemeName));
  if (pairedIconTheme) parts.push(pairedIconTheme.extensionName);
  if (modeSuffix) parts.push(modeSuffix);
  return parts.join('-');
}

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c] ?? c);
}

// Same brand mark as the favicon/header logo (see index.html), rasterized
// to a size VS Code's Extensions view and Marketplace listing expect. It's
// a static public asset, so fetching it here (rather than importing it as
// a build asset) keeps this module free of bundler-specific asset syntax.
const ICON_PATH = `${import.meta.env.BASE_URL}icon-192.png`;

// Kicked off below at module load, well before any export click, and
// mirrored into a plain variable (`iconBytesResolved`) the moment it
// settles. Safari only honors the `download` attribute when `a.click()`
// runs in the same synchronous task as the click event — even a single
// `await` on an already-resolved promise is enough of a gap for it to fall
// back to navigating the tab to the blob: URL instead of saving it, which
// then fails outright since a zip isn't something Safari can render inline
// (WebKitBlobResource error 1). `buildVsixBlobSync` below reads
// `iconBytesResolved` directly so the export path never awaits anything.
let iconBytesPromise: Promise<Uint8Array | null> | null = null;
let iconBytesResolved: Uint8Array | null = null;

function fetchIconBytes(): Promise<Uint8Array | null> {
  if (!iconBytesPromise) {
    // Wrapped in an async IIFE (not a bare `.then()` chain) so a
    // synchronous throw from `fetch` itself — e.g. an invalid-URL error,
    // which some fetch implementations raise before returning a promise —
    // is caught too, instead of escaping this module-load-time call.
    iconBytesPromise = (async () => {
      try {
        const res = await fetch(ICON_PATH);
        if (!res.ok) return null;
        return new Uint8Array(await res.arrayBuffer());
      } catch (err) {
        console.error('Failed to load extension icon:', err);
        return null;
      }
    })();
    iconBytesPromise.then((bytes) => {
      iconBytesResolved = bytes;
    });
  }
  return iconBytesPromise;
}
void fetchIconBytes();

// One `.vsix` can, and by default now does, carry every mode the user has
// actually customized — `contributes.themes` is already an array in VS
// Code's own extension manifest format, so a Dark and a Light variant ship
// side by side as one real installable theme, exactly like theme packs on
// the Marketplace do. Callers still hand in a single variant when only one
// mode has anything worth exporting.

// Shown under the theme name in VS Code's Extensions view. There's no
// marketplace to resolve a friendlier display name for a locally-installed
// .vsix — VS Code just prints this id verbatim — so it's worth keeping
// clean rather than a placeholder-looking value like the old
// "theme-studio-local".
const PUBLISHER = 'vscode-theme-studio';
const HOMEPAGE = 'https://www.tintcode.com/';
const REPOSITORY = 'https://github.com/2917hs-org/theme-studio';

/** For a .vsix the VS Code extension installs itself, rather than one the user downloads. */
export interface DirectInstallOptions {
  /** Has to go up on every install — VS Code treats a repeated version as already installed. */
  version: string;
}

// Saving under a new name has to add a theme, never replace another one, but a
// slug drops everything outside a-z and 0-9: "日本語" and "🎨" would both become
// "custom-theme". Names that lose something get a hash to stay apart. Website
// downloads keep the plain slug, so exporting again still updates a theme
// someone already installed.
function directInstallSlug(themeName: string, pairedIconTheme?: PairedIconTheme | null): string {
  const slug = buildExportSlug(themeName, pairedIconTheme);
  const name = themeName.trim().toLowerCase();
  if (slugify(name) === name.replace(/\s+/g, '-')) return slug;
  let hash = 0;
  for (const char of name) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  return `${slug}-${hash.toString(36)}`;
}

/** What a direct install needs to find its themes again: the extension's id, and the id VS Code's settings use for each theme. */
export function describeDirectInstall(
  themeName: string,
  variants: ThemeVariant[],
  pairedIconTheme?: PairedIconTheme | null,
): { extensionId: string; themes: Array<{ mode: ThemeMode; id: string }> } {
  const slug = directInstallSlug(themeName, pairedIconTheme);
  return { extensionId: `${PUBLISHER}.${slug}`, themes: variants.map(({ mode }) => ({ mode, id: `${slug}-${mode}` })) };
}

function assembleVsix(
  themeName: string,
  variants: ThemeVariant[],
  iconBytes: Uint8Array | null,
  pairedIconTheme?: PairedIconTheme | null,
  directInstall?: DirectInstallOptions,
): Blob {
  if (variants.length === 0) throw new Error('buildVsixBlob requires at least one theme variant.');
  const slug = (directInstall ? directInstallSlug : buildExportSlug)(themeName, pairedIconTheme);
  const multiple = variants.length > 1;
  const version = directInstall?.version ?? '1.0.0';
  const labelFor = ({ mode, label }: ThemeVariant) => label ?? (multiple ? `${themeName} ${MODE_LABEL[mode]}` : themeName);
  // VS Code stores a theme choice by `id` when there is one, else by label.
  // The defaults below need the id: a label like "Tokyo Night" can also
  // belong to the original extension, and would then resolve to either.
  const themeIdFor = (mode: ThemeMode) => `${slug}-${mode}`;
  const modeList = variants.map(({ mode }) => MODE_LABEL[mode]).join(' + ');

  // A pairing is a reference to someone else's already-published extension,
  // never a copy of its assets — `extensionPack` is VS Code's own mechanism
  // for "installing this also installs that", independently versioned and
  // attributed. See searchMarketplace.ts's PairedIconTheme doc comment.
  const iconThemeId = pairedIconTheme ? `${pairedIconTheme.publisherName}.${pairedIconTheme.extensionName}` : null;

  // Rendered synchronously from data already in hand (no async grammar
  // load — see previewImage.ts) so this can sit inline in the same
  // synchronous build as everything else here. Comes back null wherever
  // canvas 2D isn't available (e.g. under test); those variants simply
  // ship without a preview image rather than failing the export.
  const previewBytes = new Map(
    variants.map((v) => [v.mode, renderThemePreviewPng(v.mode, v.assignments, v.chrome, labelFor(v))] as const),
  );

  const packageJson = {
    name: slug,
    displayName: themeName,
    description: `A custom color theme generated with VS Code Theme Studio${multiple ? ' (Dark + Light).' : '.'}`,
    version,
    publisher: PUBLISHER,
    engines: { vscode: '^1.74.0' },
    categories: ['Themes'],
    keywords: ['theme', 'color-theme'],
    homepage: HOMEPAGE,
    repository: { type: 'git', url: REPOSITORY },
    bugs: { url: `${REPOSITORY}/issues` },
    license: 'MIT',
    ...(iconBytes ? { icon: 'icon.png' } : {}),
    ...(iconThemeId ? { extensionPack: [iconThemeId] } : {}),
    contributes: {
      themes: variants.map((variant) => ({
        ...(multiple || directInstall ? { id: themeIdFor(variant.mode) } : {}),
        label: labelFor(variant),
        uiTheme: variant.mode === 'dark' ? 'vs-dark' : 'vs',
        path: `./themes/${variant.mode}.json`,
      })),
      // Makes a pair follow the OS's dark/light setting as soon as it's
      // installed. These are only defaults, so anything the user has set
      // themselves wins, and uninstalling removes them. Never added for a
      // single theme: VS Code would swap in its own built-in theme whenever
      // the OS was in the other mode.
      ...(multiple
        ? {
            configurationDefaults: {
              'window.autoDetectColorScheme': true,
              'workbench.preferredDarkColorTheme': themeIdFor('dark'),
              'workbench.preferredLightColorTheme': themeIdFor('light'),
            },
          }
        : {}),
    },
  };

  // VS Code's "Details" tab in the Extensions view renders this file
  // verbatim (and falls back to a blank "no README" state without it);
  // "Feature Contributions" lists `contributes.themes` above regardless,
  // but reads bare without any surrounding context. Both get real content
  // here instead of shipping empty.
  // Inlined as data URIs, not linked to a bundled file — see
  // pngBytesToDataUri's doc comment for why a relative path silently
  // renders as a broken image for a locally-installed .vsix. Only variants
  // that actually got a rendered image (see previewBytes above) are
  // included.
  const previewsMarkdown = variants
    .map((v) => {
      const bytes = previewBytes.get(v.mode);
      return bytes ? `![${labelFor(v)} preview](${pngBytesToDataUri(bytes)})` : null;
    })
    .filter((line): line is string => line !== null)
    .join('\n\n');

  const readme = `# ${themeName}

A custom VS Code color theme${multiple ? ` shipping both **${modeList}** variants` : ` (${modeList})`}, built with [VS Code Theme Studio](${HOMEPAGE}).
${previewsMarkdown ? `\n${previewsMarkdown}\n` : ''}
## What's included

${variants.map((v) => `- **${labelFor(v)}** — ${v.mode} UI theme (\`themes/${v.mode}.json\`)`).join('\n')}
${multiple ? "\n## Dark and light switching\n\nVS Code switches between the two with your system's dark/light mode. To stay on one theme instead, turn off the `window.autoDetectColorScheme` setting.\n" : ''}${pairedIconTheme ? `\n## Pairs with\n\nInstalling this extension also installs [${pairedIconTheme.displayName}](https://marketplace.visualstudio.com/items?itemName=${iconThemeId}) — the icon theme it was previewed with in Theme Studio.\n` : ''}
## Changing colors

Open \`${themeName}\` in [Theme Studio](${HOMEPAGE}) to keep adjusting it, then re-export to update this extension.
`;

  const changelog = `# Changelog

## ${version}

Initial release, generated with [VS Code Theme Studio](${HOMEPAGE}).
`;

  const iconAsset = iconBytes
    ? '\n    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icon.png" Addressable="true" />'
    : '';
  const iconMetadata = iconBytes ? '\n    <Icon>extension/icon.png</Icon>' : '';
  const extensionPackProperty = iconThemeId
    ? `\n      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="${escapeXml(iconThemeId)}" />`
    : '';

  const vsixManifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${slug}" Version="${version}" Publisher="${PUBLISHER}"/>
    <DisplayName>${escapeXml(themeName)}</DisplayName>
    <Description xml:space="preserve">${escapeXml(packageJson.description)}</Description>
    <Tags>theme,color-theme</Tags>
    <Categories>Themes</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.74.0" />${extensionPackProperty}
    </Properties>${iconMetadata}
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />${iconAsset}
  </Assets>
</PackageManifest>
`;

  const contentTypes = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="vsixmanifest" ContentType="text/xml" />
  <Default Extension="json" ContentType="application/json" />
  <Default Extension="png" ContentType="image/png" />
  <Default Extension="md" ContentType="text/markdown" />
</Types>
`;

  const files: Record<string, Uint8Array> = {
    'extension.vsixmanifest': strToU8(vsixManifest),
    '[Content_Types].xml': strToU8(contentTypes),
    'extension/package.json': strToU8(JSON.stringify(packageJson, null, 2)),
    'extension/README.md': strToU8(readme),
    'extension/CHANGELOG.md': strToU8(changelog),
  };
  for (const variant of variants) {
    const { mode, assignments, chrome } = variant;
    const theme = buildVSCodeTheme(labelFor(variant), mode, assignments, chrome);
    files[`extension/themes/${mode}.json`] = strToU8(JSON.stringify(theme, null, 2));
  }
  if (iconBytes) {
    files['extension/icon.png'] = iconBytes;
  }

  const zipped = zipSync(files, { level: 6 });
  // 'application/octet-stream', not 'application/zip' — Safari's blob:
  // download handling (already worked around above for the sync-click and
  // CSP gaps) is more reliable with an explicitly-opaque MIME type; 'zip'
  // can still steer it toward its own archive-preview handling even with
  // the anchor's `download` attribute set. Doesn't affect the resulting
  // file: VS Code (like the OS download itself) goes by the .vsix
  // extension, never by this transient blob-level tag.
  return new Blob([zipped as BlobPart], { type: 'application/octet-stream' });
}

export async function buildVsixBlob(themeName: string, variants: ThemeVariant[], pairedIconTheme?: PairedIconTheme | null): Promise<Blob> {
  const iconBytes = await fetchIconBytes();
  return assembleVsix(themeName, variants, iconBytes, pairedIconTheme);
}

// The click-path entry point: synchronous end to end, so callers can build
// and hand off the download without ever awaiting (see the comment on
// `iconBytesResolved` above for why that matters on Safari). Reads whatever
// icon bytes have settled by now, shipping without one if the fetch is
// still in flight rather than blocking the export on it.
export function buildVsixBlobSync(
  themeName: string,
  variants: ThemeVariant[],
  pairedIconTheme?: PairedIconTheme | null,
  directInstall?: DirectInstallOptions,
): Blob {
  return assembleVsix(themeName, variants, iconBytesResolved, pairedIconTheme, directInstall);
}

// Set for the duration of the download click below (through its deferred
// cleanup, not just the synchronous click() call — see that setTimeout's
// comment for why the click's own effects may not be fully settled the
// instant click() returns), and checked by App.tsx's `beforeunload` guard.
// Safari, unlike Chrome/Firefox, doesn't cleanly exempt an `<a download>`
// click from its normal navigation/unload pipeline — with an active
// `beforeunload` listener on the page (present here whenever there's
// anything colored, which is also exactly when export is enabled), Safari's
// own heuristic for "is this a download, not a real navigation" gets
// confused and it falls through to actually navigating the tab to the blob:
// URL, which it then can't render ("Safari Can't Open the Page" /
// WebKitBlobResource error 1). Suppressing the guard removes that ambiguity.
export const downloadInFlight = { current: false };

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  downloadInFlight.current = true;
  a.click();
  // Both cleanup steps deferred to a macrotask, not run synchronously right
  // after click() — that's already true below for the URL (some WebKit
  // builds truncate an in-flight download if the object URL is revoked in
  // the same tick), and Safari in particular has also been reported to
  // drop the download's hand-off entirely if the anchor is detached from
  // the DOM before its own click-handling has fully settled, even though
  // click() itself returns synchronously. Removing the element on the same
  // delayed macrotask as the URL revocation covers both at once, and
  // downloadInFlight stays set through that same window so it's still true
  // if Safari's own navigation decision lands slightly after click() returns.
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
    downloadInFlight.current = false;
  }, 30_000);
}
