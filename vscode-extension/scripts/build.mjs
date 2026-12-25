// Bundles the extension and generates the starting "TintCode Dark" and
// "TintCode Light" themes from the studio's own presets.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));

await build({
  absWorkingDir: root,
  entryPoints: ['src/extension.ts'],
  outfile: 'out/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  logLevel: 'warning',
});

const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: ['scripts/default-themes.ts'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  logLevel: 'warning',
});
const { defaultThemes } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
);

mkdirSync(`${root}/themes`, { recursive: true });
for (const [mode, theme] of Object.entries(defaultThemes)) {
  writeFileSync(`${root}/themes/${mode}.json`, JSON.stringify(theme, null, 2));
}
copyFileSync(`${root}/../LICENSE`, `${root}/LICENSE`);
