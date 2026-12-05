// Browser lifecycle. One browser per run. When it crashes under load
// ("Target page, context or browser has been closed"), start a new one and
// run the failed task once more.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPlaywright } from './playwright.mjs';

const CRASH = /Target page, context or browser has been closed|browser has been closed|Browser closed|Target closed|browser has disconnected/i;

export function isBrowserCrash(error) {
  return CRASH.test(String(error?.message ?? error));
}

/**
 * @param {{ launch: Function }} [chromium] injected in tests; default is Playwright's.
 */
export async function launchSession(chromium = loadPlaywright().chromium) {
  let browser = await chromium.launch();
  let page = null;
  const session = {
    /** The shared page. */
    async page() {
      page ??= await browser.newPage();
      return page;
    },
    /** A fresh page with its own viewport. The caller closes it. */
    newPage: (opts) => browser.newPage(opts),
    async relaunch() {
      await browser.close().catch(() => {});
      browser = await chromium.launch();
      page = null;
    },
    /** Run task(session). On a browser crash, relaunch and run it ONE more time. */
    async attempt(task) {
      try {
        return await task(session);
      } catch (error) {
        if (!isBrowserCrash(error)) throw error;
        await session.relaunch();
        return task(session);
      }
    },
    async close() {
      await browser.close().catch(() => {});
    },
  };
  return session;
}

/** A URL stays a URL. Anything else is a file path and becomes a file:// URL. */
export function toUrl(target) {
  return /^[a-z][a-z0-9+.-]+:\/\//i.test(target) ? target : pathToFileURL(path.resolve(target)).href;
}

/** Open a URL or file path. Wait until fonts load, images finish and the fit script is done (documentElement.dataset.fit leaves "pending"). */
export async function openDocument(page, target) {
  await page.goto(toUrl(target), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await waitForImages(page);
  await page.waitForFunction(() => document.documentElement.dataset.fit !== 'pending');
}

/** Wait until every image has finished loading. Never throws: broken images are reported by the caller. */
export async function waitForImages(page, timeout = 15000) {
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout }).catch(() => {});
}

/**
 * Run fn with a ready page. The kit finds Playwright, launches Chromium, retries
 * ONCE on a browser crash, and always closes the browser.
 *
 * fn receives { page, open }. open(target) loads a URL or a file path and waits
 * for fonts, images and the fit script. fn may run twice after a crash, so keep it repeatable.
 *
 * @template T
 * @param {(ctx: { page: object, open: (target: string) => Promise<void> }) => Promise<T>} fn
 * @param {{ viewport?: object, deviceScaleFactor?: number, chromium?: object }} [opts]
 * @returns {Promise<T>} what fn returns.
 * @throws when Playwright is not found, or when fn throws.
 */
export async function withBrowser(fn, { chromium, ...pageOptions } = {}) {
  const session = await launchSession(chromium);
  try {
    return await session.attempt(async (s) => {
      const page = await s.newPage(pageOptions);
      try {
        return await fn({ page, open: (target) => openDocument(page, target) });
      } finally {
        await page.close().catch(() => {});
      }
    });
  } finally {
    await session.close();
  }
}
