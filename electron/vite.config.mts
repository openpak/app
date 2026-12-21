import { gzipSync } from 'node:zlib';
import { parseSync } from 'rolldown/utils';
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

/**
 * Fails the build if any emitted JS chunk contains syntax or APIs that break
 * iOS 15.8.8 (WebKit / Safari 15.6), such as regex lookbehinds (Safari 16.4+),
 * regex `/v` flags (Safari 17+), class static blocks (Safari 16.4+), or
 * `AbortSignal.timeout()` / `AbortSignal.any()` (Safari 16.0+ / 17.4+).
 */
function safari15CompatGuard(): Plugin {
  return {
    name: 'safari15-compat-guard',
    generateBundle(_, bundle) {
      const violations: string[] = [];

      function walk(node: unknown, fileName: string): void {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) walk(item, fileName);
          return;
        }
        const n = node as Record<string, any>;
        if (n.type === 'Literal' && n.regex) {
          const { pattern, flags } = n.regex as { pattern: string; flags: string };
          if (/\(\?<[=!]/.test(pattern)) {
            violations.push(`${fileName}: regex lookbehind unsupported on iOS 15 (Safari <16.4): /${pattern.slice(0, 80)}/${flags}`);
          }
          if (flags.includes('v')) {
            violations.push(`${fileName}: regex /v flag unsupported on iOS 15 (Safari <17): /${pattern.slice(0, 80)}/${flags}`);
          }
        } else if (n.type === 'StaticBlock') {
          violations.push(`${fileName}: class static block unsupported on iOS 15 (Safari <16.4)`);
        } else if (
          n.type === 'NewExpression' &&
          n.callee?.type === 'Identifier' &&
          n.callee.name === 'RegExp' &&
          n.arguments?.[0]?.type === 'Literal' &&
          typeof n.arguments[0].value === 'string' &&
          /\(\?<[=!]/.test(n.arguments[0].value)
        ) {
          violations.push(`${fileName}: new RegExp() lookbehind unsupported on iOS 15 (Safari <16.4)`);
        } else if (
          n.type === 'CallExpression' &&
          n.callee?.type === 'MemberExpression' &&
          !n.callee.computed &&
          n.callee.object?.type === 'Identifier' &&
          n.callee.object.name === 'AbortSignal' &&
          (n.callee.property?.name === 'timeout' || n.callee.property?.name === 'any')
        ) {
          violations.push(`${fileName}: AbortSignal.${n.callee.property.name}() unsupported on iOS 15`);
        }

        for (const key of Object.keys(n)) {
          if (key === 'start' || key === 'end' || key === 'type') continue;
          const child = n[key];
          if (child && typeof child === 'object') walk(child, fileName);
        }
      }

      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        const parsed = parseSync(chunk.fileName, chunk.code);
        walk(parsed.program, chunk.fileName);
      }

      if (violations.length > 0) {
        this.error(`iOS 15 / Safari 15 compatibility check failed:\n- ${violations.join('\n- ')}`);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), devLocalhostCsp(), safari15CompatGuard(), {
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
    target: ['es2020', 'safari15'],
    cssTarget: 'safari15',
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
