import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const WEB_ROOT = path.resolve(import.meta.dirname, '..');
const INDEX_HTML_PATH = path.join(WEB_ROOT, 'index.html');
const BROWSER_CHECK_PATH = path.join(WEB_ROOT, 'public/browser-check.js');

function runBrowserCheck(hasRegisterProperty: boolean) {
  const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const script = fs.readFileSync(BROWSER_CHECK_PATH, 'utf8');
  document.documentElement.innerHTML = html;
  const cssGlobal = hasRegisterProperty ? { registerProperty: () => undefined } : {};

  vm.runInNewContext(script, {
    document,
    CSS: cssGlobal,
  });

  return document.getElementById('browser-notice');
}

describe('browser support detector', () => {
  it('detector shows notice when CSS.registerProperty is missing', () => {
    const noticeUnsupported = runBrowserCheck(false);
    expect(noticeUnsupported).not.toBeNull();
    expect(noticeUnsupported?.hidden).toBe(false);
    expect(noticeUnsupported?.textContent).toMatch(/Your browser is out of date/i);

    const noticeSupported = runBrowserCheck(true);
    expect(noticeSupported).not.toBeNull();
    expect(noticeSupported?.hidden).toBe(true);
  });
});
