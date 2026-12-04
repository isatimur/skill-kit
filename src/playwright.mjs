// Find a Playwright install. Playwright is never a dependency of the kit.
// Order: PLAYWRIGHT_PATH, the product's own node_modules (cwd), the kit's own
// resolve, then global installs next to the running Node.
import { createRequire } from 'node:module';
import path from 'node:path';

export function loadPlaywright({ env = process.env, cwd = process.cwd() } = {}) {
  const here = createRequire(import.meta.url);
  const local = createRequire(path.join(cwd, 'package.json'));
  const globalModules = path.join(path.dirname(path.dirname(process.execPath)), 'lib', 'node_modules');
  const candidates = [
    [local, env.PLAYWRIGHT_PATH],
    [local, 'playwright'],
    [here, 'playwright'],
    [here, path.join(globalModules, 'playwright')],
    [here, path.join(globalModules, '@playwright/cli/node_modules/playwright')],
  ].filter(([, id]) => id);
  for (const [req, id] of candidates) {
    try {
      return req(id);
    } catch {
      /* try the next one */
    }
  }
  throw new Error(
    `Playwright not found (tried: ${[...new Set(candidates.map(([, id]) => id))].join(', ')}).\n` +
      'Install it with: npm i --no-save playwright && npx playwright install chromium\n' +
      'or point PLAYWRIGHT_PATH at an existing install.',
  );
}

/** True when a Playwright install can be found. Tests use it to skip. */
export function hasPlaywright(opts) {
  try {
    loadPlaywright(opts);
    return true;
  } catch {
    return false;
  }
}
