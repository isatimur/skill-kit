// Render the social preview and every icon:
//   site/og.png               1280x640, from scripts/og/og.html (uses site/shots/*.jpg)
//   site/favicon-32.png       32x32, from site/favicon.svg
//   site/apple-touch-icon.png 180x180, favicon on a solid background
//   .claude-plugin/icon.png   512x512, favicon on a solid background (plugin listing icon)
// Look at og.png with your own eyes afterwards.
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchSession } from './browser.mjs';
import { reporter, result } from './result.mjs';

const ICONS = [
  [32, 'site/favicon-32.png', 0, false],
  [180, 'site/apple-touch-icon.png', 24, true],
  [512, '.claude-plugin/icon.png', 64, true],
];

const DEFAULT_ICON_BG = '#fbfbfa';

/** The icon background a product sets in package.json: { "skill-kit": { "iconBg": "#ffd62e" } }. */
function productIconBg(root) {
  try {
    return JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))['skill-kit']?.iconBg ?? DEFAULT_ICON_BG;
  } catch {
    return DEFAULT_ICON_BG;
  }
}

/**
 * @param {object} [opts]
 * @param {string} [opts.root=process.cwd()]
 * @param {string} [opts.iconBg]  background of the two opaque icons. Default: package.json "skill-kit".iconBg, else '#fbfbfa'.
 * @returns {Promise<{ok, failures, total, lines}>}
 * @throws when scripts/og/og.html or site/favicon.svg is missing, or Playwright is not found.
 *         Broken images in og.html are a failure in the result; og.png is then not written.
 */
export async function renderOg({ root = process.cwd(), iconBg, log = console.log, chromium } = {}) {
  iconBg ??= productIconBg(root);
  const ogHtml = path.join(root, 'scripts', 'og', 'og.html');
  const svg = readFileSync(path.join(root, 'site', 'favicon.svg'), 'utf8');
  readFileSync(ogHtml);
  const { say, lines } = reporter(log);
  const session = await launchSession(chromium);
  let failures = 0;
  const total = 1 + ICONS.length;
  try {
    const broken = await session.attempt(async (s) => {
      const og = await s.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
      try {
        await og.goto(pathToFileURL(ogHtml).href, { waitUntil: 'networkidle' });
        await og.evaluate(() => document.fonts.ready);
        const bad = await og.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src')));
        if (!bad.length) await og.screenshot({ path: path.join(root, 'site', 'og.png') });
        return bad;
      } finally {
        await og.close().catch(() => {});
      }
    });
    if (broken.length) {
      failures++;
      say(`FAIL site/og.png: images did not load: ${broken.join(', ')}. Build the site first.`);
    } else {
      say('ok   site/og.png 1280x640');
    }
    for (const [size, file, pad, solid] of ICONS) {
      await session.attempt(async (s) => {
        const page = await s.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
        try {
          const inner = size - 2 * pad;
          await page.setContent(
            `<html><body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${solid ? iconBg : 'transparent'}">` +
              svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `) +
              '</body></html>',
          );
          mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
          await page.screenshot({ path: path.join(root, file), omitBackground: !solid });
        } finally {
          await page.close().catch(() => {});
        }
      });
      say(`ok   ${file} ${size}x${size}`);
    }
  } finally {
    await session.close();
  }
  return result({ failures, total, lines });
}
