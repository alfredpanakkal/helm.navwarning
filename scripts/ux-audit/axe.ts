import axe from 'axe-core';
import type { Page } from '@playwright/test';

export interface AxeViolationSummary {
  id: string;
  impact: string | null;
  help: string;
  nodes: Array<{ target: string[]; failureSummary: string | null }>;
}

/** Runs the WCAG 2.0–2.2 A/AA rule set in the current page. */
export async function scanAxe(page: Page): Promise<AxeViolationSummary[]> {
  const loaded = await page.evaluate(() => Boolean((window as any).axe?.run));
  if (!loaded) {
    await page.addScriptTag({ content: axe.source });
  }

  return page.evaluate(async () => {
    const results = await (window as any).axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'],
      },
    });
    return results.violations.map((violation: any) => ({
      id: violation.id,
      impact: violation.impact ?? null,
      help: violation.help,
      nodes: violation.nodes.map((node: any) => ({
        target: node.target,
        failureSummary: node.failureSummary ?? null,
      })),
    }));
  });
}
