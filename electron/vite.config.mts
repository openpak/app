import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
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
      '/static': {
        target: process.env.OPENPAK_API_ORIGIN || 'https://openpak.org',
        changeOrigin: true,
      },
    },
  },
});
