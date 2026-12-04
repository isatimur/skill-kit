# skill-kit

Shared dev tooling for the `*-md` product repos. One copy, not seventy-three.

Every product used to copy the template's scripts. The copies drifted. A fix in the template reached almost nobody. Now the code lives here. A product keeps only what is its own: what to render, and what to measure.

Zero runtime dependencies. Playwright stays external. Node 20 or newer.

## The five functions

```js
import { printCheck, shootSite, renderOg, checkRepo, withBrowser } from 'skill-kit';
```

Each returns `{ ok, failures, total, lines }`. None of them exits the process, so a test can call them. Only the `skill-kit` command exits.

### `printCheck({ cases, measure?, minScale?, outDir? })`

Prints every case to PDF in Chromium and checks it.

- `cases`: an array, or an (async) iterable, of `{ name, html, pages }`.
  - `html` is a rendered document string.
  - `pages` is the PDF page count you expect. It can also be a function `(page, case) => number`, for products that read the count from the loaded document.
- `measure(page, case, { pdf, pages })`: optional. Add your own checks. The page is in print media. Return `{ ok, note }`.
- `minScale`: the smallest text scale the fit script may reach. Default `0.7`.
- `outDir`: where the `.html` and `.pdf` files go. Default `.cache/print-check`.

A case passes when the PDF has the expected pages, `documentElement.dataset.fit` is `ok` (or absent), the smallest `[data-scale]` (and `documentElement.dataset.minScale`) is at least `minScale`, and `measure` says `ok`.

It throws when `cases` is missing or empty, a case is malformed, two cases share a name, or Playwright is not found. A failing layout is a result, not a throw.

### `shootSite(opts?)`

Reads the product name from `package.json`. Serves `site/` under `/<name>/`, as GitHub Pages does. Shoots the home page and a 404 page at 1440, 768 and 390 px. Waits for images. Fails on sideways scroll, broken images, or a wrong status (200 for home, 404 for the missing page). Screenshots go to `.cache/site-shots`.

### `renderOg(opts?)`

Renders `scripts/og/og.html` to `site/og.png` (1280x640). Renders `site/favicon-32.png`, `site/apple-touch-icon.png` and `.claude-plugin/icon.png` from `site/favicon.svg`. Broken images in `og.html` fail the run. The two opaque icons use the colour `iconBg` (default `#fbfbfa`). A product sets its own in `package.json`: `"skill-kit": { "iconBg": "#ffd62e" }`.

### `checkRepo(opts?)`

The template's repo check: manifests, versions, layout, skill links, site links, sitemap, and `npm pack` contents. `total` counts every rule evaluated. `{ pack: false }` skips `npm pack`.

### `withBrowser(fn, opts?)`

For a product's own build script, such as `scripts/build-site.mjs`. The kit finds Playwright, launches Chromium and closes it. You write only what to shoot.

```js
import { withBrowser } from 'skill-kit';

await withBrowser(async ({ page, open }) => {
  for (const p of pages) {
    await open(p.out);                       // a file path or a URL
    await (await page.$('.card')).screenshot({ path: p.shot });
  }
}, { viewport: { width: 900, height: 1000 }, deviceScaleFactor: 2 });
```

- `fn({ page, open })`: `open(target)` loads a file path or URL. It waits for network idle, fonts, images and the fit script (`documentElement.dataset.fit` leaves `pending`).
- `opts`: `viewport` and `deviceScaleFactor` go to the page.
- Returns what `fn` returns. Throws when Playwright is not found or `fn` throws. The browser always closes.
- After a browser crash, the kit starts a new browser and runs `fn` once more. Keep `fn` repeatable.

## What the kit hides

