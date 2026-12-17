// scripts/navarea-pages/navareaConfig.test.ts
// Route matrix + page invariants for the 21 prerendered NAVAREA regional
// pages, the source-registry hub and the warning detail pages
// (Step 1 + Source Registry + Step 2).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  NAVAREA_REGIONS, VALID_IDS, SITE_URL, PUBLIC_CONTENT_PATHS,
  isValidNavareaId, navareaCode, canonicalPath, navareaMapHref,
  normalizeStoredNavarea, belongsToNavarea, buildPageHtml, buildAboutPageHtml,
  feedStatus, FEED_STATUS,
  warningSlug, warningDetailPath, isIndexableWarning, buildWarningPageHtml, buildWarningShellHtml,
  buildSitemapXml,
} from './navareaConfig.mjs';

const EXPECTED_IDS = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'];


describe('Data Bank NAVAREA discovery', () => {
  it('reuses the canonical Sources registry for all 21 regional links', () => {
    const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const directoryStart = indexHtml.indexOf('<section class="data-bank-navareas"');
    expect(directoryStart).toBeGreaterThanOrEqual(0);
    expect(indexHtml.slice(directoryStart, directoryStart + 500)).toContain('Browse by NAVAREA');
    expect(indexHtml).toContain('<div id="data-bank-navarea-list"></div>');
    expect(indexHtml).toContain("registryCopy.setAttribute('aria-label', 'NAVAREA regional pages')");
    expect(indexHtml).toContain('directory.appendChild(registryCopy)');

    const sourcesStart = indexHtml.indexOf('<div class="tab-panel" id="tab-sources"');
    const registryStart = indexHtml.indexOf('<ul class="info-src-grid">', sourcesStart);
    const registryEnd = indexHtml.indexOf('</ul>', registryStart);
    expect(registryStart).toBeGreaterThan(sourcesStart);
    expect(registryEnd).toBeGreaterThan(registryStart);

    const registryHtml = indexHtml.slice(registryStart, registryEnd);
    const hrefs = Array.from(
      registryHtml.matchAll(/class="info-src-card" href="(\/navarea\/[IVX]+)"/g),
      (match) => match[1]
    );
    expect(hrefs).toEqual(NAVAREA_REGIONS.map((region) => canonicalPath(region.id)));
  });
});

