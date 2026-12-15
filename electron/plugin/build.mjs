import { build } from 'esbuild';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import { catalogue } from './catalogue.mjs';

const dir = 'dist/openpak';
const result = await fetch('https://openpak.org/api/v1/requests?kind=title', {
  signal: AbortSignal.timeout(20000),
  redirect: 'error',
});
if (!result.ok) throw Error('OpenPak catalogue unavailable');
const games = catalogue(await result.json());
await mkdir(dir + '/server', { recursive: true });
await mkdir(dir + '/client', { recursive: true });
await copyFile('plugin/manifest.json', dir + '/manifest.json');
await copyFile('plugin/sessions.js', dir + '/server/sessions.js');
await build({
  entryPoints: ['plugin/server.js'],
  platform: 'node',
  format: 'esm',
  bundle: true,
  external: ['./sessions.js'],
  outfile: dir + '/server/index.js',
});
const client = await build({
  entryPoints: ['src/Plugin.tsx'],
  format: 'esm',
  bundle: true,
  minify: true,
  jsx: 'transform',
  tsconfigRaw: { compilerOptions: { jsx: 'react' } },
  banner: { js: 'const React=window.__SHARKORD_REACT__;' },
  alias: { react: process.cwd() + '/plugin/react.cjs' },
  define: { OPENPAK_GAMES: JSON.stringify(games.items) },
  outfile: dir + '/client/index.js',
  write: false,
});
const css = client.outputFiles.find((file) => file.path.endsWith('.css')).text;
const js = client.outputFiles.find((file) => file.path.endsWith('.js')).text;
await writeFile(
  dir + '/client/index.js',
  js +
    `
const sheet=document.createElement('style');
sheet.id='openpak-community-theme';
sheet.textContent=${JSON.stringify(css)};
document.getElementById(sheet.id)?.remove();
document.head.append(sheet);
`,
);
console.log(
  games.items.length,
  'titles,',
  games.items.filter((g) => g.verse_url).length,
  'communities in',
  dir,
);
