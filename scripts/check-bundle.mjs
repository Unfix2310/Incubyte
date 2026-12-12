import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'apps/web/dist');

if (!fs.existsSync(distDir)) {
  console.error(`Missing web build directory: ${distDir}`);
  process.exit(1);
}

// Budget enforcement (BR-perf: initial JS <= 150 KB gzip, CSS <= 25 KB gzip) is completed in S12.
console.log('Bundle check stub: apps/web/dist present.');
