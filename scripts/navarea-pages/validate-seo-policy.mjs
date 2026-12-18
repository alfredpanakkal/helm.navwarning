import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSeoPolicy } from './seoPolicy.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const siteUrl = 'https://navarea.helmology.com';
const robotsText = fs.readFileSync(path.join(root, 'public', 'robots.txt'), 'utf8');
const headersText = fs.readFileSync(path.join(root, 'public', '_headers'), 'utf8');
const sitemapText = fs.readFileSync(path.join(root, 'public', 'sitemap.xml'), 'utf8');
const publicPaths = Array.from(sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => {
  const url = new URL(match[1]);
  if (url.origin !== siteUrl) throw new Error('Unexpected sitemap origin: ' + url.origin);
  return url.pathname;
});

const errors = validateSeoPolicy({ siteUrl, robotsText, headersText, publicPaths });
if (errors.length) {
  console.error('SEO policy validation failed:');
  for (const error of errors) console.error('- ' + error);
  process.exitCode = 1;
} else {
  console.log('SEO policy validation passed: robots.txt allows all ' + publicPaths.length +
    ' sitemap paths; global headers preserve indexing; admin and console remain noindex.');
}
