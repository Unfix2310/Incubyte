import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'apps/web/dist');
const assetsDir = path.join(distDir, 'assets');

if (!fs.existsSync(distDir) || !fs.existsSync(assetsDir)) {
  console.error(`Missing web build assets directory: ${assetsDir}`);
  process.exit(1);
}

const cssFiles = fs.readdirSync(assetsDir).filter((file) => file.endsWith('.css'));
const hasAtProperty = cssFiles.some((file) =>
  fs.readFileSync(path.join(assetsDir, file), 'utf8').includes('@property'),
);

if (hasAtProperty) {
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  if (!indexHtml.includes('browser-check.js') || !indexHtml.includes('browser-notice')) {
    console.error('Built CSS uses @property, but unsupported-browser detector is missing.');
    process.exit(1);
  }
}

// Size budget enforcement (BR-perf: initial JS <= 150 KB gzip, CSS <= 25 KB gzip) is completed in S12.
console.log(`Bundle check stub: @property=${hasAtProperty}, detector verified.`);
