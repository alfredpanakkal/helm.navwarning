import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NAVAREA_REGIONS, PUBLIC_CONTENT_PATHS } from './navareaConfig.mjs';
import { findMissingSitemapWarningUrls } from './sitemapInventory.mjs';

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

for (const publicPath of PUBLIC_CONTENT_PATHS) {
  assert.ok(locs.includes(siteUrl + publicPath), 'Sitemap is missing public content: ' + publicPath);
}
for (const region of NAVAREA_REGIONS) {
  assert.ok(locs.includes(siteUrl + '/navarea/' + region.id), 'Sitemap is missing NAVAREA ' + region.id);
}

// Reverse-check generated detail pages. The forward check below proves every
// sitemap URL has HTML; this proves no generated warning page is omitted.
const generatedWarningUrls = [];
for (const region of NAVAREA_REGIONS) {
  const warningRoot = path.join(root, 'public', 'navarea', region.id, 'warning');
  if (!fs.existsSync(warningRoot)) continue;

  for (const entry of fs.readdirSync(warningRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    assert.match(entry.name, /^\d+-\d+$/, 'Generated warning directory has an invalid slug: ' + entry.name);
    const pagePath = path.join(warningRoot, entry.name, 'index.html');
    assert.ok(fs.existsSync(pagePath), 'Generated warning directory has no index.html: ' + pagePath);
    generatedWarningUrls.push(siteUrl + '/navarea/' + region.id + '/warning/' + entry.name);
  }
}
const missingWarningUrls = findMissingSitemapWarningUrls(locs, generatedWarningUrls);
assert.deepEqual(missingWarningUrls, [], 'Generated warning pages missing from sitemap');

for (let index = 0; index < locs.length; index += 1) {
  const url = new URL(locs[index]);
  assert.equal(url.origin, siteUrl, 'Sitemap URL must use the production origin');
  assert.equal(url.search, '', 'Sitemap URLs must not contain query strings');
  assert.match(lastmods[index], /^\d{4}-\d{2}-\d{2}$/, 'lastmod must be an ISO calendar date');

  const relativePath = decodeURIComponent(url.pathname).replace(/^\//, '');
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
  assert.match(html, /<meta\s+name="robots"\s+content="index\s*,\s*follow(?:\s*,\s*[^"]+)?"/i, 'Sitemap page must be indexable: ' + locs[index]);

  if (/^\/navarea\/[^/]+\/warning\/\d+-\d+$/.test(url.pathname)) {
    assert.match(html, /<h1[ >]/i, 'Warning detail page must have a heading: ' + locs[index]);
    assert.match(html, /Original bulletin text/i, 'Warning detail page must expose bulletin content: ' + locs[index]);
    assert.match(html, /Warning record details/i, 'Warning detail page must expose record details: ' + locs[index]);
  }
}

console.log('Sitemap validation passed: ' + locs.length +
  ' unique, prerendered, canonical and indexable URLs; ' + generatedWarningUrls.length +
  ' generated warning pages are all listed.');
