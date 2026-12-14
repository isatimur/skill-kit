// Repository checks that unit tests do not cover.
//   1. Manifests parse, carry the fields Claude Code and skills.sh need, and
//      every version agrees: package.json, plugin.json, SKILL.md, the engine, CHANGELOG.
//   2. Layout: no top-level bin/ (claude.ai and Cowork refuse the plugin) and no
//      top-level themes/ (Claude Code reads it as a plugin themes folder).
//   3. The skill: front matter, every ${CLAUDE_SKILL_DIR} path and link exists,
//      the schema copy matches schema/.
//   4. Site: every local link, asset, og:image, sitemap and robots URL exists;
//      every #anchor has an id; every <img> has alt text.
//   5. npm pack ships the runtime only.
//   6. After new-skill.mjs: no placeholder token is left anywhere.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { reporter, result } from './result.mjs';

// Built from parts so a placeholder replacer does not touch them in this file.
const TOKENS = ['NAME', 'TITLE', 'TAGLINE'].map((t) => `__${t}__`);
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RUNTIME = /^(cli|schema|skills)\/|^(README\.md|CHANGELOG\.md|LICENSE|package\.json)$/;
const TEXT_EXT = /\.(mjs|js|json|md|html|css|svg|xml|txt|yml|yaml)$|^(LICENSE|\.gitignore)$/;

/**
 * @param {object} [opts]
 * @param {string} [opts.root=process.cwd()]
 * @param {boolean} [opts.pack=true]  also run `npm pack --dry-run`.
 * @returns {{ok, failures, total, lines, problems, notes, links, pages}}  total counts every rule evaluated.
 *         Never throws for a bad repo: a missing file is a failure.
 */
