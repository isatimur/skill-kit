import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBrowserCrash, launchSession } from '../src/browser.mjs';
import { printCheck } from '../src/print-check.mjs';

const CRASH = new Error('page.goto: Target page, context or browser has been closed');

function fakeChromium() {
  const state = { launches: 0, closes: 0 };
  return {
    state,
    async launch() {
      state.launches++;
      return { newPage: async () => ({}), close: async () => { state.closes++; } };
    },
  };
}

test('isBrowserCrash recognises the Playwright crash message only', () => {
  assert.equal(isBrowserCrash(CRASH), true);
  assert.equal(isBrowserCrash(new Error('Timeout 30000ms exceeded')), false);
});

test('attempt retries ONCE after a crash, on a new browser', async () => {
  const chromium = fakeChromium();
  const session = await launchSession(chromium);
  let calls = 0;
  const value = await session.attempt(async () => {
    if (++calls === 1) throw CRASH;
    return 'done';
  });
  assert.equal(value, 'done');
  assert.equal(calls, 2);
  assert.equal(chromium.state.launches, 2);
  assert.equal(chromium.state.closes, 1);
});

test('a second crash is not retried again', async () => {
  const session = await launchSession(fakeChromium());
  let calls = 0;
  await assert.rejects(session.attempt(async () => { calls++; throw CRASH; }), /browser has been closed/);
  assert.equal(calls, 2);
});

test('other errors are not retried', async () => {
  const chromium = fakeChromium();
  const session = await launchSession(chromium);
  let calls = 0;
  await assert.rejects(session.attempt(async () => { calls++; throw new Error('boom'); }), /boom/);
  assert.equal(calls, 1);
  assert.equal(chromium.state.launches, 1);
});

test('a crash in one case becomes a FAIL line with the error, not an abort', async () => {
  const chromium = fakeChromium();
  const lines = [];
  // The fake page has no goto(), so every case throws a TypeError: a failure line, then the run continues.
  const r = await printCheck({
    cases: [{ name: 'a', html: '<p>a</p>', pages: 1 }, { name: 'b', html: '<p>b</p>', pages: 1 }],
    outDir: '.cache/test-fake', root: new URL('.', import.meta.url).pathname.replace(/test\/$/, ''), log: (l) => lines.push(l), chromium,
  });
  assert.equal(r.ok, false);
  assert.equal(r.total, 2);
  assert.equal(r.failures, 2);
  assert.match(r.lines[0], /^FAIL a: .*error:/);
  assert.match(r.lines.at(-1), /2 of 2 layouts failed/);
});
