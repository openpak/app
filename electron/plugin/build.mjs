import { build } from 'esbuild';
import { rm, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { catalogue } from './catalogue.mjs';

const dir = 'dist/openpak';
const approval = new URL(process.env.COMMUNITY_APPROVAL_ORIGIN || 'https://openpak.org');
if (
  approval.href !== approval.origin + '/' ||
  !(
    approval.protocol === 'https:' ||
    (approval.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(approval.hostname))
  )
)
  throw Error('Invalid public approval origin');
const result = await fetch('https://openpak.org/api/v1/requests?kind=title', {
  signal: AbortSignal.timeout(20000),
  redirect: 'error',
});
if (!result.ok) throw Error('OpenPak catalogue unavailable');
const games = catalogue(await result.json());
await rm(dir + '/server/sessions.js', { force: true });
await mkdir(dir + '/server', { recursive: true });
await mkdir(dir + '/client', { recursive: true });
await copyFile('plugin/manifest.json', dir + '/manifest.json');
await build({
  entryPoints: ['plugin/server.js'],
  platform: 'node',
  external: ['bun:sqlite'],
  format: 'esm',
  bundle: true,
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
  define: {
    OPENPAK_APPROVAL_URL: JSON.stringify(approval.origin + '/account/community/connect'),
    OPENPAK_GAMES: JSON.stringify(games.items),
  },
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
