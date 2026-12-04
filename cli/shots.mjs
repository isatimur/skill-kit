// skill-kit shots [outDir]
import { shootSite } from '../src/shoot-site.mjs';

export async function main(args = [], { cwd = process.cwd() } = {}) {
  const r = await shootSite({ root: cwd, out: args[0] });
  return r.ok ? 0 : 1;
}
