// Prove the print layout. Each case is a rendered HTML document. The kit opens it,
// prints it to PDF in Chromium, and requires the expected page count, a fit script
// that says "ok", and text that was not shrunk below minScale. A product adds its
// own geometry checks through `measure`.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchSession, openDocument } from './browser.mjs';
import { countPdfPages } from './pdf.mjs';
import { reporter, result } from './result.mjs';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const safeName = (name) => String(name).replace(/[^\w.-]+/g, '_');

/** Runs in the page: the fit state and the smallest text scale. scale is null when the page reports none. */
function readFit() {
  const d = document.documentElement.dataset;
  const scales = [...document.querySelectorAll('[data-scale]')].map((el) => Number(el.dataset.scale));
  if (d.minScale !== undefined) scales.push(Number(d.minScale));
  return { fit: d.fit, scale: scales.length ? Math.min(...scales) : null };
}

function validateCase(c, index) {
  const where = `case #${index + 1}${c?.name ? ` (${c.name})` : ''}`;
  if (!c || typeof c !== 'object') throw new TypeError(`printCheck: ${where} is not an object`);
  if (!c.name || typeof c.name !== 'string') throw new TypeError(`printCheck: ${where} needs a string "name"`);
  if (typeof c.html !== 'string' || !c.html) throw new TypeError(`printCheck: ${where} needs an "html" string`);
  if (!(Number.isInteger(c.pages) && c.pages > 0) && typeof c.pages !== 'function') {
    throw new TypeError(`printCheck: ${where} needs "pages": a positive integer, or a function (page, case) returning one`);
  }
}

/**
 * @param {object} opts
 * @param {Iterable|AsyncIterable} opts.cases  { name, html, pages } per document. `pages` is a number, or (page, case) => number read from the loaded document.
 * @param {(page, c, ctx: {pdf: Buffer, pages: number}) => ({ok:boolean, note?:string}|void)} [opts.measure]  extra checks; the page is still in print media.
 * @param {number} [opts.minScale=0.7]  smallest text scale the fit script may reach.
 * @param {string} [opts.outDir='.cache/print-check']  where the .html and .pdf files go.
 * @param {string} [opts.root=process.cwd()]
 * @param {(line: string) => void} [opts.log=console.log]
 * @param {object} [opts.chromium]  injected browser launcher (tests).
 * @returns {Promise<{ok, failures, total, lines}>}
 * @throws on a bad case, no cases, duplicate names, or no Playwright. A failing layout is a result, not a throw.
 */
export async function printCheck({ cases, measure, minScale = 0.7, outDir, root = process.cwd(), log = console.log, chromium } = {}) {
  if (!cases || !(Symbol.iterator in Object(cases) || Symbol.asyncIterator in Object(cases))) {
    throw new TypeError('printCheck: "cases" must be an iterable of { name, html, pages }');
  }
  const out = path.resolve(root, outDir ?? path.join('.cache', 'print-check'));
  const { say, lines } = reporter(log);
  const seen = new Set();
  let session = null;
  let failures = 0;
  let total = 0;
  try {
    let index = 0;
    for await (const c of cases) {
      validateCase(c, index++);
      const base = safeName(c.name);
      if (seen.has(base)) throw new Error(`printCheck: two cases are named "${c.name}"`);
      seen.add(base);
      if (!session) {
        mkdirSync(out, { recursive: true });
        session = await launchSession(chromium);
      }
      const htmlFile = path.join(out, `${base}.html`);
      writeFileSync(htmlFile, c.html);
      let outcome;
      try {
        outcome = await session.attempt((s) => checkOne(s, c, htmlFile, path.join(out, `${base}.pdf`), { measure, minScale }));
      } catch (error) {
        outcome = { reasons: [`error: ${String(error?.message ?? error).split('\n')[0]}`], head: '' };
      }
      total++;
      const ok = outcome.reasons.length === 0;
      if (!ok) failures++;
      say(`${ok ? 'ok  ' : 'FAIL'} ${c.name}: ${outcome.head}${outcome.note ? `${outcome.head ? ', ' : ''}${outcome.note}` : ''}${ok ? '' : ` -- ${outcome.reasons.join('; ')}`}`);
    }
  } finally {
    await session?.close();
  }
  if (!total) throw new Error('printCheck: no cases to check');
  say(failures ? `${failures} of ${total} layouts failed` : `all ${total} layouts print on the expected pages at a readable size (PDFs in ${path.relative(root, out) || out})`);
  return result({ failures, total, lines });
}

async function checkOne(session, c, htmlFile, pdfFile, { measure, minScale }) {
  const page = await session.page();
  await openDocument(page, pathToFileURL(htmlFile).href);
  await page.emulateMedia({ media: 'print' });
  try {
    const expected = typeof c.pages === 'function' ? await c.pages(page, c) : c.pages;
    const { fit, scale } = await page.evaluate(readFit);
    const pdf = await page.pdf({ path: pdfFile, preferCSSPageSize: true, printBackground: true });
    const pages = countPdfPages(pdf);
    const reasons = [];
    if (pages !== expected) reasons.push(`${plural(pages, 'page')}, expected ${expected}`);
    if (fit !== undefined && fit !== 'ok') reasons.push(`fit=${fit}`);
    if (scale !== null && !(scale >= minScale)) reasons.push(`text scale ${scale} is below ${minScale}`);
    let note = '';
    if (measure) {
      const r = (await measure(page, c, { pdf, pages })) ?? { ok: true };
      note = r.note ?? '';
      if (r.ok === false) reasons.push(r.note || 'measure failed');
    }
    const head = `${pages} of ${expected} page${expected === 1 ? '' : 's'}, fit=${fit ?? 'n/a'}, scale=${scale ?? 'n/a'}`;
    return { reasons, head, note: reasons.length ? '' : note };
  } finally {
    await page.emulateMedia({ media: 'screen' }).catch(() => {});
  }
}
