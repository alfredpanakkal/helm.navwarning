import { describe, expect, it } from 'vitest';
import { isCloudflarePreviewOrigin, parseSitemapUrls, validateIndexablePage } from './productionSeoAudit.mjs';

describe('production SEO audit helpers', () => {
  it('allows noindex-header exceptions only for HTTPS Cloudflare Workers preview origins', () => {
    expect(isCloudflarePreviewOrigin('https://622741c1-helm-navwarning.alfredpanakkal.workers.dev')).toBe(true);
    expect(isCloudflarePreviewOrigin('https://preview.example')).toBe(false);
    expect(isCloudflarePreviewOrigin('http://preview.alfredpanakkal.workers.dev')).toBe(false);
    expect(isCloudflarePreviewOrigin('https://workers.dev.evil.example')).toBe(false);
    expect(isCloudflarePreviewOrigin('not-a-url')).toBe(false);
  });

  it('parses unique canonical URLs from the production sitemap', () => {
    const xml = [
      '<urlset>',
      '<url><loc>https://navarea.helmology.com/</loc></url>',
      '<url><loc>https://navarea.helmology.com/navarea/IV/warning/1157-21</loc></url>',
      '</urlset>'
    ].join('');

    expect(parseSitemapUrls(xml, 'https://navarea.helmology.com')).toEqual([
      'https://navarea.helmology.com/',
      'https://navarea.helmology.com/navarea/IV/warning/1157-21'
    ]);
  });

  it('rejects duplicate, foreign-origin and query-string sitemap URLs', () => {
    const xml = [
      '<url><loc>https://navarea.helmology.com/</loc></url>',
      '<url><loc>https://navarea.helmology.com/</loc></url>',
      '<url><loc>https://other.example/page</loc></url>',
      '<url><loc>https://navarea.helmology.com/navarea/IV?source=test</loc></url>'
    ].join('');

    expect(() => parseSitemapUrls(xml, 'https://navarea.helmology.com')).toThrow(/duplicate|origin|query/i);
  });

  it('accepts an indexable warning response with a self-canonical', () => {
    const url = 'https://navarea.helmology.com/navarea/IV/warning/1157-21';
    const html = [
      '<link rel="canonical" href="' + url + '">',
      '<meta name="robots" content="index, follow">',
      '<h2>Original bulletin text</h2>',
      '<h2>Warning record details</h2>'
    ].join('');

    expect(validateIndexablePage({
      url,
      status: 200,
      responseUrl: url,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      html
    })).toEqual([]);
  });

  it('accepts additional valid robots directives alongside index and follow', () => {
    const url = 'https://navarea.helmology.com/';
    const html = [
      '<link rel="canonical" href="' + url + '">',
      '<meta name="robots" content="index, follow, max-image-preview:large">'
    ].join('');

    expect(validateIndexablePage({
      url,
      status: 200,
      responseUrl: url,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      html
    })).toEqual([]);
  });

  it('allows the explicit Cloudflare preview noindex header without changing canonical or robots metadata checks', () => {
    const url = 'https://navarea.helmology.com/';
    const previewUrl = 'https://preview.example/';
    const html = [
      '<link rel="canonical" href="' + url + '">',
      '<meta name="robots" content="index, follow">'
    ].join('');
    const previewInput = {
      url,
      fetchUrl: previewUrl,
      status: 200,
      responseUrl: previewUrl,
      headers: new Headers({
        'content-type': 'text/html',
        'x-robots-tag': 'noindex'
      }),
      html,
      allowNoindexHeader: true
    } as Parameters<typeof validateIndexablePage>[0] & { allowNoindexHeader: true };

    expect(validateIndexablePage(previewInput)).toEqual([]);
  });

  it('rejects X-Robots-Tag nofollow on production pages', () => {
    const url = 'https://navarea.helmology.com/';
    const html = [
      '<link rel="canonical" href="' + url + '">',
      '<meta name="robots" content="index, follow">'
    ].join('');
    const issues = validateIndexablePage({
      url,
      status: 200,
      responseUrl: url,
      headers: new Headers({
        'content-type': 'text/html',
        'x-robots-tag': 'nofollow'
      }),
      html
    });

    expect(issues).toContain('X-Robots-Tag header contains nofollow');
  });

  it('detects noindex headers, wrong canonicals and missing warning content', () => {
    const url = 'https://navarea.helmology.com/navarea/IV/warning/1157-21';
    const issues = validateIndexablePage({
      url,
      status: 200,
      responseUrl: url,
      headers: new Headers({
        'content-type': 'text/html',
        'x-robots-tag': 'noindex, follow'
      }),
      html: '<link rel="canonical" href="https://navarea.helmology.com/navarea/IV">'
    });

    expect(issues).toContain('X-Robots-Tag header contains noindex');
    expect(issues.join(' ')).toMatch(/canonical|robots|bulletin|record/i);
  });
});