describe('NAVAREA regional routes and configuration', () => {
  it('defines exactly the 21 canonical NAVAREA identifiers', () => {
    expect(NAVAREA_REGIONS).toHaveLength(21);
    expect(VALID_IDS).toEqual(EXPECTED_IDS);
    expect(new Set(VALID_IDS).size).toBe(21);
    for (const r of NAVAREA_REGIONS) {
      expect(r.shortLabel.length).toBeGreaterThan(0);
      expect(r.waters.length).toBeGreaterThan(0);
      expect(r.authority.length).toBeGreaterThan(0);
      expect(['automated', 'restricted', 'manual']).toContain(r.ingest);
      expect(typeof r.sourceUrl).toBe('string');
      expect(r.sourceUrl.indexOf('https://')).toBe(0);
      expect(r.sourceLabel.length).toBeGreaterThan(0);
    }
  });

  it('publishes an official coordinator link for every NAVAREA region', () => {
    expect(NAVAREA_REGIONS.filter((r) => r.sourceUrl).length).toBe(21);
    const sourceHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    for (const region of NAVAREA_REGIONS) {
      expect(sourceHtml).toContain('href="/navarea/' + region.id + '"');
      expect(sourceHtml).toContain('href="' + region.sourceUrl + '"');
      expect(sourceHtml).toContain(region.sourceLabel);
    }
    expect(sourceHtml).toContain('https://iho.int/en/navigation-warnings-on-the-web');
    expect(sourceHtml).toContain('original bulletin text when available');
  });

  it('classifies ingestion reliability per region', () => {
    const byId = Object.fromEntries(NAVAREA_REGIONS.map((r) => [r.id, r.ingest]));
    expect(byId).toEqual({
      I: 'automated', II: 'manual', III: 'automated', IV: 'automated', V: 'restricted',
      VI: 'manual', VII: 'automated', VIII: 'automated', IX: 'automated', X: 'automated',
      XI: 'automated', XII: 'automated', XIII: 'restricted', XIV: 'manual', XV: 'manual',
      XVI: 'manual', XVII: 'manual', XVIII: 'manual', XIX: 'automated', XX: 'restricted', XXI: 'restricted'
    });
  });

  it('builds the canonical /navarea/:id route inventory', () => {
    expect(canonicalPath('I')).toBe('/navarea/I');
    expect(canonicalPath('XXI')).toBe('/navarea/XXI');
    for (const r of NAVAREA_REGIONS) {
      expect(canonicalPath(r.id)).toBe('/navarea/' + r.id);
    }
  });

  it('maps ids to the navarea codes stored in nav_warnings', () => {
    expect(navareaCode('I')).toBe('NA I');
    expect(navareaCode('XXI')).toBe('NA XXI');
    expect(navareaMapHref('IV')).toBe('/?navarea=NA%20IV');
  });

  it('accepts only the 21 valid identifiers', () => {
    for (const id of EXPECTED_IDS) {
      expect(isValidNavareaId(id)).toBe(true);
    }
    expect(isValidNavareaId('XXII')).toBe(false);
    expect(isValidNavareaId('i')).toBe(false);
    expect(isValidNavareaId('')).toBe(false);
    expect(isValidNavareaId(7)).toBe(false);
  });

  it('normalizes stored navarea values to canonical ids', () => {
    expect(normalizeStoredNavarea('NA I')).toBe('I');
    expect(normalizeStoredNavarea('I')).toBe('I');
    expect(normalizeStoredNavarea('NAVAREA I')).toBe('I');
    expect(normalizeStoredNavarea('na xii')).toBe('XII');
    expect(normalizeStoredNavarea('NAVAREA IV')).toBe('IV');
    expect(normalizeStoredNavarea('XXII')).toBeNull();
    expect(normalizeStoredNavarea('')).toBeNull();
    expect(normalizeStoredNavarea(null)).toBeNull();
  });

  it('never attributes a warning to the wrong region', () => {
    expect(belongsToNavarea({ navarea: 'NA IV' }, 'IV')).toBe(true);
    expect(belongsToNavarea({ navarea: 'na iv' }, 'IV')).toBe(true);
    expect(belongsToNavarea({ navarea: 'NA V' }, 'IV')).toBe(false);
    expect(belongsToNavarea({ navarea: null }, 'IV')).toBe(false);
    expect(belongsToNavarea(null, 'IV')).toBe(false);
    expect(belongsToNavarea({ navarea: 'NA IV' }, 'XXII')).toBe(false);
  });

  it('renders each page with exactly one H1, its own metadata and breadcrumb links', () => {
    for (const r of NAVAREA_REGIONS) {
      const html = buildPageHtml(r);
      expect(html.split('<h1').length - 1).toBe(1);
      expect(html).toContain('<title>NAVAREA ' + r.id + ' Navigational Warnings | HELM.WARNING</title>');
      expect(html).toContain('rel="canonical" href="' + SITE_URL + '/navarea/' + r.id + '"');
      expect(html).toContain('href="/?navarea=NA%20' + r.id + '"');
      expect(html).toContain('class="nav-tab stacked active" href="/" aria-current="page"');
      expect(html).toContain('<span>HELM.WARNING</span>');
      expect(html).toContain('aria-label="Breadcrumb"');
      expect(html).toContain('{"id":"' + r.id + '","code":"NA ' + r.id + '"}');
      expect(html).toContain('Source status: <strong>' + feedStatus(r.id).label + '</strong>');
      expect(html).toContain('id="dataStatus"');
      expect(html).not.toContain('aggregates these broadcasts daily');
      expect(html).not.toContain('daily ingestion pipeline may not have run');
      expect(html).toContain('An empty list does not mean the waters are clear');
      expect(html).toContain('Official coordinator source: <a href="' + r.sourceUrl + '" target="_blank" rel="noopener noreferrer">' + r.sourceLabel + '</a>');
      expect(html).toContain('Original bulletin text is shown when it is available');
      for (const o of NAVAREA_REGIONS) {
        expect(html).toContain('href="/navarea/' + o.id + '"');
      }
    }
  });

  it('renders the combined /about page with the full source registry and settings', () => {
    const html = buildAboutPageHtml();
    expect(html.split('<h1').length - 1).toBe(1);
    expect(html).toContain('<title>About HELM.WARNING | NAVAREA Source Registry &amp; Maritime Safety Information</title>');
    expect(html).toContain('rel="canonical" href="' + SITE_URL + '/about"');
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain('id="source-registry"');
    // The combined page keeps the watch-theme settings.
    expect(html).toContain('class="theme-picker"');
    expect(html).toContain('class="nav-tab stacked active" href="/?tab=info" aria-current="page"');
    expect(html).toContain('<span>HELM.WARNING</span>');
    expect(html).toContain('data-theme-set="light"');
    expect(html).toContain("localStorage.getItem('hw-theme')");
    // And the safety disclaimer.
    expect(html).toContain('Safety notice');
    expect(html).toContain('not an official Maritime Safety Information (MSI) service');
    expect(html).toContain('Feed status below describes how HELM.WARNING collects data');
    expect(html).toContain('IHO coordinator directory');
    expect(html).not.toContain('Data is refreshed daily');
    expect(html).not.toContain('over 2 years of experience as Third Officer');
    for (const r of NAVAREA_REGIONS) {
      expect(html).toContain('class="source-card" href="/navarea/' + r.id + '"');
      expect(html).toContain('<span class="source-id">NAVAREA ' + r.id + '</span>');
      expect(html).toContain('<span class="source-label">' + r.shortLabel + '</span>');
      expect(html).toContain('<span class="source-authority">Coordinator: ' + r.authority + '</span>');
      expect(html).toContain('<span class="feed-badge ' + feedStatus(r.id).badge + '">' + feedStatus(r.id).label + '</span>');
      if (r.sourceUrl) {
        expect(html).toContain('<p class="source-portal">Source: <a href="' + r.sourceUrl + '" target="_blank" rel="noopener noreferrer">' + r.sourceLabel + '</a></p>');
      }
    }
    // The page is fully static: no client-side hydration hooks.
    expect(html).not.toContain('id="warningList"');
    expect(html).not.toContain('navarea-page.js');
    expect(html).not.toContain('id="navareaPageConfig"');
    expect((html.match(/class="source-portal"/g) || []).length).toBe(21);
    expect(html).toContain('Automated feeds: <strong>10</strong>');
    expect(html).toContain('Not reliable / restricted: <strong>4</strong>');
    expect(html).toContain('Manual entry only: <strong>7</strong>');
    // The merged page no longer references the retired /sources route.
    expect(html).not.toContain('href="/sources"');
  });

  it('builds a sitemap covering homepage, about, documentation and all 21 regional pages', () => {
    const xml = buildSitemapXml('2026-10-25');
    const locs = (xml.match(/<loc>/g) || []).length;
    expect(locs).toBe(31);
    expect(xml).toContain(SITE_URL + '/');
    expect(xml).toContain(SITE_URL + '/about');
    for (const path of PUBLIC_CONTENT_PATHS) {
      expect(xml).toContain('<loc>' + SITE_URL + path + '</loc>');
    }
    expect(xml).not.toContain(SITE_URL + '/sources');
    expect(xml).not.toContain('<changefreq>');
    expect(xml).not.toContain('<priority>');
    for (const r of NAVAREA_REGIONS) {
      expect(xml).toContain(SITE_URL + '/navarea/' + r.id);
    }
  });
});

