import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const INITIAL_JS_MAX_GZIP_BYTES = 150 * 1024;
const CSS_MAX_GZIP_BYTES = 25 * 1024;
const FALLBACK_IMAGE_MAX_BYTES = 80 * 1024;

const distDir = path.resolve(process.cwd(), 'apps/web/dist');
const assetsDir = path.join(distDir, 'assets');
const indexHtmlPath = path.join(distDir, 'index.html');
const fallbackDir = path.resolve(process.cwd(), 'apps/web/public/images/fallback');

if (!fs.existsSync(distDir) || !fs.existsSync(assetsDir) || !fs.existsSync(indexHtmlPath)) {
  console.error(`Missing web build assets directory or index.html: ${distDir}`);
  process.exit(1);
}

const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');

const cssFiles = fs.readdirSync(assetsDir).filter((file) => file.endsWith('.css'));
const hasAtProperty = cssFiles.some((file) =>
  fs.readFileSync(path.join(assetsDir, file), 'utf8').includes('@property'),
);

if (hasAtProperty) {
  if (!indexHtml.includes('browser-check.js') || !indexHtml.includes('browser-notice')) {
    console.error('Built CSS uses @property, but unsupported-browser detector is missing.');
    process.exit(1);
  }
}

function gzipSize(filePath) {
  const buf = fs.readFileSync(filePath);
  return zlib.gzipSync(buf, { level: 9 }).length;
}

function extractEntryAssets(html) {
  const jsMatches = [...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)].map(
    (m) => m[1],
  );
  const cssMatches = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map(
    (m) => m[1],
  );
  return { jsMatches, cssMatches };
}

const { jsMatches, cssMatches } = extractEntryAssets(indexHtml);

if (jsMatches.length === 0) {
  console.error('No module entry JS script found in apps/web/dist/index.html');
  process.exit(1);
}

let initialJsGzip = 0;
for (const assetUrl of jsMatches) {
  const rel = assetUrl.replace(/^\//, '');
  const fullPath = path.join(distDir, rel);
  if (!fs.existsSync(fullPath)) {
    console.error(`Missing referenced entry script: ${fullPath}`);
    process.exit(1);
  }
  initialJsGzip += gzipSize(fullPath);
}

let cssGzip = 0;
const targetCssFiles =
  cssMatches.length > 0
    ? cssMatches.map((u) => u.replace(/^\//, ''))
    : cssFiles.map((f) => `assets/${f}`);
for (const rel of targetCssFiles) {
  const fullPath = path.join(distDir, rel);
  if (!fs.existsSync(fullPath)) {
    console.error(`Missing referenced stylesheet: ${fullPath}`);
    process.exit(1);
  }
  cssGzip += gzipSize(fullPath);
}

const fallbackFiles = fs.existsSync(fallbackDir)
  ? fs.readdirSync(fallbackDir).filter((file) => file.endsWith('.webp'))
  : [];

if (fallbackFiles.length < 6) {
  console.error(
    `Expected 6 category fallback WebP images in ${fallbackDir}, found ${fallbackFiles.length}`,
  );
  process.exit(1);
}

const oversizedFallback = [];
let maxFallbackBytes = 0;
for (const file of fallbackFiles) {
  const size = fs.statSync(path.join(fallbackDir, file)).size;
  if (size > maxFallbackBytes) maxFallbackBytes = size;
  if (size > FALLBACK_IMAGE_MAX_BYTES) {
    oversizedFallback.push(`${file} (${(size / 1024).toFixed(2)} KB)`);
  }
}

const failures = [];
if (initialJsGzip > INITIAL_JS_MAX_GZIP_BYTES) {
  failures.push(`Initial JS gzip ${(initialJsGzip / 1024).toFixed(2)} KB exceeds 150.00 KB budget`);
}
if (cssGzip > CSS_MAX_GZIP_BYTES) {
  failures.push(`CSS gzip ${(cssGzip / 1024).toFixed(2)} KB exceeds 25.00 KB budget`);
}
if (oversizedFallback.length > 0) {
  failures.push(`Fallback images exceed 80 KB: ${oversizedFallback.join(', ')}`);
}

if (failures.length > 0) {
  console.error(`Bundle budget check failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}

console.log(
  `Bundle budgets passed: initial JS ${(initialJsGzip / 1024).toFixed(2)} KB gzip (<= 150 KB), ` +
    `CSS ${(cssGzip / 1024).toFixed(2)} KB gzip (<= 25 KB), ` +
    `max fallback ${(maxFallbackBytes / 1024).toFixed(2)} KB (<= 80 KB), ` +
    `@property=${hasAtProperty} (detector verified).`,
);
