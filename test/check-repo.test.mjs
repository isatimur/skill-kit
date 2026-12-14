import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkRepo } from '../src/check-repo.mjs';
import { makeRepo, quiet } from './helpers.mjs';

const run = (root, opts = {}) => checkRepo({ root, log: quiet, ...opts });
const edit = (root, file, fn) => {
  const p = path.join(root, file);
  writeFileSync(p, fn(readFileSync(p, 'utf8')));
};

test('the fixture repo passes, including npm pack', () => {
  const r = run(makeRepo());
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.equal(r.failures, 0);
  assert.ok(r.total > 40, `total ${r.total}`);
  assert.ok(r.lines.at(-1).startsWith('ok:'));
  assert.ok(r.links >= 5);
});

test('a version that disagrees is reported in every manifest', () => {
  const root = makeRepo();
  edit(root, 'package.json', (s) => s.replace('"0.1.0"', '"0.2.0"'));
  const { problems } = run(root, { pack: false });
  for (const where of ['plugin.json: version', 'SKILL.md: metadata.version', 'demo-skill.mjs: VERSION', 'CHANGELOG.md: no "## [0.2.0]"']) {
    assert.ok(problems.some((p) => p.includes(where)), `missing: ${where}\n${problems.join('\n')}`);
  }
});

test('a name that is not kebab-case and a wrong engines field fail', () => {
  const root = makeRepo();
  edit(root, 'package.json', (s) => s.replace('"demo-skill",\n', '"Demo_Skill",\n').replace('>=20', '>=18'));
  const { problems } = run(root, { pack: false });
  assert.ok(problems.some((p) => p.includes('not kebab-case')));
  assert.ok(problems.some((p) => p.includes('engines.node')));
});

test('a broken site link, a missing anchor and an img without alt fail', () => {
  const root = makeRepo();
  edit(root, 'site/index.html', (s) => s.replace('</body>', '<a href="gone.html">x</a><a href="#nowhere">y</a><img src="favicon-32.png"></body>'));
  const { problems } = run(root, { pack: false });
  assert.ok(problems.some((p) => p.includes('gone.html does not exist')));
  assert.ok(problems.some((p) => p.includes('#nowhere has no matching id')));
  assert.ok(problems.some((p) => p.includes('<img> without alt')));
});

test('a sitemap URL outside the site fails', () => {
  const root = makeRepo();
  edit(root, 'site/sitemap.xml', (s) => s.replace('</urlset>', '<url><loc>https://example.com/</loc></url></urlset>'));
  assert.ok(run(root, { pack: false }).problems.some((p) => p.includes('is not under')));
});

test('a top-level bin/ folder fails', () => {
  const root = makeRepo();
  mkdirSync(path.join(root, 'bin'));
  assert.ok(run(root, { pack: false }).problems.some((p) => p.startsWith('bin/')));
});

test('the schema copy must match', () => {
  const root = makeRepo();
  writeFileSync(path.join(root, 'schema', 'demo-skill.schema.json'), '{ "type": "array" }\n');
  assert.ok(run(root, { pack: false }).problems.some((p) => p.includes('differs from schema/')));
});

test('a leftover placeholder token fails', () => {
  const root = makeRepo();
  writeFileSync(path.join(root, 'README.md'), `# ${'__' + 'NAME' + '__'}\n`);
  assert.ok(run(root, { pack: false }).problems.some((p) => p.includes('README.md: still holds')));
});

test('npm pack flags a file outside the runtime set', () => {
  const root = makeRepo();
  edit(root, 'package.json', (s) => s.replace('"cli",', '"cli", "site",'));
  assert.ok(run(root).problems.some((p) => p.includes('npm pack: ships site/')));
});

test('a missing icon and an unreadable manifest are failures, not crashes', () => {
  const root = makeRepo();
  rmSync(path.join(root, '.claude-plugin', 'icon.png'));
  writeFileSync(path.join(root, '.claude-plugin', 'plugin.json'), '{ nope');
  const r = run(root, { pack: false });
  assert.ok(r.problems.some((p) => p.includes('icon.png missing')));
  assert.ok(r.problems.some((p) => p.startsWith('.claude-plugin/plugin.json:')));
  assert.equal(r.ok, false);
});

test('an unquoted ": " in the SKILL.md description fails, and quoting it passes', () => {
  const root = makeRepo();
  const desc = 'description: A fixture skill that exists only so the skill-kit repo check has something to read.';
  edit(root, 'skills/demo-skill/SKILL.md', (s) => s.replace(desc, 'description: Make pages: worksheets, books and a key, from one small file you write.'));
  assert.ok(run(root, { pack: false }).problems.some((p) => p.includes('"description" is unquoted YAML')));
  edit(root, 'skills/demo-skill/SKILL.md', (s) => s.replace(/description: (.+)/, 'description: "$1"'));
  assert.deepEqual(run(root, { pack: false }).problems, []);
});

test('a caller concurrency group next to product-pages.yml fails', () => {
  const root = makeRepo();
  writeFileSync(path.join(root, '.github/workflows/pages.yml'),
    'name: Pages\non: push\nconcurrency:\n  group: pages\njobs:\n  pages:\n    uses: isatimur/skill-kit/.github/workflows/product-pages.yml@v1\n');
  assert.ok(run(root, { pack: false }).problems.some((p) => p.includes('drop the top-level concurrency block')));
  edit(root, '.github/workflows/pages.yml', (s) => s.replace('concurrency:\n  group: pages\n', ''));
  assert.deepEqual(run(root, { pack: false }).problems, []);
});
