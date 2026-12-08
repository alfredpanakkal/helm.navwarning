import { test, expect, type Page } from '@playwright/test';

const SUPABASE_ORIGIN = 'https://ocqpfbkuiomzhbxxvemi.supabase.co';

const warningFixture = {
  warning_id: '11111111-1111-4111-8111-111111111111',
  canonical_id: 'CLS-TEST-1/26',
  navarea: 'NA VIII',
  title: 'CLS layout attribution fixture',
  area_text: 'Test area in the Indian Ocean',
  categories: ['general'],
  severity: 'moderate',
  status: 'active',
  triage_tier: 'A',
  data_quality: 'EXPLICIT',
  valid_from: '2026-11-15T00:00:00Z',
  valid_to: null,
  geom_id: 'cls-test-geometry-1',
  feature_type: 'POINT',
  buffer_nm: 0,
  corridor_half_width_nm: 0,
  geojson_blob: { type: 'Point', coordinates: [75, 10] },
};

const bulletinFixture = {
  id: '11111111-1111-4111-8111-111111111111',
  raw_text: 'CLS layout attribution fixture bulletin',
  issued_at: '2026-11-15T00:00:00Z',
  parsing_method: 'RULE',
  qa_flags: [],
};

async function installStablePublicFixtures(page: Page) {
  await page.route(`${SUPABASE_ORIGIN}/rest/v1/**`, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, HEAD, OPTIONS',
          'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, accept-profile, content-profile, range, range-unit, prefer',
          'access-control-expose-headers': 'content-range',
        },
      });
      return;
    }
    const table = new URL(route.request().url()).pathname.split('/').pop();
    const rows = table === 'nav_warnings_active_spatial'
      ? [warningFixture]
      : table === 'nav_warnings'
        ? [bulletinFixture]
        : [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, HEAD, OPTIONS',
        'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, accept-profile, content-profile, range, range-unit, prefer',
        'access-control-expose-headers': 'content-range',
        'content-range': rows.length ? `0-${rows.length - 1}/${rows.length}` : '*/0',
      },
      body: JSON.stringify(rows),
    });
  });

  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.route('https://tiles.openseamap.org/**', (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem('hw-navarea-onboarding-v1', 'complete');

    type ShiftRecord = {
      value: number;
      hadRecentInput: boolean;
      startTime: number;
      sources: Array<{
        selector: string;
        previousRect: DOMRectJSON;
        currentRect: DOMRectJSON;
      }>;
    };
    type DOMRectJSON = { x: number; y: number; width: number; height: number };

    const records: ShiftRecord[] = [];
    const rect = (value: DOMRect): DOMRectJSON => ({
      x: Math.round(value.x * 10) / 10,
      y: Math.round(value.y * 10) / 10,
      width: Math.round(value.width * 10) / 10,
      height: Math.round(value.height * 10) / 10,
    });
    const selectorFor = (element: Element): string => {
      if (element.id) return `#${element.id}`;
      const classes = Array.from(element.classList).slice(0, 3);
      return element.tagName.toLowerCase() + classes.map((name) => `.${name}`).join('');
    };

    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean; } & {
          sources?: Array<{ node: Node | null; previousRect: DOMRect; currentRect: DOMRect }>;
        }>) {
          records.push({
            value: entry.value,
            hadRecentInput: entry.hadRecentInput,
            startTime: entry.startTime,
            sources: (entry.sources || []).map((source) => ({
              selector: source.node instanceof Element ? selectorFor(source.node) : '(detached)',
              previousRect: rect(source.previousRect),
              currentRect: rect(source.currentRect),
            })),
          });
        }
      });
      observer.observe({ type: 'layout-shift', buffered: true });
      Object.defineProperty(window, '__navareaLayoutShifts', {
        configurable: false,
        value: records,
      });
    } catch {
      Object.defineProperty(window, '__navareaLayoutShifts', {
        configurable: false,
        value: null,
      });
    }
  });
}

test.describe('public portal CLS diagnostics', () => {
  for (const viewport of [
    { name: 'mobile', width: 390, height: 844 },
    { name: 'desktop', width: 1440, height: 900 },
  ]) {
    test(`attributes layout shifts on ${viewport.name} viewport`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await installStablePublicFixtures(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      await page.waitForFunction(() =>
        Boolean((window as Window & { hwMap?: unknown }).hwMap),
        undefined,
        { timeout: 30_000 },
      );
      await page.waitForTimeout(2_000);

      const report = await page.evaluate(() => {
        const box = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const bounds = element.getBoundingClientRect();
          return {
            x: Math.round(bounds.x * 10) / 10,
            y: Math.round(bounds.y * 10) / 10,
            width: Math.round(bounds.width * 10) / 10,
            height: Math.round(bounds.height * 10) / 10,
          };
        };
        const shifts = (window as Window & {
          __navareaLayoutShifts?: Array<{
            value: number;
            hadRecentInput: boolean;
            startTime: number;
            sources: Array<{
              selector: string;
              previousRect: { x: number; y: number; width: number; height: number };
              currentRect: { x: number; y: number; width: number; height: number };
            }>;
          }> | null;
        }).__navareaLayoutShifts;

        return {
          observerSupported: Array.isArray(shifts),
          viewport: { width: window.innerWidth, height: window.innerHeight },
          boxes: {
            header: box('.site-header'),
            pageHeader: box('.map-top-section'),
            workspace: box('.public-warning-workspace'),
            mapContainer: box('.map-container'),
            map: box('#map'),
            footer: box('.site-footer'),
          },
          shifts: shifts || [],
          cumulativeShiftScore: (shifts || [])
            .filter((entry) => !entry.hadRecentInput)
            .reduce((total, entry) => total + entry.value, 0),
        };
      });

      console.log(`[CLS ${viewport.name}] ${JSON.stringify(report)}`);
      expect(report.observerSupported, 'Chromium must support layout-shift attribution').toBe(true);
      expect(report.boxes.mapContainer, 'map container must exist for geometry attribution').not.toBeNull();
      expect(report.shifts.every((entry) =>
        Number.isFinite(entry.value) && entry.sources.every((source) =>
          source.selector.length > 0
        )
      )).toBe(true);
      expect(
        report.cumulativeShiftScore,
        `${viewport.name} cumulative layout shift must remain below 0.1: ${JSON.stringify(report.shifts)}`,
      ).toBeLessThan(0.1);
    });
  }
});
