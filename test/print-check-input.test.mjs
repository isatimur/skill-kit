// printCheck input errors. None of these reach a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { printCheck } from '../src/print-check.mjs';

const quiet = { log: () => {} };

test('cases must be an iterable', async () => {
  await assert.rejects(printCheck({ ...quiet }), /"cases" must be an iterable/);
  await assert.rejects(printCheck({ cases: 5, ...quiet }), /"cases" must be an iterable/);
});

test('an empty case list is an error, not a pass', async () => {
  await assert.rejects(printCheck({ cases: [], ...quiet }), /no cases to check/);
});

test('a bad case names what is wrong', async () => {
  await assert.rejects(printCheck({ cases: [{ html: 'x', pages: 1 }], ...quiet }), /case #1 needs a string "name"/);
  await assert.rejects(printCheck({ cases: [{ name: 'a', pages: 1 }], ...quiet }), /case #1 \(a\) needs an "html" string/);
  await assert.rejects(printCheck({ cases: [{ name: 'a', html: 'x', pages: 0 }], ...quiet }), /needs "pages"/);
  await assert.rejects(printCheck({ cases: [{ name: 'a', html: 'x', pages: 1.5 }], ...quiet }), /needs "pages"/);
});

test('an async iterable is accepted as cases', async () => {
  async function* none() {}
  await assert.rejects(printCheck({ cases: none(), ...quiet }), /no cases to check/);
});
