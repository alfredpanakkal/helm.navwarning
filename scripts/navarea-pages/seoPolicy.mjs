function parseHeaderBlocks(text) {
  const blocks = [];
  let current = null;

  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('/')) {
      if (current) blocks.push(current);
      current = { pattern: line, headers: [] };
      continue;
    }

    if (current) current.headers.push(line);
  }

  if (current) blocks.push(current);
  return blocks;
}

function pathPatternMatches(path, pattern) {
  const normalized = String(pattern || '').trim();
  if (!normalized) return false;

  const endAnchored = normalized.endsWith('$');
  const body = endAnchored ? normalized.slice(0, -1) : normalized;
  const escapeRegex = (value) => value
    .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}');
  const source = body.split('*').map(escapeRegex).join('.*');
  return new RegExp('^' + source + (endAnchored ? '$' : '')).test(path);
}

function pathMatchesPattern(path, pattern) {
  return pathPatternMatches(path, pattern);
}

function robotsRuleBlocksPath(rule, path) {
  return pathPatternMatches(path, rule);
}

export function validateSeoPolicy({ siteUrl, robotsText, headersText, publicPaths }) {
  const errors = [];
  const expectedSitemap = String(siteUrl || '').replace(/\/$/, '') + '/sitemap.xml';
  const sitemapLines = String(robotsText || '').split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^sitemap\s*:/i.test(line));
  const sitemapUrls = sitemapLines.map((line) => line.replace(/^sitemap\s*:\s*/i, ''));

  if (sitemapUrls.length !== 1 || sitemapUrls[0] !== expectedSitemap) {
    errors.push('Sitemap directive must declare exactly ' + expectedSitemap);
  }

  const robotsLines = String(robotsText || '').split(/\r?\n/).map((line) => line.trim());
  if (!robotsLines.some((line) => /^user-agent\s*:\s*\*$/i.test(line))) {
    errors.push('robots.txt must include a wildcard User-agent group');
  }
  if (!robotsLines.some((line) => /^allow\s*:\s*\/$/i.test(line))) {
    errors.push('robots.txt must explicitly allow public paths');
  }

  const disallowRules = robotsLines
    .filter((line) => /^disallow\s*:/i.test(line))
    .map((line) => line.replace(/^disallow\s*:\s*/i, ''));

  for (const path of publicPaths || []) {
    if (disallowRules.some((rule) => robotsRuleBlocksPath(rule, path))) {
      errors.push('robots.txt blocks public indexable path ' + path);
    }
  }

  const headerBlocks = parseHeaderBlocks(headersText);
  const noindexBlocks = headerBlocks.filter((block) =>
    block.headers.some((header) => /^x-robots-tag\s*:\s*noindex\b/i.test(header))
  );

  if (noindexBlocks.some((block) => block.pattern === '/*')) {
    errors.push('A global X-Robots-Tag noindex header would suppress public pages');
  }

  for (const path of publicPaths || []) {
    if (noindexBlocks.some((block) => block.pattern !== '/*' && pathMatchesPattern(path, block.pattern))) {
      errors.push('X-Robots-Tag noindex applies to public indexable path ' + path);
    }
  }

  for (const privatePath of ['/admin.html', '/console.html']) {
    if (!noindexBlocks.some((block) => pathMatchesPattern(privatePath, block.pattern))) {
      errors.push('Private application shell must remain noindex: ' + privatePath);
    }
  }

  return errors;
}
);
  const body = endAnchored ? normalized.slice(0, -1) : normalized;
  const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\function pathMatchesPattern(path, pattern) {
  if (pattern === '/*' || pattern === '/') return true;
  const normalized = pattern.replace(/\*+$/, '');
  if (normalized.endsWith('$')) return path === normalized.slice(0, -1);
  return path.startsWith(normalized);
}

