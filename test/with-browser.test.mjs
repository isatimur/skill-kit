import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { toUrl, withBrowser } from '../src/browser.mjs';
import { hasPlaywright } from '../src/playwright.mjs';
import { withBrowser as exported } from '../src/index.mjs';

const CRASH = new Error('page.goto: Target page, context or browser has been closed');

function fakeChromium(seen = {}) {
  const state = { launches: 0, closes: 0, pageCloses: 0 };
  return {
    state,
    async launch() {
      state.launches++;
      return {
        newPage: async (opts) => { seen.opts = opts; return { close: async () => { state.pageCloses++; } }; },
        close: async () => { state.closes++; },
      };
    },
  };
}

test('withBrowser is part of the public interface', () => {
  assert.equal(exported, withBrowser);
});

test('toUrl keeps URLs and turns paths into file URLs', () => {
  assert.equal(toUrl('http://127.0.0.1:1/x'), 'http://127.0.0.1:1/x');
  assert.match(toUrl('site/a.html'), /^file:\/\/\/.*\/site\/a\.html$/);
});

test('hands over a page and open(), returns the result, closes page and browser', async () => {
  const chromium = fakeChromium();
  const value = await withBrowser(async ({ page, open }) => {
    assert.ok(page);
    assert.equal(typeof open, 'function');
    return 42;
  }, { chromium });
  assert.equal(value, 42);
  assert.deepEqual(chromium.state, { launches: 1, closes: 1, pageCloses: 1 });
});

test('passes page options to the new page', async () => {
  const seen = {};
  await withBrowser(async () => {}, { chromium: fakeChromium(seen), viewport: { width: 900, height: 1000 }, deviceScaleFactor: 2 });
  assert.deepEqual(seen.opts, { viewport: { width: 900, height: 1000 }, deviceScaleFactor: 2 });
});

test('retries ONCE after a browser crash, on a new browser', async () => {
  const chromium = fakeChromium();
  let calls = 0;
  const value = await withBrowser(async () => { if (++calls === 1) throw CRASH; return 'ok'; }, { chromium });
  assert.equal(value, 'ok');
  assert.equal(calls, 2);
  assert.equal(chromium.state.launches, 2);
  assert.equal(chromium.state.closes, 2);
});

test('other errors pass through and the browser still closes', async () => {
  const chromium = fakeChromium();
  let calls = 0;
  await assert.rejects(withBrowser(async () => { calls++; throw new Error('boom'); }, { chromium }), /boom/);
  assert.equal(calls, 1);
  assert.deepEqual(chromium.state, { launches: 1, closes: 1, pageCloses: 1 });
});

test('open() loads a file path and waits for the fit script (real Chromium)', { skip: hasPlaywright() ? false : 'Playwright not found (set PLAYWRIGHT_PATH)' }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'skill-kit-open-'));
  const file = path.join(dir, 'card.html');
  writeFileSync(
    file,
    '<!doctype html><html data-fit="pending"><body><p class="card">hi</p><script>setTimeout(() => { document.documentElement.dataset.fit = "ok"; }, 150)</script></body></html>',
  );
  const fit = await withBrowser(async ({ page, open }) => {
    await open(file);
    return page.evaluate(() => document.documentElement.dataset.fit);
  }, { viewport: { width: 400, height: 300 }, deviceScaleFactor: 2 });
  assert.equal(fit, 'ok');
});
