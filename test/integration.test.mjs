// Needs a real Chromium through Playwright. Skipped when Playwright is not found.
// Point PLAYWRIGHT_PATH at an install to run it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { hasPlaywright } from '../src/playwright.mjs';
import { printCheck, shootSite, renderOg } from '../src/index.mjs';
import { makeRepo, quiet } from './helpers.mjs';

const skip = hasPlaywright() ? false : 'Playwright not found (set PLAYWRIGHT_PATH)';

const doc = (body, { fit = 'ok', scale } = {}) =>
  `<!doctype html><html data-fit="${fit}"><head><style>@page{size:A4;margin:0} body{margin:0} .p{height:100vh} .p+.p{break-before:page}</style></head><body>${body.replace('SCALE', scale ?? '')}</body></html>`;

test('printCheck: passes, and reports each kind of failure', { skip }, async () => {
  const root = makeRepo();
  const one = '<div class="p" data-scale="0.9">one</div>';
  const two = '<div class="p">one</div><div class="p">two</div>';
  const r = await printCheck({
    root,
    log: quiet,
    minScale: 0.7,
    cases: [
      { name: 'good', html: doc(one), pages: 1 },
      { name: 'two-pages', html: doc(two), pages: 2 },
      { name: 'wrong-count', html: doc(two), pages: 1 },
      { name: 'shrunk', html: doc('<div class="p" data-scale="0.4">x</div>'), pages: 1 },
      { name: 'fit-bad', html: doc(one, { fit: 'overflow' }), pages: 1 },
      { name: 'pages-from-page', html: doc(two), pages: (page) => page.evaluate(() => document.querySelectorAll('.p').length) },
      { name: 'measure-ok', html: doc(one), pages: 1 },
      { name: 'measure-bad', html: doc(one), pages: 1 },
    ],
    measure: async (page, c, { pdf, pages }) => {
      assert.ok(pdf.length > 100 && pages >= 1);
      if (c.name === 'measure-ok') return { ok: true, note: 'extra ok' };
      if (c.name === 'measure-bad') return { ok: false, note: 'balloon leaves panel' };
    },
  });
  const byName = Object.fromEntries(r.lines.map((l) => [l.split(':')[0].slice(5), l]));
  assert.equal(r.total, 8);
  assert.equal(r.failures, 4, r.lines.join('\n'));
  assert.equal(r.ok, false);
  assert.match(byName.good, /^ok /);
  assert.match(byName['two-pages'], /^ok /);
  assert.match(byName['wrong-count'], /^FAIL .*2 pages, expected 1/);
  assert.match(byName.shrunk, /^FAIL .*text scale 0\.4 is below 0\.7/);
  assert.match(byName['fit-bad'], /^FAIL .*fit=overflow/);
  assert.match(byName['pages-from-page'], /^ok /);
  assert.match(byName['measure-ok'], /^ok .*extra ok/);
  assert.match(byName['measure-bad'], /^FAIL .*balloon leaves panel/);
  assert.ok(existsSync(path.join(root, '.cache', 'print-check', 'good.pdf')));
  assert.match(r.lines.at(-1), /^4 of 8 layouts failed/);
});

test('printCheck: all good gives ok and a summary line', { skip }, async () => {
  const r = await printCheck({ root: makeRepo(), log: quiet, cases: (function* () { yield { name: 'a', html: doc('<div class="p"></div>'), pages: 1 }; })() });
  assert.equal(r.ok, true);
  assert.match(r.lines.at(-1), /^all 1 layouts print/);
});

test('printCheck: duplicate case names are an error', { skip }, async () => {
  const c = { name: 'same', html: doc('<div class="p"></div>'), pages: 1 };
  await assert.rejects(printCheck({ root: makeRepo(), log: quiet, cases: [c, c] }), /two cases are named "same"/);
});

test('shootSite: shoots six pages of the fixture site and passes', { skip }, async () => {
  const root = makeRepo();
  const r = await shootSite({ root, log: quiet });
  assert.equal(r.total, 6, r.lines.join('\n'));
  assert.equal(r.ok, true, r.lines.join('\n'));
  for (const f of ['site-1440', 'site-768', 'site-390', '404-1440', '404-768', '404-390']) {
    assert.ok(existsSync(path.join(root, '.cache', 'site-shots', `${f}.png`)), f);
  }
  assert.match(r.lines[3], /^ok .*404-1440\.png status=404/);
});

test('shootSite: horizontal scroll and a broken image fail', { skip }, async () => {
  const root = makeRepo();
  const index = path.join(root, 'site', 'index.html');
  writeFileSync(index, readFileSync(index, 'utf8').replace('</body>', '<div style="width:3000px">wide</div><img src="missing.png" alt="x"></body>'));
  const r = await shootSite({ root, log: quiet });
  assert.equal(r.ok, false);
  assert.match(r.lines[0], /^FAIL .*overflow=\d+px broken=missing\.png/);
  assert.match(r.lines[3], /^ok /);
});

test('shootSite: a missing site folder throws', { skip }, async () => {
  const root = makeRepo();
  await assert.rejects(shootSite({ root, site: 'nope', log: quiet }), /index\.html not found/);
});

test('renderOg: writes og.png (1280x640) and the three icons', { skip }, async () => {
  const root = makeRepo();
  const r = await renderOg({ root, log: quiet });
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.equal(r.total, 4);
  const size = (f) => {
    const b = readFileSync(path.join(root, f));
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  assert.deepEqual(size('site/og.png'), [1280, 640]);
  assert.deepEqual(size('site/favicon-32.png'), [32, 32]);
  assert.deepEqual(size('site/apple-touch-icon.png'), [180, 180]);
  assert.deepEqual(size('.claude-plugin/icon.png'), [512, 512]);
});