export function checkRepo({ root = process.cwd(), pack = true, log = console.log } = {}) {
  const problems = [];
  const notes = [];
  let total = 0;
  const fail = (msg) => problems.push(msg);
  /** Count a rule; record the message when it does not hold. */
  const expect = (cond, msg) => {
    total++;
    if (!cond) fail(msg);
    return !!cond;
  };
  const rel = (p) => path.join(root, p);
  const read = (p) => readFileSync(rel(p), 'utf8');
  const readJSON = (p) => {
    total++;
    try {
      return JSON.parse(read(p));
    } catch (e) {
      fail(`${p}: ${e.message}`);
      return null;
    }
  };

  // 1. Manifests and versions.
  const pkg = readJSON('package.json') || {};
  const name = pkg.name;
  const version = pkg.version;
  const templateMode = name === TOKENS[0];
  if (templateMode) notes.push('template mode: names are placeholders; run scripts/new-skill.mjs to make a real skill');
  else expect(KEBAB.test(name || ''), `package.json: name "${name}" is not kebab-case`);
  expect(/^\d+\.\d+\.\d+$/.test(version || ''), `package.json: version "${version}" is not x.y.z`);
  expect(pkg.engines?.node === '>=20', 'package.json: engines.node must be ">=20"');
  for (const key of ['description', 'repository', 'homepage', 'bugs', 'keywords', 'license', 'files']) expect(pkg[key], `package.json: missing "${key}"`);
  const binTarget = pkg.bin?.[name];
  if (expect(binTarget === `cli/${name}.mjs`, `package.json: bin.${name} must be cli/${name}.mjs`)) {
    expect(existsSync(rel(binTarget)), `package.json: bin target ${binTarget} not found`);
  }

  const plugin = readJSON('.claude-plugin/plugin.json');
  if (plugin) {
    for (const key of ['name', 'version', 'description', 'author', 'license', 'homepage', 'repository']) expect(plugin[key], `plugin.json: missing "${key}"`);
    expect(plugin.name === name, `plugin.json: name "${plugin.name}" differs from package.json "${name}"`);
    expect(plugin.version === version, `plugin.json: version ${plugin.version} differs from package.json ${version}`);
    expect(plugin.repository === `https://github.com/isatimur/${name}`, 'plugin.json: repository must be https://github.com/isatimur/<name>');
  }
  const market = readJSON('.claude-plugin/marketplace.json');
  if (market) {
    expect(market.name === name, `marketplace.json: name "${market.name}" differs from package.json "${name}"`);
    expect(market.owner?.name, 'marketplace.json: missing owner.name');
    expect(Array.isArray(market.plugins) && market.plugins.length === 1, 'marketplace.json: list exactly one plugin');
    for (const entry of market.plugins || []) {
      expect(entry.name === name, `marketplace.json: plugin "${entry.name}" differs from "${name}"`);
      if (expect(entry.source === './', 'marketplace.json: plugin source must be "./"')) {
        expect(existsSync(rel(`skills/${name}/SKILL.md`)), `marketplace.json: no skills/${name}/SKILL.md under the plugin source`);
      }
    }
  }
  if (expect(existsSync(rel('.claude-plugin/icon.png')), '.claude-plugin/icon.png missing (run skill-kit og)')) {
    const buf = readFileSync(rel('.claude-plugin/icon.png'));
    const [w, h] = [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    expect(w === h && w >= 512 && w <= 2048, `.claude-plugin/icon.png is ${w}x${h}; it must be square, 512 to 2048 px`);
  }
  const skillsSh = readJSON('skills.sh.json');
  for (const g of skillsSh?.groupings || []) {
    for (const s of g.skills || []) expect(existsSync(rel(`skills/${s}/SKILL.md`)), `skills.sh.json: skills/${s}/SKILL.md not found`);
  }
  if (skillsSh) expect(skillsSh.groupings?.length, 'skills.sh.json: no groupings');
  const engineFile = `skills/${name}/scripts/${name}.mjs`;
  if (expect(existsSync(rel(engineFile)), `${engineFile} not found`)) {
    const v = read(engineFile).match(/export const VERSION = '([^']+)'/)?.[1];
    expect(v === version, `${engineFile}: VERSION ${v} differs from package.json ${version}`);
  }
  if (existsSync(rel('CHANGELOG.md'))) expect(read('CHANGELOG.md').includes(`## [${version}]`), `CHANGELOG.md: no "## [${version}]" section`);

  // 2. Layout.
  expect(!existsSync(rel('bin')), 'bin/: a top-level bin/ folder blocks plugin install in claude.ai and Cowork; use cli/');
  expect(!existsSync(rel('themes')), 'themes/: Claude Code reads a top-level themes/ as plugin themes; keep themes inside the skill');
  for (const must of ['README.md', 'LICENSE', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', '.github/workflows/ci.yml', '.github/workflows/pages.yml', '.github/workflows/release.yml']) {
    expect(existsSync(rel(must)), `${must} missing`);
  }
  // product-pages.yml holds the "pages" concurrency group. The same group in the
  // caller deadlocks, and GitHub fails the run at startup ("workflow file issue").
  if (existsSync(rel('.github/workflows/pages.yml'))) {
    const pages = read('.github/workflows/pages.yml');
    expect(!(pages.includes('product-pages.yml') && /^concurrency:/m.test(pages)),
      '.github/workflows/pages.yml: drop the top-level concurrency block; product-pages.yml already holds the "pages" group');
  }

  // 3. The skill.
  const skillPath = `skills/${name}/SKILL.md`;
  if (existsSync(rel(skillPath))) {
    const md = read(skillPath);
    const fm = md.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
    if (expect(fm, `${skillPath}: missing YAML front matter`)) {
      const fmName = fm.match(/^name:\s*(.+)$/m)?.[1].trim();
      const desc = fm.match(/^description:\s*(.+)$/m)?.[1].trim() || '';
      const fmVersion = fm.match(/^\s+version:\s*"?([^"\n]+)"?$/m)?.[1];
      expect(fmName === name, `${skillPath}: name "${fmName}" differs from "${name}"`);
      expect(desc.length >= 50 && desc.length <= 1024, `${skillPath}: description has ${desc.length} characters; use 50 to 1024`);
      expect(fmVersion === version, `${skillPath}: metadata.version ${fmVersion} differs from package.json ${version}`);
      // A plain (unquoted) YAML value cannot hold ": " or start with an indicator.
      // skills.sh skips a skill whose front matter fails to parse, and says nothing.
      for (const [, key, value] of fm.matchAll(/^(\w[\w-]*):[ \t]+(.+)$/gm)) {
        const v = value.trim();
        if (/^["'|>]/.test(v)) continue;
        expect(!/: /.test(v) && !/^[[\]{}&*!%@`#,?-]/.test(v),
          `${skillPath}: "${key}" is unquoted YAML holding ": " or starting with an indicator; wrap it in double quotes`);
      }
    }
    for (const [, p] of md.matchAll(/\$\{CLAUDE_SKILL_DIR\}\/([\w./-]+)/g)) {
      expect(existsSync(rel(`skills/${name}/${p}`)), `${skillPath}: \${CLAUDE_SKILL_DIR}/${p} not found`);
    }
    for (const [, href] of md.matchAll(/\]\(([^)#\s]+)\)/g)) {
      if (!/^https?:/.test(href)) expect(existsSync(rel(`skills/${name}/${href}`)), `${skillPath}: link ${href} not found`);
    }
  }
  const schemaA = `schema/${name}.schema.json`;
  const schemaB = `skills/${name}/schema.json`;
  if (expect(existsSync(rel(schemaA)) && existsSync(rel(schemaB)), `${schemaA} and ${schemaB} must both exist`)) {
    expect(read(schemaA) === read(schemaB), `${schemaB} differs from ${schemaA}; copy it again`);
  }

  // 4. Site.
  const siteUrl = `https://isatimur.github.io/${name}/`;
  const basePath = `/${name}/`;
  const site = rel('site');
  const pages = existsSync(site) ? readdirSync(site).filter((f) => f.endsWith('.html')) : [];
  expect(pages.includes('index.html') && pages.includes('404.html'), 'site/: needs index.html and 404.html');
  for (const f of ['og.png', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'robots.txt', 'sitemap.xml']) expect(existsSync(path.join(site, f)), `site/${f} missing`);
  let links = 0;
  const checkRef = (from, raw, ids) => {
    let ref = raw.replace(/&amp;/g, '&');
    const prefix = [siteUrl, basePath].find((b) => ref.startsWith(b));
    if (prefix) {
      // An absolute URL names a page; "/name/#x" is the home page, not this one.
      ref = ref.slice(prefix.length);
      if (ref === '' || ref.startsWith('#')) ref = 'index.html';
    } else if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) return;
    const [p, hash] = ref.split('#');
    links++;
    if (!p) {
      if (hash && ids) expect(ids.has(hash), `site/${from}: #${hash} has no matching id`);
      return;
    }
    const target = path.normalize(path.join(site, decodeURIComponent(p.replace(/\?.*$/, '')), p.endsWith('/') || p === './' ? 'index.html' : ''));
    if (expect(!path.relative(site, target).startsWith('..'), `site/${from}: ${raw} points outside site/`)) {
      expect(existsSync(target) && statSync(target).isFile(), `site/${from}: ${raw} does not exist`);
    }
  };
  for (const page of pages) {
    const html = readFileSync(path.join(site, page), 'utf8');
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const [, v] of html.matchAll(/\s(?:href|src|poster)="([^"]+)"/g)) checkRef(page, v, ids);
    for (const [, v] of html.matchAll(/\ssrcset="([^"]+)"/g)) for (const part of v.split(',')) checkRef(page, part.trim().split(/\s+/)[0], ids);
    for (const [, v] of html.matchAll(/\scontent="([^"]+)"/g)) if (v.startsWith(siteUrl)) checkRef(page, v, ids);
    for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) expect(/\salt="/.test(tag), `site/${page}: <img> without alt: ${tag.slice(0, 80)}`);
    if (page === 'index.html') expect(html.includes(`content="${siteUrl}og.png"`), 'site/index.html: og:image must be the absolute URL of og.png');
  }
  for (const f of ['sitemap.xml', 'robots.txt']) {
    if (!existsSync(path.join(site, f))) continue;
    const text = readFileSync(path.join(site, f), 'utf8');
    for (const [, a, b] of text.matchAll(/<loc>([^<]+)<\/loc>|^Sitemap: (\S+)$/gm)) {
      const url = a || b;
      if (expect(url.startsWith(siteUrl), `site/${f}: ${url} is not under ${siteUrl}`)) checkRef(f, url, null);
    }
  }

  // 5. npm pack contents.
  if (pack) {
    try {
      const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const files = JSON.parse(out)[0].files.map((f) => f.path);
      for (const f of files) expect(RUNTIME.test(f), `npm pack: ships ${f}, which is not runtime`);
      for (const must of [`cli/${name}.mjs`, skillPath, engineFile, `skills/${name}/schema.json`, schemaA, 'README.md', 'LICENSE']) {
        expect(files.includes(must), `npm pack: does not ship ${must}`);
      }
      notes.push(`npm pack: ${files.length} files, runtime only`);
    } catch (e) {
      expect(false, `npm pack --dry-run failed: ${e.message.split('\n')[0]}`);
    }
  }

  // 6. Leftover placeholders.
  if (!templateMode) {
    const walk = (dir) => {
      for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const p = dir ? `${dir}/${entry.name}` : entry.name;
        if (['.git', 'node_modules', '.cache'].includes(entry.name)) continue;
        for (const t of TOKENS) expect(!entry.name.includes(t), `${p}: the path still holds ${t}`);
        if (entry.isDirectory()) walk(p);
        else if (TEXT_EXT.test(entry.name)) {
          const text = read(p);
          for (const t of TOKENS) expect(!text.includes(t), `${p}: still holds ${t}`);
        }
      }
    };
    walk('');
  }

  const { say, lines } = reporter(log);
  for (const n of notes) say(`note: ${n}`);
  for (const p of problems) say(`FAIL ${p}`);
  say(problems.length ? `${problems.length} problem${problems.length === 1 ? '' : 's'} in ${total} checks` : `ok: manifests, versions, layout, skill, ${links} site links in ${pages.length} pages (${total} checks)`);
  return result({ failures: problems.length, total, lines, problems, notes, links, pages: pages.length });
}
