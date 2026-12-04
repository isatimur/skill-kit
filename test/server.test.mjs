import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { FIXTURE } from './helpers.mjs';
import { resolveSitePath, startSiteServer } from '../src/server.mjs';

const site = path.join(FIXTURE, 'site');
const base = '/demo-skill/';

test('the mount point root serves index.html', () => {
  assert.equal(resolveSitePath(site, base, '/demo-skill/'), path.join(site, 'index.html'));
});

test('a file under the mount point resolves; encoded names decode', () => {
  assert.equal(resolveSitePath(site, base, '/demo-skill/style.css'), path.join(site, 'style.css'));
  assert.equal(resolveSitePath(site, base, '/demo-skill/%73tyle.css'), path.join(site, 'style.css'));
});

test('paths outside the mount point are not found', () => {
  assert.equal(resolveSitePath(site, base, '/'), null);
  assert.equal(resolveSitePath(site, base, '/style.css'), null);
  assert.equal(resolveSitePath(site, base, '/demo-skill'), null);
});

test('missing files and directories are not found', () => {
  assert.equal(resolveSitePath(site, base, '/demo-skill/no-such-page'), null);
  assert.equal(resolveSitePath(site, base, '/demo-skill/nothing/'), null);
});

test('traversal never escapes the site folder', () => {
  assert.equal(resolveSitePath(site, base, '/demo-skill/../package.json'), null);
  assert.equal(resolveSitePath(site, base, '/demo-skill/%2e%2e/package.json'), null);
  assert.equal(resolveSitePath(site, base, '/demo-skill/..%2fpackage.json'), null);
  assert.equal(resolveSitePath(site, base, '/demo-skill/%00'), null);
  assert.equal(resolveSitePath(site, base, '/demo-skill/%E0%A4%A'), null);
});

test('the server answers 200 for pages and 404 with 404.html for the rest', async () => {
  const server = await startSiteServer({ siteDir: site, base });
  try {
    const ok = await fetch(server.url);
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('content-type'), /text\/html/);
    const missing = await fetch(`${server.url}no-such-page`);
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /Not found/);
    assert.equal((await fetch(new URL('/', server.url))).status, 404);
  } finally {
    await server.close();
  }
});
