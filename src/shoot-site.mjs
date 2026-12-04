// Full-page screenshots of the website at 1440, 768 and 390 px wide, plus the 404 page.
// Serves site/ under /<name>/ as GitHub Pages does. Fails when a page scrolls
// sideways, shows a broken image, or answers the wrong status.
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { launchSession, waitForImages } from './browser.mjs';
import { reporter, result } from './result.mjs';
import { startSiteServer } from './server.mjs';

export const SIZES = [
  ['1440', { width: 1440, height: 900 }],
  ['768', { width: 768, height: 1024 }],
  ['390', { width: 390, height: 844 }],
];
const PAGES = [['site', ''], ['404', 'no-such-page']];

/**
 * @param {object} [opts]
 * @param {string} [opts.root=process.cwd()]  the product repo; its package.json names the product.
 * @param {string} [opts.name]  override the product name.
 * @param {string} [opts.out='.cache/site-shots']
 * @param {string} [opts.site='site']
 * @param {(line: string) => void} [opts.log]
 * @param {object} [opts.chromium]  injected browser launcher (tests).
 * @returns {Promise<{ok, failures, total, lines}>}
 * @throws when package.json has no name, site/ is missing, or Playwright is not found.
 */
export async function shootSite({ root = process.cwd(), name, out, site = 'site', log = console.log, chromium } = {}) {
  const productName = name ?? JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).name;
  if (!productName) throw new Error('shootSite: package.json has no "name"');
  const siteDir = path.resolve(root, site);
  try {
    readFileSync(path.join(siteDir, 'index.html'));
  } catch {
    throw new Error(`shootSite: ${path.join(siteDir, 'index.html')} not found`);
  }
  const outDir = path.resolve(root, out ?? path.join('.cache', 'site-shots'));
  mkdirSync(outDir, { recursive: true });
  const { say, lines } = reporter(log);
  const server = await startSiteServer({ siteDir, base: `/${productName}/` });
  let session = null;
  let failures = 0;
  let total = 0;
  try {
    session = await launchSession(chromium);
    for (const [prefix, url] of PAGES) {
      for (const [size, viewport] of SIZES) {
        const shot = path.join(outDir, `${prefix}-${size}.png`);
        const info = await session.attempt((s) => shootOne(s, server.url + url, viewport, shot));
        const want = url ? 404 : 200;
        const bad = info.overflow > 0 || info.broken.length > 0 || info.status !== want;
        total++;
        if (bad) failures++;
        say(`${bad ? 'FAIL' : 'ok  '} ${path.relative(process.cwd(), shot)} status=${info.status}${info.status === want ? '' : ` (want ${want})`} overflow=${info.overflow}px${info.broken.length ? ` broken=${info.broken.join(',')}` : ''}`);
      }
    }
  } finally {
    await session?.close();
    await server.close();
  }
  return result({ failures, total, lines });
}

async function shootOne(session, url, viewport, shot) {
  const page = await session.newPage({ viewport, deviceScaleFactor: 1 });
  try {
    const res = await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => document.querySelectorAll('img[loading=lazy]').forEach((i) => { i.loading = 'eager'; }));
    await page.waitForLoadState('networkidle');
    // Switching loading to eager does not wait for the images; wait until each one is done.
    await waitForImages(page);
    const info = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      broken: [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src')),
    }));
    await page.screenshot({ path: shot, fullPage: true });
    return { ...info, status: res?.status() ?? 0 };
  } finally {
    await page.close().catch(() => {});
  }
}
