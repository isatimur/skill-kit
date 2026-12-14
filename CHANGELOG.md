# Changelog

## [1.2.0]

### Added

- `checkRepo` fails when a SKILL.md front-matter value is unquoted and holds `: ` or starts with a YAML indicator. skills.sh skips such a skill without a word.
- `checkRepo` fails when `pages.yml` sets a top-level `concurrency` while it calls `product-pages.yml`. The two "pages" groups deadlock, and GitHub fails the run at startup.

## [1.1.0]

### Added

- `withBrowser(fn, opts?)`. Hands `fn` a ready page and an `open(target)` helper. The kit owns Playwright lookup, launch, one retry after a browser crash, and close. A product build script no longer needs its own copy of `load-playwright.mjs`.
- `open` and the internal `openDocument` accept a file path as well as a URL.

### Changed

- `openDocument` also waits for images to finish loading.

## [1.0.0]

First release: `printCheck`, `shootSite`, `renderOg`, `checkRepo`, the `skill-kit` command and the reusable `product-ci`, `product-pages` and `product-release` workflows.
