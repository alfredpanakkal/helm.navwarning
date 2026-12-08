import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sitemapPath = path.join(root, 'public', 'sitemap.xml');
const xml = fs.readFileSync(sitemapPath, 'utf8');
const siteUrl = 'https://navarea.helmology.com';
const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
const lastmods = Array.from(xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g), (match) => match[1]);

assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
assert.equal(locs.length, lastmods.length, 'Every URL must have exactly one lastmod');
assert.ok(locs.length >= 23, 'Sitemap must include homepage, About and all 21 NAVAREA pages');
assert.equal(new Set(locs).size, locs.length, 'Sitemap contains duplicate URLs');
assert.ok(!xml.includes('<changefreq>'), 'changefreq should not be emitted');
assert.ok(!xml.includes('<priority>'), 'priority should not be emitted');

for (let index = 0; index < locs.length; index += 1) {
  const url = new URL(locs[index]);
  assert.equal(url.origin, siteUrl, 'Sitemap URL must use the production origin');
  assert.equal(url.search, '', 'Sitemap URLs must not contain query strings');
  assert.match(lastmods[index], /^\d{4}-\d{2}-\d{2}$/, 'lastmod must be an ISO calendar date');

  const relativePath = decodeURIComponent(url.pathname).replace(/^\//, '');
  // Vite serves the root application from the repository-level index.html;
  // only generated regional/detail pages live under public/.
  const htmlPath = relativePath
    ? path.join(root, 'public', relativePath, 'index.html')
    : path.join(root, 'index.html');
  const aboutPath = url.pathname === '/about' ? path.join(root, 'public', 'about.html') : null;
  const resolvedPath = aboutPath && fs.existsSync(aboutPath) ? aboutPath : htmlPath;
  assert.ok(fs.existsSync(resolvedPath), 'Sitemap URL has no prerendered HTML: ' + locs[index]);

  const html = fs.readFileSync(resolvedPath, 'utf8');
  const canonical = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i);
  assert.ok(canonical, 'Missing canonical tag for ' + locs[index]);
  assert.equal(canonical[1], locs[index], 'Canonical mismatch for ' + locs[index]);
  assert.match(html, /<meta\s+name="robots"\s+content="index, follow(?:, [^"]+)?"/i, 'Sitemap page must be indexable: ' + locs[index]);
}

console.log('Sitemap validation passed: ' + locs.length + ' unique, prerendered, canonical and indexable URLs.');
