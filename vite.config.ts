import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ and publishes GitHub Pages-ready
      // index.html, script.js, and style.css into both dist/ and project root.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = path.resolve(__dirname);
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          const distAppHtml = path.resolve(distDir, 'app.html');
          const distIndexHtml = path.resolve(distDir, 'index.html');
          if (fs.existsSync(distAppHtml)) {
            fs.renameSync(distAppHtml, distIndexHtml);
          }
          if (fs.existsSync(distIndexHtml)) {
            let builtHtml = fs.readFileSync(distIndexHtml, 'utf-8');
            builtHtml = builtHtml
              .replace(/ crossorigin(?= src="\.\/script\.js")/g, '')
              .replace(/ crossorigin(?= href="\.\/style\.css")/g, '');
            fs.writeFileSync(distIndexHtml, builtHtml, 'utf-8');
          }

          for (const fileName of ['index.html', 'script.js', 'style.css']) {
            const srcFile = path.resolve(distDir, fileName);
            const destFile = path.resolve(rootDir, fileName);
            if (fs.existsSync(srcFile)) {
              fs.copyFileSync(srcFile, destFile);
            }
          }

          const distBundledAssets = path.resolve(distDir, 'assets');
          const rootBundledAssets = path.resolve(rootDir, 'assets');
          if (fs.existsSync(distBundledAssets)) {
            fs.cpSync(distBundledAssets, rootBundledAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      cssCodeSplit: false,
      rollupOptions: {
        input: path.resolve(__dirname, 'app.html'),
        output: {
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
