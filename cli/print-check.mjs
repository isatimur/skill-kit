// skill-kit print-check [outDir]
// Loads the product's scripts/print-cases.mjs, which exports:
//   cases    an array, an (async) iterable, or a function returning one
//   measure  optional (page, case, { pdf, pages }) => ({ ok, note })
//   minScale optional number
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { printCheck } from '../src/print-check.mjs';

export async function main(args = [], { cwd = process.cwd() } = {}) {
  const file = path.join(cwd, 'scripts', 'print-cases.mjs');
  if (!existsSync(file)) throw new Error(`${file} not found. Write it: export const cases (and optionally measure). See the skill-kit README.`);
  const mod = await import(pathToFileURL(file).href);
  if (!mod.cases) throw new Error(`${file} must export "cases"`);
  const cases = typeof mod.cases === 'function' ? await mod.cases() : mod.cases;
  const r = await printCheck({ cases, measure: mod.measure, minScale: mod.minScale, outDir: args[0], root: cwd });
  return r.ok ? 0 : 1;
}
