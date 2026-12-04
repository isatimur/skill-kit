// A local server for site/, mounted under /<name>/ the way GitHub Pages does,
// so root-relative links on the 404 page resolve. Anything else answers 404.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

export const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.xml': 'application/xml',
  '.txt': 'text/plain', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
  '.pdf': 'application/pdf',
};

/**
 * Map a request path to a file under siteDir, or null for "not found".
 * `base` is the mount point, e.g. "/comic-md/". A path that ends in "/" serves index.html.
 * Never returns a path outside siteDir.
 */
export function resolveSitePath(siteDir, base, urlPath) {
  let url;
  try {
    url = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (url.includes('\0') || !url.startsWith(base)) return null;
  let rel = url.slice(base.length);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const root = path.resolve(siteDir);
  const file = path.resolve(root, rel);
  const inside = path.relative(root, file);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) return null;
  if (!existsSync(file) || !statSync(file).isFile()) return null;
  return file;
}

export async function startSiteServer({ siteDir, base }) {
  const notFound = path.join(siteDir, '404.html');
  const server = createServer((req, res) => {
    const file = resolveSitePath(siteDir, base, new URL(req.url, 'http://x').pathname);
    if (!file) {
      res.writeHead(404, { 'content-type': TYPES['.html'] });
      res.end(existsSync(notFound) ? readFileSync(notFound) : 'not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}${base}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
