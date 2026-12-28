import { isCloudflarePreviewOrigin, parseSitemapUrls, validateIndexablePage } from './productionSeoAudit.mjs';

const siteOrigin = 'https://navarea.helmology.com';
const fetchOrigin = new URL(process.env.SEO_AUDIT_FETCH_ORIGIN || siteOrigin).origin;
const isPreview = fetchOrigin !== siteOrigin && isCloudflarePreviewOrigin(fetchOrigin);
if (fetchOrigin !== siteOrigin && !isPreview) {
  throw new Error('SEO_AUDIT_FETCH_ORIGIN must be the production origin or an HTTPS *.workers.dev preview origin');
}
const timeoutMs = 15000;

async function fetchChecked(url) {
  return fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
}

function robotsMeta(html) {
  return String(html || '').match(/<meta\b[^>]*name=["']robots["'][^>]*content=["']([^"']+)["']/i)?.[1] || '';
}

function canonicalHref(html) {
  return String(html || '').match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1] || '';
}

async function run() {
  const issues = [];
  const robotsResponse = await fetchChecked(fetchOrigin + '/robots.txt');
  if (robotsResponse.status !== 200) {
    throw new Error('robots.txt returned HTTP ' + robotsResponse.status);
  }
  const robotsText = await robotsResponse.text();
  const sitemapDirectives = robotsText.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^sitemap\s*:/i.test(line))
    .map((line) => line.replace(/^sitemap\s*:\s*/i, ''));
  if (sitemapDirectives.length !== 1 || sitemapDirectives[0] !== siteOrigin + '/sitemap.xml') {
    issues.push('robots.txt must declare exactly ' + siteOrigin + '/sitemap.xml');
  }
  for (const rule of robotsText.split(/\r?\n/).map((line) => line.trim())) {
    if (/^disallow\s*:\s*\/(?:navarea|manual|guides)(?:\/|$)/i.test(rule)) {
      issues.push('robots.txt blocks public content: ' + rule);
    }
  }

  const sitemapResponse = await fetchChecked(fetchOrigin + '/sitemap.xml');
  if (sitemapResponse.status !== 200) {
    throw new Error('sitemap.xml returned HTTP ' + sitemapResponse.status);
  }
  const urls = parseSitemapUrls(await sitemapResponse.text(), siteOrigin);
  let checked = 0;

  for (let offset = 0; offset < urls.length; offset += 5) {
    const batch = urls.slice(offset, offset + 5);
    const results = await Promise.all(batch.map(async (url) => {
      const pathname = new URL(url).pathname;
      const fetchUrl = fetchOrigin + pathname;
      try {
        const response = await fetchChecked(fetchUrl);
        const html = await response.text();
        const pageIssues = validateIndexablePage({
          url,
          fetchUrl,
          status: response.status,
          responseUrl: response.url,
          headers: response.headers,
          html,
          allowNoindexHeader: isPreview
        });
        if (isPreview && !/\bnoindex\b/i.test(response.headers.get('x-robots-tag') || '')) {
          pageIssues.push('Cloudflare Preview must retain X-Robots-Tag noindex');
        }
        return { url, issues: pageIssues };
      } catch (error) {
        return { url, issues: ['Fetch failed: ' + error.message] };
      }
    }));

    for (const result of results) {
      checked += 1;
      for (const issue of result.issues) issues.push(result.url + ': ' + issue);
    }
  }

  const fallbackUrl = fetchOrigin + '/navarea/XXI/warning/99999999-99?seo-audit=fallback';
  const fallbackResponse = await fetchChecked(fallbackUrl);
  const fallbackHtml = await fallbackResponse.text();
  if (fallbackResponse.status !== 200) {
    issues.push('Dynamic warning fallback returned HTTP ' + fallbackResponse.status);
  }
  if (!/\bnoindex\b/i.test(robotsMeta(fallbackHtml))) {
    issues.push('Dynamic warning fallback must remain noindex');
  }
  if (canonicalHref(fallbackHtml) !== siteOrigin + '/warning-shell') {
    issues.push('Dynamic warning fallback must retain the warning-shell canonical');
  }
  if (isPreview && !/\bnoindex\b/i.test(fallbackResponse.headers.get('x-robots-tag') || '')) {
    issues.push('Cloudflare Preview fallback must retain X-Robots-Tag noindex');
  }

  if (issues.length) {
    console.error('Production SEO audit failed with ' + issues.length + ' issue(s):');
    for (const issue of issues) console.error('- ' + issue);
    process.exitCode = 1;
    return;
  }

  console.log('Production SEO audit passed: robots.txt, sitemap and ' + checked +
    ' indexable pages verified; dynamic fallback remains noindex.');
  if (isPreview) {
    console.log('Fetched from preview origin ' + fetchOrigin + '; canonical URLs remain on ' + siteOrigin +
      ' and Cloudflare Preview noindex headers were verified.');
  }
}

run().catch((error) => {
  console.error('Production SEO audit could not complete:', error);
  process.exitCode = 1;
});
