import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {syncRootStaticFiles} from './scripts/syncStatic.mjs';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ and publishes GitHub Pages-ready
      // index.html, script.js (IIFE), style.css, and assets/ into both dist/ and project root.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = path.resolve(__dirname);
          syncRootStaticFiles(rootDir);
        },
      },
    ],
    build: {
      cssCodeSplit: false,
      rollupOptions: {
        input: path.resolve(__dirname, 'app.html'),
        output: {
          format: 'iife',
          name: 'ThanhAmApp',
          inlineDynamicImports: true,
          entryFileNames: 'script.js',
          chunkFileNames: 'script.js',
          assetFileNames: (assetInfo) => {
            const names = assetInfo.names ?? [];
            const legacyName = (assetInfo as {name?: string}).name ?? '';
            if (names.some((n) => n.endsWith('.css')) || legacyName.endsWith('.css')) {
              return 'style.css';
            }
            return 'assets/[name]-[hash][extname]';
          },
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
