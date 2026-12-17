import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseJsonLdBlocks } from './structuredData.mjs';

const root = process.cwd();
const siteUrl = 'https://navarea.helmology.com';
const sitemap = fs.readFileSync(path.join(root, 'public', 'sitemap.xml'), 'utf8');
const urls = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
const homepage = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const homepageBlocks = parseJsonLdBlocks(homepage);
const graph = homepageBlocks.flatMap((block) => Array.isArray(block['@graph']) ? block['@graph'] : [block]);
const datasets = graph.filter((entry) => entry && entry['@type'] === 'Dataset');

assert.equal(datasets.length, 1, 'Homepage must describe exactly one Dataset');
const dataset = datasets[0];
assert.ok(
  typeof dataset.conditionsOfAccess === 'string' && dataset.conditionsOfAccess.includes('source terms and reuse requirements vary by coordinator'),
  'Dataset must explain that source terms vary by coordinator'
);
assert.equal(
  dataset.usageInfo,
  siteUrl + '/about#data-licensing',
  'Dataset usageInfo must point to the public data-rights explanation'
);
assert.equal(
  Object.hasOwn(dataset, 'license'),
  false,
  'Do not claim a single license for aggregated third-party bulletin content without source rights evidence'
);

for (const rawUrl of urls) {
  const url = new URL(rawUrl);
  assert.equal(url.origin, siteUrl, 'Structured-data URL must use the production origin');

  const relativePath = decodeURIComponent(url.pathname).replace(/^\//, '');
  const htmlPath = relativePath
    ? path.join(root, 'public', relativePath, 'index.html')
    : path.join(root, 'index.html');
  const aboutPath = url.pathname === '/about' ? path.join(root, 'public', 'about.html') : null;
  const resolvedPath = aboutPath && fs.existsSync(aboutPath) ? aboutPath : htmlPath;

  assert.ok(fs.existsSync(resolvedPath), 'Sitemap page has no HTML for structured-data validation: ' + rawUrl);
  const html = fs.readFileSync(resolvedPath, 'utf8');
  const blocks = parseJsonLdBlocks(html);
  assert.ok(blocks.length > 0, 'Sitemap page has no JSON-LD: ' + rawUrl);

  for (const [index, block] of blocks.entries()) {
    assert.ok(block && typeof block === 'object' && !Array.isArray(block),
      'JSON-LD block ' + (index + 1) + ' must be an object: ' + rawUrl);
    assert.equal(block['@context'], 'https://schema.org',
      'JSON-LD block ' + (index + 1) + ' must use schema.org context: ' + rawUrl);
  }
}

const aboutPath = path.join(root, 'public', 'about.html');
const aboutHtml = fs.readFileSync(aboutPath, 'utf8');
assert.match(aboutHtml, /id="data-licensing"/, 'About page must expose the data reuse notice');
assert.match(aboutHtml, /does not grant a blanket license/i, 'About page must avoid implying a blanket data license');
assert.match(aboutHtml, /issuing authority or source/i, 'About page must attribute third-party source rights');

console.log('Structured-data validation passed: ' + urls.length +
  ' sitemap pages contain valid schema.org JSON-LD; Dataset rights metadata is source-aware.');
