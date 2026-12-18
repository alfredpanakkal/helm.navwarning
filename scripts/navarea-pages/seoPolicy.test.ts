import { describe, expect, it } from 'vitest';
import { validateSeoPolicy } from './seoPolicy.mjs';

describe('public SEO indexing policy', () => {
  const valid = {
    siteUrl: 'https://navarea.helmology.com',
    robotsText: [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin.html',
      'Disallow: /admin/',
      'Disallow: /admin',
      'Sitemap: https://navarea.helmology.com/sitemap.xml',
      ''
    ].join('\n'),
    headersText: [
      '/*',
      '  X-Content-Type-Options: nosniff',
      '  Referrer-Policy: strict-origin-when-cross-origin',
      '',
      '/admin.html',
      '  X-Frame-Options: DENY',
      '  X-Robots-Tag: noindex, nofollow, noarchive',
      '',
      '/console.html',
      '  X-Frame-Options: DENY',
      '  X-Robots-Tag: noindex, nofollow, noarchive',
      ''
    ].join('\n'),
    publicPaths: [
      '/',
      '/about',
      '/manual',
      '/guides',
      '/navarea/IV',
      '/navarea/IV/warning/1157-21'
    ]
  };

  it('accepts the intended public crawl policy and private shell exclusions', () => {
    expect(validateSeoPolicy(valid)).toEqual([]);
  });

  it('rejects robots rules that block public NAVAREA and documentation pages', () => {
    const input = {
      ...valid,
      robotsText: valid.robotsText + 'Disallow: /navarea/\nDisallow: /manual\n'
    };

    expect(validateSeoPolicy(input)).toEqual(expect.arrayContaining([
      expect.stringContaining('/navarea'),
      expect.stringContaining('/manual')
    ]));
  });

  it('rejects a global noindex header that would suppress public pages', () => {
    const input = {
      ...valid,
      headersText: valid.headersText.replace('/*\n', '/*\n  X-Robots-Tag: noindex, nofollow\n')
    };

    expect(validateSeoPolicy(input)).toEqual(expect.arrayContaining([
      expect.stringContaining('global')
    ]));
  });

  it('requires one canonical sitemap declaration for the production origin', () => {
    const input = {
      ...valid,
      robotsText: valid.robotsText.replace('https://navarea.helmology.com/sitemap.xml', 'https://wrong.example/sitemap.xml')
    };

    expect(validateSeoPolicy(input)).toEqual(expect.arrayContaining([
      expect.stringContaining('Sitemap')
    ]));
  });

  it('detects robots disallow patterns with wildcard path segments', () => {
    const input = {
      ...valid,
      robotsText: valid.robotsText + 'Disallow: /navarea/*/warning/\\n'
    };

    expect(validateSeoPolicy(input)).toEqual(expect.arrayContaining([
      expect.stringContaining('/navarea/IV/warning/1157-21')
    ]));
  });

  it('detects X-Robots-Tag noindex patterns with wildcard path segments', () => {
    const input = {
      ...valid,
      headersText: valid.headersText + '\\n/navarea/*/warning/*\\n  X-Robots-Tag: noindex, nofollow\\n'
    };

    expect(validateSeoPolicy(input)).toEqual(expect.arrayContaining([
      expect.stringContaining('/navarea/IV/warning/1157-21')
    ]));
  });
});