describe('Public user manual', () => {
  it('publishes the current app instructions and safety limits', () => {
    const manual = readFileSync(new URL('../../public/manual/index.html', import.meta.url), 'utf8');
    const appHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect(manual).toContain('<link rel="canonical" href="https://navarea.helmology.com/manual">');
    for (const section of ['quick-start', 'map-workspace', 'regions', 'layers', 'symbols', 'warning-details', 'data-bank', 'voyage-planner', 'appearance', 'troubleshooting', 'safety']) {
      expect(manual).toContain('id="' + section + '"');
    }
    expect(manual).toContain('local storage');
    expect(manual).toContain('rhumb-line');
    expect(manual).toContain('NAVTEX or SafetyNET');
    expect(manual).toContain('not an official Maritime Safety Information service');
    expect(manual).toContain('map-layers-alt-base-voyager.png');
    expect(manual).toContain('modal-warning-details.png');
    expect(manual).toContain('"@type":"WebPage"');
    expect(manual).toContain('og:title');
    expect(appHtml).toContain('User Manual');
    expect(appHtml).toContain('href="/manual#quick-start"');
    expect(appHtml).toContain('<title>NAVAREA Warnings Map | HELM.WARNING</title>');
    expect(appHtml).toContain('Public NAVAREA Navigational Warning Records');
    expect(appHtml).not.toContain('Aggregated in-force navigational warnings across all 21 NAVAREA regions');
    expect(appHtml).not.toContain('creativecommons.org/licenses/by/4.0');
    expect(appHtml).toContain('original text when supplied by the source');
    expect(appHtml).toContain('A previously saved warning snapshot may remain available');
    expect(appHtml).toContain('href="#info-developer"');
  });
});

