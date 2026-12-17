import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseJsonLdBlocks } from './structuredData.mjs';
import { buildAboutPageHtml } from './navareaConfig.mjs';

describe('public structured data', () => {
  it('parses the homepage JSON-LD graph and describes Dataset access and source terms accurately', () => {
    const homepage = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const blocks = parseJsonLdBlocks(homepage);
    const graph = blocks.flatMap((block) => Array.isArray(block['@graph']) ? block['@graph'] : [block]);
    const dataset = graph.find((entry) => entry['@type'] === 'Dataset');

    expect(dataset).toBeDefined();
    expect(dataset.conditionsOfAccess).toContain('source terms and reuse requirements vary by coordinator');
    expect(dataset.usageInfo).toBe('https://navarea.helmology.com/about#data-licensing');
    // Do not claim a single license for aggregated third-party bulletin text.
    expect(dataset.license).toBeUndefined();
  });

  it('documents third-party bulletin rights on the public About page', () => {
    const about = buildAboutPageHtml();

    expect(about).toContain('id="data-licensing"');
    expect(about).toContain('does not grant a blanket license');
    expect(about).toContain('issuing authority or source');
  });

  it('rejects malformed JSON-LD rather than silently ignoring it', () => {
    const html = '<script type="application/ld+json">{invalid json}</script>';

    expect(() => parseJsonLdBlocks(html)).toThrow(/JSON-LD block 1 is invalid/);
  });
});
