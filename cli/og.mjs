// skill-kit og
import { renderOg } from '../src/render-og.mjs';

export async function main(_args = [], { cwd = process.cwd() } = {}) {
  const r = await renderOg({ root: cwd });
  return r.ok ? 0 : 1;
}
