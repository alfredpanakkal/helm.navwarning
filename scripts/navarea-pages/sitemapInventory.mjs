export function findMissingSitemapWarningUrls(sitemapUrls, generatedWarningUrls) {
  const sitemap = new Set(Array.isArray(sitemapUrls) ? sitemapUrls : []);
  const seen = new Set();
  const missing = [];

  for (const url of Array.isArray(generatedWarningUrls) ? generatedWarningUrls : []) {
    if (seen.has(url)) continue;
    seen.add(url);
    if (!sitemap.has(url)) missing.push(url);
  }

  return missing;
}