describe('First-visit onboarding', () => {
  it('teaches the current map workflow and links to the manual', () => {
    const onboarding = readFileSync(new URL('../../public/assets/js/onboarding.js', import.meta.url), 'utf8');
    const appHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect((onboarding.match(/eyebrow:/g) || []).length).toBe(5);
    expect(onboarding).toContain('manualLink: true');
    expect(onboarding).toContain('navareaOnboardingManualLink');
    expect(onboarding).toContain('Marker shape indicates the main hazard category');
    expect(onboarding).toContain('Data Bank');
    expect(appHtml).toContain('id="navareaOnboardingManualLink" href="/manual"');
    expect((appHtml.match(/data-onboarding-step="/g) || []).length).toBe(5);
    expect(appHtml).toContain('aria-valuemax="5"');
    expect(appHtml).toContain('id="navareaOnboardingCount" aria-live="polite">1 of 5');
  });
});

describe('Maritime guides', () => {
  it('publishes six distinct articles with canonical URLs and official references', () => {
    const guideIndex = readFileSync(new URL('../../public/guides/index.html', import.meta.url), 'utf8');
    const appHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect((guideIndex.match(/class="guide-card" data-guide-card/g) || []).length).toBe(6);
    const slugs = ['how-to-use-helm-warning', 'reading-warning-symbols', 'navigational-warnings-passage-planning', 'warning-coordinates-and-geometry', 'navarea-navtex-coastal-warnings', 'verifying-navigational-warnings'];
    for (const slug of slugs) {
      const article = readFileSync(new URL('../../public/guides/' + slug + '/index.html', import.meta.url), 'utf8');
      expect(article).toContain('rel="canonical"');
      const canonical = article.match(/<link rel="canonical" href="([^"]+)">/);
      expect(canonical?.[1]).toBeDefined();
      expect(canonical?.[1].endsWith('/')).toBe(false);
      expect(article).toContain('id="references"');
      expect(article).toContain('MSC.1/Circ.1310/Rev.2');
      expect(article).toContain('User Manual');
      expect(article).toContain('"@type":"Article"');
      expect(article).toContain('og:type" content="article');
      expect(article).toContain('datePublished');
      expect(article).not.toMatch(/in today.s|delve|tapestry|landscape|cutting-edge|game-changing|seamless|unlock the power|in conclusion/i);
    }
    expect(guideIndex).toContain('Filter guide titles and summaries');
    expect(guideIndex).toContain('NAVAREA warnings');
    expect(guideIndex).toContain('"@type":"CollectionPage"');
    expect(guideIndex).toContain('/guides/how-to-use-helm-warning');
    expect(guideIndex).toContain('/guides/verifying-navigational-warnings');
    for (const slug of ['reading-warning-symbols', 'warning-coordinates-and-geometry', 'navarea-navtex-coastal-warnings']) {
      const article = readFileSync(new URL('../../public/guides/' + slug + '/index.html', import.meta.url), 'utf8');
      expect(article).toContain('class="table-scroll" role="region"');
    }
    const guideCss = readFileSync(new URL('../../public/guides/guides.css', import.meta.url), 'utf8');
    expect(guideCss).toContain('overflow-x:auto');
    expect(appHtml).toContain("window.location.href='/guides'");
  });
});

describe('Warning detail pages', () => {
  it('derives warning slugs from canonical_id regardless of prefix', () => {
    expect(warningSlug('NAVAREA XI 0451/26')).toBe('0451-26');
    expect(warningSlug('NA IV 123/26')).toBe('123-26');
    expect(warningSlug('navarea xix 0648/26')).toBe('0648-26'); // prefix case does not matter
    expect(warningSlug('garbage')).toBeNull();
    expect(warningSlug(null)).toBeNull();
  });

  it('admits only active, region-matched warnings with valid ids and useful content', () => {
    const valid = {
      canonical_id: 'NAVAREA IV 1157/21',
      navarea: 'NA IV',
      status: 'active',
      title: 'Temporary exclusion zone',
      raw_text: 'Original NAVAREA bulletin text'
    };
    expect(isIndexableWarning('IV', valid)).toBe(true);
    expect(isIndexableWarning('IV', { ...valid, status: 'cancelled' })).toBe(false);
    expect(isIndexableWarning('V', valid)).toBe(false);
    expect(isIndexableWarning('IV', { ...valid, canonical_id: 'invalid' })).toBe(false);
    expect(isIndexableWarning('IV', { ...valid, title: '', raw_text: '', area_text: '' })).toBe(false);
    expect(isIndexableWarning('XXII', valid)).toBe(false);
    expect(isIndexableWarning('IV', null)).toBe(false);
  });

  it('builds stable detail paths under the regional route', () => {
    expect(warningDetailPath('XI', 'NAVAREA XI 0451/26')).toBe('/navarea/XI/warning/0451-26');
    expect(warningDetailPath('IV', 'NA IV 1157/21')).toBe('/navarea/IV/warning/1157-21');
    expect(warningDetailPath('IV', 'no-slug-here')).toBeNull();
    expect(() => warningDetailPath('XXII', 'NAVAREA XXII 1/26')).toThrow();
  });

  it('renders a fully static detail page with escaped original text', () => {
    const w = {
      canonical_id: 'NAVAREA IV 1157/21',
      title: 'Test <light> & buoy',
      raw_text: 'FULL <TEXT> & MORE\n1. LINE TWO',
      status: 'active',
      triage_tier: 'A',
      data_quality: 'EXPLICIT',
      categories: ['aton', 'ops'],
      issued_at: null, valid_from: null, valid_to: null, area_text: 'Gulf of Mexico'
    };
    const html = buildWarningPageHtml(NAVAREA_REGIONS[3], w);
    expect(html.split('<h1').length - 1).toBe(1);
    expect(html).toContain('rel="canonical" href="' + SITE_URL + '/navarea/IV/warning/1157-21"');
    expect(html).toContain('<meta name="robots" content="index, follow">');
    // Complete original text present in the initial HTML, properly escaped.
    expect(html).toContain('FULL &lt;TEXT&gt; &amp; MORE');
    expect(html).not.toContain('FULL <TEXT>');
    expect(html).toContain('href="/navarea/IV"');
    expect(html).toContain('href="/?navarea=NA%20IV"');
    expect(html).toContain('href="/about#source-registry"');
    expect(html).toContain('Warning record details');
    expect(html).toContain('AI Warning Analysis Prompt');
    expect(html).toContain('data-copy-warning-prompt');
    expect(html).toContain('FULL &lt;TEXT&gt; &amp; MORE');
    expect(html).toContain('Never guess a hemisphere');
    expect(html).toContain('warning-prompt.js');
    // No hydration scripts on prerendered detail pages.
    expect(html).not.toContain('supabase');
    expect(html).not.toContain('warning-detail.js');
  });

  it('renders the noindex hydration shell for non-prerendered warnings', () => {
    const html = buildWarningShellHtml();
    expect(html.split('<h1').length - 1).toBe(1);
    expect(html).toContain('<meta name="robots" content="noindex, follow">');
    expect(html).toContain('id="warningDetail"');
    expect(html).toContain('id="emptyState"');
    expect(html).toContain('id="errorState"');
    expect(html).toContain('warning-detail.js');
    expect(html).toContain('warning-prompt.js');
  });

  it('deduplicates detail URLs, rejects invalid paths and uses per-record lastmod', () => {
    const xml = buildSitemapXml('2026-12-07', [
      { path: '/navarea/IV/warning/0012-26', lastmod: '2026-12-06T12:00:00Z' },
      { path: '/navarea/IV/warning/0012-26', lastmod: '2026-12-06T12:00:00Z' },
      { path: '/warning-shell' },
      { path: '/navarea/XXII/warning/1-26' },
      { path: '/navarea/IV/warning/0013-26', lastmod: 'not-a-date' }
    ]);
    expect((xml.match(/<loc>/g) || []).length).toBe(33);
    expect(xml).toContain('<lastmod>2026-12-06</lastmod>');
    expect(xml).toContain(SITE_URL + '/navarea/IV/warning/0012-26');
    expect(xml).not.toContain('/warning-shell');
    expect(xml).not.toContain('/navarea/XXII/');
    expect(xml).toContain(SITE_URL + '/navarea/IV/warning/0013-26');
  });

  it('includes the manual and all six maritime guides in the sitemap', () => {
    const xml = buildSitemapXml('2026-12-08', []);
    expect(PUBLIC_CONTENT_PATHS).toHaveLength(8);
    expect(PUBLIC_CONTENT_PATHS.every((path) => !path.endsWith('/'))).toBe(true);
    for (const path of PUBLIC_CONTENT_PATHS) {
      expect(xml).toContain('<loc>' + SITE_URL + path + '</loc>');
    }
    const wrangler = JSON.parse(readFileSync(new URL('../../wrangler.jsonc', import.meta.url), 'utf8'));
    expect(wrangler.assets.html_handling).toBe('drop-trailing-slash');
    expect(xml.match(/<loc>/g) || []).toHaveLength(31);
    const robots = readFileSync(new URL('../../public/robots.txt', import.meta.url), 'utf8');
    expect(robots).toContain('Sitemap: ' + SITE_URL + '/sitemap.xml');
    expect(robots).toContain('Allow: /');
  });

  it('includes detail URLs in the sitemap when provided', () => {
    const xml = buildSitemapXml('2026-10-25', ['/navarea/XI/warning/0451-26', '/navarea/IV/warning/1157-21']);
    const locs = (xml.match(/<loc>/g) || []).length;
    expect(locs).toBe(33); // 31 base routes (home, about, docs and 21 regions) + 2 detail URLs
    expect(xml).toContain(SITE_URL + '/navarea/XI/warning/0451-26');
    expect(xml).toContain(SITE_URL + '/navarea/IV/warning/1157-21');
  });
});



describe('Warning detail HTML injection safety', () => {
  it('escapes warning identifiers in document metadata and serializes breadcrumb JSON-LD safely', () => {
    const hostileId = 'NAVAREA IV <script>alert(1)</script> 1157/21';
    const html = buildWarningPageHtml(NAVAREA_REGIONS[3], {
      canonical_id: hostileId,
      navarea: 'NA IV',
      status: 'active',
      title: 'Test warning',
      raw_text: 'Original bulletin text'
    });

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; 1157/21 | HELM.WARNING');
    expect(html).not.toContain('<title>' + hostileId);
    expect(html).not.toContain('</script><script>alert(1)</script>');

    const jsonLdMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(jsonLdMatch).not.toBeNull();
    const jsonLd = JSON.parse(jsonLdMatch[1]);
    expect(jsonLd.itemListElement[2].name).toBe(hostileId);
  });
});
