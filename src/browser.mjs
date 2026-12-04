// Browser lifecycle. One browser per run. When it crashes under load
// ("Target page, context or browser has been closed"), start a new one and
// run the failed task once more.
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

/** Wait until fonts load and the fit script is done (documentElement.dataset.fit leaves "pending"). */
export async function openDocument(page, url) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.documentElement.dataset.fit !== 'pending');
}

/** Wait until every image has finished loading. Never throws: broken images are reported by the caller. */
export async function waitForImages(page, timeout = 15000) {
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout }).catch(() => {});
}
