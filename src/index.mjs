// The whole interface of skill-kit: five functions. Everything else is internal.
//   withBrowser(fn, opts?)   a ready page for a product's own build script
//   printCheck({ cases, measure?, minScale?, outDir? })
//   shootSite(opts?)
//   renderOg(opts?)
//   checkRepo(opts?)
// Each returns { ok, failures, total, lines }. None calls process.exit.
export { printCheck } from './print-check.mjs';
export { shootSite } from './shoot-site.mjs';
export { renderOg } from './render-og.mjs';
export { checkRepo } from './check-repo.mjs';
export { withBrowser } from './browser.mjs';
