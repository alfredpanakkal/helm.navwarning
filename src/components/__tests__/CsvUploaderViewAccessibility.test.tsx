// src/components/__tests__/CsvUploaderViewAccessibility.test.tsx
// Accessibility verification for CsvUploaderView tabs (Task 4)

import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { CsvUploaderView } from '../CsvUploaderView';

describe('CsvUploaderView Accessibility (Task 4)', () => {
  it('renders tablist with accessible label and 4 tab triggers', () => {
    const html = renderToString(<CsvUploaderView onCommitWarnings={vi.fn()} />);

    // 1. Tablist role and label
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Import methods"');

    // 2. All 4 deterministic/structured import tabs exist.
    const tabIds = ['markdown', 'paste', 'file', 'api'];
    tabIds.forEach((id) => {
      expect(html).toContain(`id="import-tab-${id}"`);
      expect(html).toContain(`aria-controls="import-panel-${id}"`);
    });

    // 3. Deterministic Markdown is the default active tab.
    expect(html).toMatch(/id="import-tab-markdown"[^>]*role="tab"[^>]*tabindex="0"[^>]*aria-selected="true"/);

    // 4. Inactive tabs have aria-selected="false" and tabIndex="-1"
    ['paste', 'file', 'api'].forEach((id) => {
      expect(html).toMatch(new RegExp(`id="import-tab-${id}"[^>]*role="tab"[^>]*tabindex="-1"[^>]*aria-selected="false"`));
    });

    // 5. Active Markdown tabpanel remains labelled and keyboard-focusable.
    expect(html).toContain('id="import-panel-markdown"');
    expect(html).toMatch(/id="import-panel-markdown"[^>]*role="tabpanel"[^>]*tabindex="0"[^>]*aria-labelledby="import-tab-markdown"/);
  });
});
