import fs from 'fs';
import path from 'path';

/**
 * Ensures dist/index.html loads ./script.js as a classic deferred script (IIFE)
 * and syncs index.html, script.js, style.css, and assets/ into the project root
 * so static hosting (GitHub Pages root upload or direct file:// open) always works.
 */
export function normalizeBuiltIndexHtml(distDir) {
  const distAppHtml = path.resolve(distDir, 'app.html');
  const distIndexHtml = path.resolve(distDir, 'index.html');

  if (fs.existsSync(distAppHtml)) {
    fs.renameSync(distAppHtml, distIndexHtml);
  }
  if (!fs.existsSync(distIndexHtml)) {
    return false;
  }

  let builtHtml = fs.readFileSync(distIndexHtml, 'utf-8');
  builtHtml = builtHtml
    .replace(/<script\s+type="module"\s+crossorigin\s+src="\.\/script\.js"><\/script>/g, '<script defer src="./script.js"></script>')
    .replace(/<script\s+type="module"\s+src="\.\/script\.js"><\/script>/g, '<script defer src="./script.js"></script>')
    .replace(/ crossorigin(?= src="\.\/script\.js")/g, '')
    .replace(/ crossorigin(?= href="\.\/style\.css")/g, '');

  // Ensure classic script tag sits at end of <body> if Vite hoisted or stripped defer
  if (!builtHtml.includes('./script.js')) {
    builtHtml = builtHtml.replace('</body>', '  <script defer src="./script.js"></script>\n  </body>');
  }
  if (!builtHtml.includes('./style.css') && fs.existsSync(path.resolve(distDir, 'style.css'))) {
    builtHtml = builtHtml.replace('</head>', '  <link rel="stylesheet" href="./style.css">\n  </head>');
  }

  fs.writeFileSync(distIndexHtml, builtHtml, 'utf-8');
  return true;
}

export function copyFileIfDifferent(srcFile, destFile) {
  if (!fs.existsSync(srcFile)) return false;
  const srcBuf = fs.readFileSync(srcFile);
  if (fs.existsSync(destFile)) {
    const destBuf = fs.readFileSync(destFile);
    if (srcBuf.length === destBuf.length && srcBuf.equals(destBuf)) {
      return false;
    }
  }
  fs.writeFileSync(destFile, srcBuf);
  return true;
}

export function syncRootStaticFiles(rootDir) {
  const distDir = path.resolve(rootDir, 'dist');
  if (!fs.existsSync(distDir)) return { synced: [] };

  const srcAssets = path.resolve(rootDir, 'src/assets');
  const distSrcAssets = path.resolve(distDir, 'src/assets');
  if (fs.existsSync(srcAssets)) {
    fs.cpSync(srcAssets, distSrcAssets, { recursive: true, force: true });
  }

  normalizeBuiltIndexHtml(distDir);

  const synced = [];
  for (const fileName of ['index.html', 'script.js', 'style.css']) {
    const srcFile = path.resolve(distDir, fileName);
    const destFile = path.resolve(rootDir, fileName);
    if (fileName === 'index.html' && fs.existsSync(srcFile)) {
      const content = fs.readFileSync(srcFile, 'utf-8');
      // Only sync a real built static HTML pointing to ./script.js
      if (!content.includes('./script.js')) {
        continue;
      }
    }
    if (copyFileIfDifferent(srcFile, destFile)) {
      synced.push(fileName);
    }
  }

  const distBundledAssets = path.resolve(distDir, 'assets');
  const rootBundledAssets = path.resolve(rootDir, 'assets');
  if (fs.existsSync(distBundledAssets)) {
    fs.cpSync(distBundledAssets, rootBundledAssets, { recursive: true, force: true });
    synced.push('assets/');
  }

  return { synced };
}