function robotsRuleBlocksPath(rule, path) {
  if (!rule) return false;
  const normalized = rule.trim();
  if (!normalized) return false;
  if (normalized === '/') return true;
  const prefix = normalized.replace(/\*+$/, '');
  if (prefix.endsWith('$')) return path === prefix.slice(0, -1);
  return path.startsWith(prefix);
}');
  const source = body.split('*').map(escapeRegex).join('.*');
  return new RegExp('^' + source + (endAnchored ? '

export function validateSeoPolicy({ siteUrl, robotsText, headersText, publicPaths }) {
  const errors = [];
  const expectedSitemap = String(siteUrl || '').replace(/\/$/, '') + '/sitemap.xml';
  const sitemapLines = String(robotsText || '').split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^sitemap\s*:/i.test(line));
  const sitemapUrls = sitemapLines.map((line) => line.replace(/^sitemap\s*:\s*/i, ''));

  if (sitemapUrls.length !== 1 || sitemapUrls[0] !== expectedSitemap) {
    errors.push('Sitemap directive must declare exactly ' + expectedSitemap);
  }

  const robotsLines = String(robotsText || '').split(/\r?\n/).map((line) => line.trim());
  if (!robotsLines.some((line) => /^user-agent\s*:\s*\*$/i.test(line))) {
    errors.push('robots.txt must include a wildcard User-agent group');
  }
  if (!robotsLines.some((line) => /^allow\s*:\s*\/$/i.test(line))) {
    errors.push('robots.txt must explicitly allow public paths');
  }

  const disallowRules = robotsLines
    .filter((line) => /^disallow\s*:/i.test(line))
    .map((line) => line.replace(/^disallow\s*:\s*/i, ''));

  for (const path of publicPaths || []) {
    if (disallowRules.some((rule) => robotsRuleBlocksPath(rule, path))) {
      errors.push('robots.txt blocks public indexable path ' + path);
    }
  }

  const headerBlocks = parseHeaderBlocks(headersText);
  const noindexBlocks = headerBlocks.filter((block) =>
    block.headers.some((header) => /^x-robots-tag\s*:\s*noindex\b/i.test(header))
  );

  if (noindexBlocks.some((block) => block.pattern === '/*')) {
    errors.push('A global X-Robots-Tag noindex header would suppress public pages');
  }

  for (const path of publicPaths || []) {
    if (noindexBlocks.some((block) => block.pattern !== '/*' && pathMatchesPattern(path, block.pattern))) {
      errors.push('X-Robots-Tag noindex applies to public indexable path ' + path);
    }
  }

  for (const privatePath of ['/admin.html', '/console.html']) {
    if (!noindexBlocks.some((block) => pathMatchesPattern(privatePath, block.pattern))) {
      errors.push('Private application shell must remain noindex: ' + privatePath);
    }
  }

  return errors;
}
 : '')).test(path);
}

function pathMatchesPattern(path, pattern) {
  return pathPatternMatches(path, pattern);
}

function robotsRuleBlocksPath(rule, path) {
  return pathPatternMatches(path, rule);
}

export function validateSeoPolicy({ siteUrl, robotsText, headersText, publicPaths }) {
  const errors = [];
  const expectedSitemap = String(siteUrl || '').replace(/\/$/, '') + '/sitemap.xml';
  const sitemapLines = String(robotsText || '').split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^sitemap\s*:/i.test(line));
  const sitemapUrls = sitemapLines.map((line) => line.replace(/^sitemap\s*:\s*/i, ''));

  if (sitemapUrls.length !== 1 || sitemapUrls[0] !== expectedSitemap) {
    errors.push('Sitemap directive must declare exactly ' + expectedSitemap);
  }

  const robotsLines = String(robotsText || '').split(/\r?\n/).map((line) => line.trim());
  if (!robotsLines.some((line) => /^user-agent\s*:\s*\*$/i.test(line))) {
    errors.push('robots.txt must include a wildcard User-agent group');
  }
  if (!robotsLines.some((line) => /^allow\s*:\s*\/$/i.test(line))) {
    errors.push('robots.txt must explicitly allow public paths');
  }

  const disallowRules = robotsLines
    .filter((line) => /^disallow\s*:/i.test(line))
    .map((line) => line.replace(/^disallow\s*:\s*/i, ''));

  for (const path of publicPaths || []) {
    if (disallowRules.some((rule) => robotsRuleBlocksPath(rule, path))) {
      errors.push('robots.txt blocks public indexable path ' + path);
    }
  }

  const headerBlocks = parseHeaderBlocks(headersText);
  const noindexBlocks = headerBlocks.filter((block) =>
    block.headers.some((header) => /^x-robots-tag\s*:\s*noindex\b/i.test(header))
  );

  if (noindexBlocks.some((block) => block.pattern === '/*')) {
    errors.push('A global X-Robots-Tag noindex header would suppress public pages');
  }

  for (const path of publicPaths || []) {
    if (noindexBlocks.some((block) => block.pattern !== '/*' && pathMatchesPattern(path, block.pattern))) {
      errors.push('X-Robots-Tag noindex applies to public indexable path ' + path);
    }
  }

  for (const privatePath of ['/admin.html', '/console.html']) {
    if (!noindexBlocks.some((block) => pathMatchesPattern(privatePath, block.pattern))) {
      errors.push('Private application shell must remain noindex: ' + privatePath);
    }
  }

  return errors;
}
