// skill-kit check [--no-pack]
import { checkRepo } from '../src/check-repo.mjs';

export async function main(args = [], { cwd = process.cwd() } = {}) {
  const r = checkRepo({ root: cwd, pack: !args.includes('--no-pack') });
  return r.ok ? 0 : 1;
}
