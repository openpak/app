import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function devLocalhostCsp(): Plugin {
  return {
    name: 'openpak-dev-localhost-csp',
    transformIndexHtml(html, ctx) {
      if (!ctx.server) return html;
      return html.replace(
        'https://api.github.com;',
        'https://api.github.com http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*;',
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), devLocalhostCsp(), {
    name: 'startup-script-budget',
    generateBundle(_, bundle) {
      const visited = new Set<string>();
      let bytes = 0;
      function visit(file: string) {
        const chunk = bundle[file];
        if (!chunk || chunk.type !== 'chunk' || visited.has(file)) return;
        visited.add(file);
        bytes += gzipSync(chunk.code).length;
        chunk.imports.forEach(visit);
      }
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.isEntry) visit(chunk.fileName);
      }
      this.info(`Initial JavaScript (gzip) ${bytes} bytes`);
      if (bytes > 500 * 1024) this.error('Initial JavaScript exceeds 500 KiB compressed');
    },
  }],
  base: process.env.ELECTRON_RENDERER_BASE || '/',
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': {
        target: process.env.OPENPAK_API_ORIGIN || 'https://openpak.org',
        changeOrigin: true,
        ws: true,
      },
      '/media': {
        target: process.env.OPENPAK_API_ORIGIN || 'https://openpak.org',
        changeOrigin: true,
      },
      '/titles': {
        target: process.env.OPENPAK_API_ORIGIN || 'https://openpak.org',
        changeOrigin: true,
      },
      '/opensplat': {
        target: 'https://splat.openpak.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/opensplat/, ''),
      },
      '/static': {
        target: process.env.OPENPAK_API_ORIGIN || 'https://openpak.org',
        changeOrigin: true,
      },
    },
  },
});