The local server. The Playwright lookup (`PLAYWRIGHT_PATH`, then the product's `node_modules`, then global). The browser lifecycle, with one retry when the browser crashes ("Target page, context or browser has been closed"). The image wait. PDF page counting. The fit and scale read. The `ok  ` and `FAIL` log lines, the summary, and the exit codes.

## The command

```
skill-kit print-check [outDir]
skill-kit shots [outDir]
skill-kit og
skill-kit check [--no-pack]
```

`print-check` loads the product's own `scripts/print-cases.mjs`.

## The adapter a product writes

One file, `scripts/print-cases.mjs`:

```js
import { renderCard } from '../skills/my-product/scripts/lib/render.mjs';
import { THEME_IDS } from '../skills/my-product/scripts/themes/index.mjs';

export function* cases() {
  for (const theme of THEME_IDS) {
    yield { name: `card-${theme}`, html: renderCard(doc, { theme }), pages: 1 };
  }
}

// Optional. Anything the kit cannot know about your layout.
export async function measure(page, c) {
  const bad = await page.evaluate(() => [...document.querySelectorAll('.balloon')].filter(/* ... */).length);
  return { ok: bad === 0, note: 'balloons inside their panels' };
}

// Optional. Default 0.7.
export const minScale = 0.7;
```

Anything product-specific (balloon-inside-panel, contents page numbers, dark-square ratio, minimum point size) goes in `measure`. If a need does not fit the interface, it belongs there too.

## The workflows

Reusable workflows with `on: workflow_call`. A product calls them.

`.github/workflows/ci.yml` in a product:

```yaml
name: CI
on:
  push: { branches: [main] }
  pull_request:
permissions: { contents: read }
jobs:
  ci:
    uses: isatimur/skill-kit/.github/workflows/product-ci.yml@v1
    with:
      example-loop: |
        for f in examples/*.json; do node cli/my-product.mjs validate "$f"; done
```

`pages.yml`:

```yaml
name: Deploy site to GitHub Pages
on:
  push: { branches: [main], paths: ['site/**', '.github/workflows/pages.yml'] }
  workflow_dispatch:
permissions: { contents: read, pages: write, id-token: write }
jobs:
  pages:
    uses: isatimur/skill-kit/.github/workflows/product-pages.yml@v1
    with: { name: my-product }
```

`release.yml`:

```yaml
name: Release
on:
  push: { tags: ['v*'] }
permissions: { contents: write, id-token: write }
jobs:
  release:
    uses: isatimur/skill-kit/.github/workflows/product-release.yml@v1
    secrets: inherit
```

- `product-ci.yml`: tests on Node 20, 22 and 24, then a repo check. Input `example-loop` is a shell snippet. Input `kit-ref` picks the kit tag (default `v1`).
- `product-pages.yml`: build and deploy as two jobs, then a smoke test of the live site. Input `name`.
- `product-release.yml`: tag must match `package.json`, test, check, publish to npm when `NPM_TOKEN` is set, create the GitHub release from the changelog.

The jobs clone the kit at `kit-ref` and install it into the product's `node_modules`, so `skill-kit` and `import 'skill-kit'` both resolve in `npm test`.

## How to adopt

1. Add the kit: `npm i -D github:isatimur/skill-kit#v1`.
2. Write `scripts/print-cases.mjs` (see above).
3. In `package.json`, point the scripts at the kit:
   ```json
   "check": "skill-kit check",
   "print-check": "skill-kit print-check",
   "og": "skill-kit og",
   "shots": "skill-kit shots"
   ```
4. In `test/repo.test.mjs`, call `checkRepo()` from `skill-kit`.
5. Delete `scripts/check-repo.mjs`, `scripts/print-check.mjs`, `scripts/shoot-site.mjs` and `scripts/og/render-og.mjs`.
6. Replace the three workflows with the callers above.

`scripts/build-site.mjs` stays in the product. It renders product content, and its screenshot step uses `withBrowser` from the kit. Delete `scripts/load-playwright.mjs`.

## Tests

```
npm test
```

Unit tests cover PDF page counting, server path mapping, the browser retry, and the repo rules on a fixture repo in `test/fixtures`. The integration test drives a real Chromium. It skips itself when Playwright is not found. To run it:

```
PLAYWRIGHT_PATH=/path/to/node_modules/playwright npm test
```
