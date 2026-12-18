export function isCloudflarePreviewOrigin(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('.workers.dev');
  } catch {
    return false;
  }
}

function readHeader(headers, name) {
  if (headers && typeof headers.get === 'function') return headers.get(name) || '';
  if (!headers || typeof headers !== 'object') return '';
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  return key ? String(headers[key] || '') : '';
}

function getMetaContent(html, name) {
  const matches = Array.from(String(html || '').matchAll(/<meta\b[^>]*>/gi), (match) => match[0])
    .filter((tag) => {
      const match = tag.match(/\bname=["']([^"']+)["']/i);
      return match && match[1].toLowerCase() === name.toLowerCase();
    });
  if (matches.length !== 1) return { value: '', count: matches.length };
  const content = matches[0].match(/\bcontent=["']([^"']*)["']/i);
  return { value: content ? content[1] : '', count: matches.length };
}

export function parseSitemapUrls(xml, expectedOrigin) {
  const urls = Array.from(String(xml || '').matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
  if (!urls.length) throw new Error('Sitemap contains no URL entries');

  const seen = new Set();
  for (const rawUrl of urls) {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('Sitemap contains an invalid URL: ' + rawUrl);
    }
    if (parsed.origin !== expectedOrigin) {
      throw new Error('Sitemap URL uses an unexpected origin: ' + rawUrl);
    }
    if (parsed.search || parsed.hash) {
      throw new Error('Sitemap URL must not contain a query or fragment: ' + rawUrl);
    }
    if (seen.has(rawUrl)) throw new Error('Sitemap contains a duplicate URL: ' + rawUrl);
    seen.add(rawUrl);
  }

  return urls;
}

export function validateIndexablePage({
  url,
  fetchUrl = url,
  status,
  responseUrl,
  headers,
  html,
  allowNoindexHeader = false
}) {
  const issues = [];
  const expectedResponseUrl = fetchUrl || url;
  if (status !== 200) issues.push('HTTP status must be 200; received ' + status);
  if (responseUrl && responseUrl !== expectedResponseUrl) {
    issues.push('Page redirected to a different URL: ' + responseUrl);
  }
  if (!/text\/html/i.test(readHeader(headers, 'content-type'))) {
    issues.push('Content-Type must be text/html');
  }
  const xRobotsTag = readHeader(headers, 'x-robots-tag');
  if (/\bnofollow\b/i.test(xRobotsTag)) {
    issues.push('X-Robots-Tag header contains nofollow');
  }
  if (!allowNoindexHeader && /\bnoindex\b/i.test(xRobotsTag)) {
    issues.push('X-Robots-Tag header contains noindex');
  }

  const canonicalTags = Array.from(String(html || '').matchAll(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi), (match) => match[0]);
  if (canonicalTags.length !== 1) {
    issues.push('Page must contain exactly one canonical link');
  } else {
    const href = canonicalTags[0].match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href !== url) issues.push('Canonical does not match sitemap URL: ' + String(href || 'missing href'));
  }

  const robots = getMetaContent(html, 'robots');
  if (robots.count !== 1) {
    issues.push('Page must contain exactly one robots meta tag');
  } else {
    const directives = robots.value.split(',').map((directive) => directive.trim().toLowerCase()).filter(Boolean);
    const allowsIndexing = directives.includes('index')
      && directives.includes('follow')
      && !directives.includes('noindex')
      && !directives.includes('nofollow');
    if (!allowsIndexing) {
      issues.push('Robots meta must allow index and follow without noindex or nofollow; received ' + robots.value);
    }
  }

  const pathname = new URL(url).pathname;
  if (/^\/navarea\/[^/]+\/warning\/\d+-\d+$/.test(pathname)) {
    if (!/Original bulletin text/i.test(String(html || ''))) {
      issues.push('Warning page is missing its original bulletin section');
    }
    if (!/Warning record details/i.test(String(html || ''))) {
      issues.push('Warning page is missing its record details section');
    }
  }

  return issues;
}
