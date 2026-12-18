import { describe, expect, it } from 'vitest';
import { findMissingSitemapWarningUrls } from './sitemapInventory.mjs';

describe('generated warning sitemap inventory', () => {
  it('accepts a sitemap containing every generated warning page', () => {
    const generated = [
      'https://navarea.helmology.com/navarea/IV/warning/1157-21',
      'https://navarea.helmology.com/navarea/XIX/warning/0648-26'
    ];

    expect(findMissingSitemapWarningUrls(generated, generated)).toEqual([]);
  });

  it('reports generated warning pages omitted from the sitemap', () => {
    const generated = [
      'https://navarea.helmology.com/navarea/IV/warning/1157-21',
      'https://navarea.helmology.com/navarea/XIX/warning/0648-26'
    ];
    const sitemap = [generated[0]];

    expect(findMissingSitemapWarningUrls(sitemap, generated)).toEqual([generated[1]]);
  });

  it('does not report duplicate generated paths more than once', () => {
    const url = 'https://navarea.helmology.com/navarea/IV/warning/1157-21';

    expect(findMissingSitemapWarningUrls([], [url, url])).toEqual([url]);
  });
});
