import { test, expect, type Page } from '@playwright/test';
import { scanAxe } from '../axe';

/**
 * Sprint 0 smoke suite: guards docs/ux-audit/do-not-break.md.
 *
 * The console map remains public read-only; administrative views remain
 * read-only until a verified admin session is established. Unauthenticated
 * tests guard that distinction and ensure client-side flags cannot unlock it.
 *
 * Authenticated regression tests sign in through the same UI a human uses.
 * They are skipped locally unless E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD
 * are configured; the CI workflow explicitly requires both credentials.
 *
 * page.evaluate payloads are passed as strings on purpose (a function literal
 * breaks under the tsx/esbuild toolchain used for the capture driver).
 */

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? '';
const hasAdminCredentials = ADMIN_EMAIL.length > 0 && ADMIN_PASSWORD.length > 0;

type PageErrors = string[];

function watchPageErrors(page: Page): PageErrors {
  const errors: PageErrors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

async function openApp(page: Page, hash?: string) {
  await page.goto(hash ? `/console.html${hash}` : '/console.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#main-content', { timeout: 60_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

async function signInAdmin(page: Page) {
  await page.getByRole('button', { name: /^Sign in$/i }).click();
  const dialog = page.getByRole('dialog', { name: /Admin access gate/i });
  await expect(dialog).toBeVisible();
  await dialog.locator('input[type="email"]').fill(ADMIN_EMAIL);
  await dialog.locator('input[type="password"]').fill(ADMIN_PASSWORD);
  await dialog.getByRole('button', { name: /Unlock admin mode/i }).click();
  await expect(page.getByRole('button', { name: 'Sign out of admin session' }))
    .toBeVisible({ timeout: 60_000 });
}

async function matchingCount(page: Page): Promise<number> {
  const text = (await page.evaluate('document.body.innerText')) as string;
  const match = text.match(/Matching: (\d+)/);
  expect(match, 'Data Bank "Matching:" counter should be visible').not.toBeNull();
  return Number(match![1]);
}

// Console views are buttons in the desktop navigation rail and menu items on
// mobile. Keep one helper so the same interaction works at every test viewport.
const CONSOLE_VIEWS = [
  'Map View',
  'Data Bank',
  'Sources',
  'Pipeline',
  'Manual Parser',
  'Bulk Import',
  'Audit Log',
  'Evidence',
  'Supabase Server',
] as const;
type ConsoleView = (typeof CONSOLE_VIEWS)[number];

async function goTab(page: Page, name: ConsoleView) {
  const desktopNav = page.getByRole('navigation', { name: 'Console sections and views' });
  if (await desktopNav.isVisible()) {
    await desktopNav.getByRole('button', { name, exact: true }).click();
    return;
  }

  await page.getByRole('button', { name: 'Open console menu' }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

/**
 * Task 3 fix round: smart-sort presets and quick filters moved into the
 * collapsed "More filters" secondary panel on the v2 path. Idempotent.
 */
async function openMoreFilters(page: Page) {
  const button = page.getByRole('button', { name: /^More filters$/ });
  if ((await button.getAttribute('aria-expanded')) !== 'true') {
    await button.click();
  }
}

test.describe('access gate (unauthenticated)', () => {
  test('admin views stay read-only while the map remains public', async ({ page }) => {
    const errors = watchPageErrors(page);

    for (const hash of ['#/sources', '#/databank', '#/ingest/sources', '#/warnings/list', '#/trace/generations', '#/system/supabase']) {
      await openApp(page, hash);
      await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /^Sign in$/i })).toBeVisible();
    }

    for (const hash of ['#/map', '#/warnings/map']) {
      await openApp(page, hash);
      await expect(page.locator('#main-content')).toBeVisible();
      await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeHidden();
      await expect(page.getByRole('button', { name: /^Sign in$/i })).toBeVisible();
    }

    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('client-side flags never grant admin access (spoof resistance)', async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem('helm_admin_mode', 'true');
      sessionStorage.setItem('helm_admin_token', 'audit-payload');
      localStorage.setItem('hwUI', 'classic');
    });

    await openApp(page, '#/databank');

    await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeVisible();
    // The App must purge the spoofable legacy flags on mount.
    await expect
      .poll(async () => page.evaluate('JSON.stringify({ m: localStorage.getItem("helm_admin_mode"), t: sessionStorage.getItem("helm_admin_token"), u: localStorage.getItem("hwUI") })'))
      .toBe(JSON.stringify({ m: null, t: null, u: null }));

    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('Admin Sign In opens the Supabase login modal; no client-side unlock exists', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page, '#/databank');

    await page.getByRole('button', { name: /^Sign in$/i }).click();
    await expect(page.getByRole('dialog', { name: /Admin access gate/i })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();

    // Cancel via Escape; the gate must still be active afterwards.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /Admin access gate/i })).toBeHidden();
    await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeVisible();

    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('header tabs stay navigable while locked and switch selection', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);

    const nav = page.getByRole('navigation', { name: 'Console sections and views' });
    for (const section of ['Warnings', 'Ingest', 'Trace', 'System']) {
      await expect(nav.getByRole('button', { name: section, exact: true })).toBeVisible();
    }
    await expect(nav.getByRole('button', { name: 'Map View', exact: true }))
      .toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('button', { name: 'Data Bank', exact: true })).toBeVisible();

    await goTab(page, 'Data Bank');
    await expect(nav.getByRole('button', { name: 'Data Bank', exact: true }))
      .toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('button', { name: 'Warnings', exact: true }))
      .toHaveAttribute('aria-current', 'true');
    await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeVisible();

    await goTab(page, 'Sources');
    await expect(nav.getByRole('button', { name: 'Sources', exact: true }))
      .toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('button', { name: 'Ingest', exact: true }))
      .toHaveAttribute('aria-current', 'true');
    await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeVisible();

    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('hash routes select their tab but content stays gated (constraint: gate wins)', async ({ page }) => {
    const errors = watchPageErrors(page);
    // Legacy single-segment alias (no slash) keeps working.
    await openApp(page, '#sources');
    const nav = page.getByRole('navigation', { name: 'Console sections and views' });
    await expect(nav.getByRole('button', { name: 'Sources', exact: true }))
      .toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('button', { name: 'Ingest', exact: true }))
      .toHaveAttribute('aria-current', 'true');
    await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeVisible();

    // New two-segment grammar.
    await openApp(page, '#/warnings/list');
    await expect(nav.getByRole('button', { name: 'Data Bank', exact: true }))
      .toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('button', { name: 'Warnings', exact: true }))
      .toHaveAttribute('aria-current', 'true');
    await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('ui path (v2 always)', () => {
  test('a stale hwUI=classic flag is purged and the legacy path never renders', async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem('hwUI', 'classic');
    });
    await openApp(page);

    // The retired classic path must not be mounted at all.
    expect(await page.locator('[data-ui-render-path="legacy"]').count()).toBe(0);
    await expect
      .poll(() => page.evaluate('localStorage.getItem("hwUI")'))
      .toBeNull();

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('data bank (authenticated)', () => {
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('filters, quick filters, search, empty state and reset still work', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    await goTab(page, 'Data Bank');
    await expect(page.locator('#databank-table-header')).toBeVisible();

    expect(await matchingCount(page)).toBe(5);

    // Quick filters live in the collapsed More filters panel (Task 3 fix).
    await openMoreFilters(page);

    // Quick filter: the "Unverified (n)" pill narrows the result set without
    // breaking the table — see finding F-01 in docs/ux-audit/inventory.md.
    await page.getByRole('button', { name: /^Unverified \(\d+\)/ }).click();
    expect(await matchingCount(page)).toBeLessThan(5);

    await page.getByRole('button', { name: /^All \(\d+\)/ }).click();
    expect(await matchingCount(page)).toBe(5);

    await page.getByRole('button', { name: /^With Coords/ }).click();
    expect(await matchingCount(page)).toBe(5);

    await page.getByRole('button', { name: /^All \(\d+\)/ }).click();
    expect(await matchingCount(page)).toBe(5);

    const search = page.locator('input[placeholder="Search records by ID, text, area, coords..."]');
    await search.fill('014');
    expect(await matchingCount(page)).toBe(2);

    await search.fill('zzzz-no-match-zzzz');
    // The mobile list (md:hidden) and the desktop table (hidden md:block) each
    // render an empty state; assert the desktop one, which is visible at 1440px.
    const desktopEmptyState = page
      .locator('div[class*="md:block"]')
      .filter({ hasText: 'No Navigational Warnings Found' });
    await expect(desktopEmptyState).toBeVisible();
    // innerText only reports visible text, so this proves the empty state is
    // actually rendered.
    const bodyText = (await page.evaluate('document.body.innerText')) as string;
    expect(bodyText).toContain('NO NAVIGATIONAL WARNINGS FOUND');

    await search.fill('');
    expect(await matchingCount(page)).toBe(5);

    const navareaValues = (await page.evaluate(
      "JSON.stringify([...document.querySelectorAll('#databank-navarea-filter option')].map(o => o.value).filter(v => v !== 'ALL'))",
    )) as string;
    const navareas: string[] = JSON.parse(navareaValues);
    expect(navareas.length).toBeGreaterThan(0);
    // Seed data: NAVAREA I holds 2 of the 5 published warnings.
    await page.locator('#databank-navarea-filter').selectOption(navareas.includes('I') ? 'I' : navareas[0]);
    const filtered = await matchingCount(page);
    expect(filtered).toBeGreaterThanOrEqual(1);
    expect(filtered).toBeLessThan(5);

    await page.locator('button[title="Reset all filters"]').click();
    expect(await matchingCount(page)).toBe(5);

    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('Smart Sort presets and column sort headers keep working', async ({ page }) => {
    test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    await goTab(page, 'Data Bank');
    await expect(page.locator('#databank-table-header')).toBeVisible();

    // The smart-sort dropdown + direction toggle live in the collapsed
    // More filters panel; open it first.
    await openMoreFilters(page);

    const presets = ['urgency', 'recency', 'navarea', 'quality', 'custom'];
    for (const preset of presets) {
      await page.locator('#databank-sort').selectOption(preset);
      expect(await matchingCount(page)).toBe(5);
      await expect(page.locator('#databank-table-header')).toBeVisible();
    }

    // aria-sort lives on the sortable button itself (grid header, not a <th>),
    // and the button title changes once the column becomes active.
    const areaHeader = page.locator('#databank-table-header button').filter({ hasText: 'AREA' });
    await areaHeader.click();
    const first = await areaHeader.getAttribute('aria-sort');
    expect(['ascending', 'descending']).toContain(first);

    await areaHeader.click();
    const flipped = await areaHeader.getAttribute('aria-sort');
    expect(['ascending', 'descending']).toContain(flipped);
    expect(flipped).not.toBe(first);

    await page.locator('button[title="Toggle sort direction"]').click();
    expect(await matchingCount(page)).toBe(5);

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('data bank review list (mobile)', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('uses readable mobile cards, avoids page overflow and keeps card actions touch-sized', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    await goTab(page, 'Data Bank');

    const mobileList = page.getByTestId('databank-mobile-warning-list');
    await expect(mobileList).toBeVisible();
    await expect(page.getByTestId('databank-mobile-warning-card').first()).toBeVisible();

    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(layout.scrollWidth, 'mobile Data Bank must not create horizontal page overflow')
      .toBeLessThanOrEqual(layout.clientWidth);

    const actionHeights = await mobileList.locator('button:not(.touch-hit)').evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().height),
    );
    expect(actionHeights.length).toBeGreaterThan(0);
    expect(actionHeights.every((height) => height >= 44), 'mobile card controls must be at least 44px high')
      .toBe(true);

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('map (authenticated)', () => {
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('drawer, layer toggles, base cartography, go-to-coordinates and fit bounds', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    await expect(page.locator('button[title="Collapse active warnings drawer"]')).toBeVisible();

    await page.locator('button[title="Collapse active warnings drawer"]').click();
    await expect(page.locator('button[title="Expand active warnings drawer"]')).toBeVisible();
    await page.locator('button[title="Expand active warnings drawer"]').click();
    await expect(page.locator('button[title="Collapse active warnings drawer"]')).toBeVisible();

    const voyagerIsActive = () =>
      page.evaluate(
        "(() => { const b = document.querySelector('button[title=\"CARTO Voyager\"]'); return b ? b.className.includes('bg-gw-primary') : false; })()",
      );

    expect(await voyagerIsActive()).toBe(false);
    await page.locator('button[title="CARTO Voyager"]').click();
    await expect.poll(voyagerIsActive).toBe(true);
    await page.locator('button[title="ESRI Ocean Base"]').click();

    // Anchored on the public label prefix only — never on Leaflet pane
    // identifiers (constraint 10; the pane-ID cleanup must not fail this test,
    // see do-not-break.md §3.7).
    const soundingsCheckbox = page
      .locator('label')
      .filter({ hasText: /^Ocean Soundings/ })
      .first()
      .locator('input[type="checkbox"]');
    const before = await soundingsCheckbox.isChecked();
    await soundingsCheckbox.click();
    await expect.poll(() => soundingsCheckbox.isChecked()).not.toBe(before);
    await soundingsCheckbox.click();

    const jumpInput = page.locator('input[placeholder^="e.g. 55-23.90N"]');
    await expect(jumpInput).toBeVisible();
    await jumpInput.fill('55.3983, 3.8116');
    await page.getByRole('button', { name: /^Go$/ }).click();
    await expect(page.getByText(/Focused: /).first()).toBeVisible();

    await jumpInput.fill('definitely-not-coordinates');
    await page.getByRole('button', { name: /^Go$/ }).click();
    await expect(page.locator('div.text-rose-800').first()).toBeVisible();

    await page.locator('button[title="Fit viewport to all active warnings"]').click();
    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('warning details (authenticated)', () => {
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('details modal opens, shows technical fields and isolates a single message', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);

    await page.locator('aside').getByText(/^Details/).first().click();
    await expect(page.locator('button[title="Close modal (Esc)"]')).toBeVisible();

    await expect(page.getByText(/Pub:/).first()).toBeVisible();
    await expect(page.getByText('Export Geometry').first()).toBeVisible();

    await page.getByRole('button', { name: 'Show Only This Message' }).click();
    await expect(page.getByRole('tab', { name: /^Map View/i })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('Isolation Mode Active:')).toBeVisible();

    await page.getByRole('button', { name: 'Show All Warnings' }).click();
    await expect(page.getByText('Isolation Mode Active:')).toBeHidden();

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('sources (authenticated)', () => {
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('registry counters, verification badges and worker action are present', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    await goTab(page, 'Sources');

    await expect(page.getByText('NAVWARN Candidate Discovery Registry')).toBeVisible();
    await expect(page.getByText('Verified Endpoints')).toBeVisible();
    await expect(page.getByText('Unverified Coverage')).toBeVisible();
    await expect(page.getByRole('button', { name: /Run Worker/ }).first()).toBeEnabled();

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('admin gate (mobile)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('public map remains read-only and admin quick-nav destinations stay gated', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);

    await page.getByRole('button', { name: 'Open console menu' }).click();
    await page.getByRole('menuitem', { name: 'Map View', exact: true }).click();
    await expect(page.locator('#main-content')).toBeVisible();
    await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeHidden();

    for (const label of ['Pipeline', 'Audit Log', 'Supabase Server'] as const) {
      await page.getByRole('button', { name: 'Open console menu' }).click();
      await page.getByRole('menuitem', { name: label, exact: true }).click();
      await expect(page.getByText('Console Read-Only Mode', { exact: true })).toBeVisible();
    }

    // The only recovery path is the real login modal.
    await page.getByRole('button', { name: /^Sign in$/i }).click();
    await expect(page.getByRole('dialog', { name: /Admin access gate/i })).toBeVisible();

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('admin views (authenticated)', () => {
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('all six admin views render for an authenticated session', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);

    const views: Array<[ConsoleView, string]> = [
      ['Pipeline', 'CANDIDATE DISCOVERY & INGESTION TOOLS'],
      ['Manual Parser', 'MANUAL WARNING PARSER & OVERRIDE WORKFLOW'],
      ['Bulk Import', 'BULK INGESTION & NAVAREA IMPORTER'],
      ['Audit Log', 'ATOMIC GENERATION POINTER INSPECTOR'],
      ['Evidence', 'PRIVATE OBJECT STORAGE EVIDENCE LOCKER'],
      ['Supabase Server', 'Supabase Database Server Hub'],
    ];

    for (const [tab, heading] of views) {
      await goTab(page, tab);
      await expect(page.getByText(heading).first()).toBeVisible();
    }

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('resilience (authenticated)', () => {
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('sync live feeds fails gracefully without server credentials', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    await goTab(page, 'Data Bank');

    await page.getByRole('button', { name: /Sync Live Feeds/ }).click();
    await expect(page.getByRole('button', { name: /Sync Live Feeds/ })).toBeEnabled({ timeout: 30_000 });
    await expect(page.locator('#databank-table-header')).toBeVisible();
    expect(await matchingCount(page)).toBe(5);

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('320px console reflow and accessibility (authenticated)', () => {
  test.use({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true });
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('all primary console tabs reflow without serious WCAG A/AA violations', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);

    for (const tab of [
      'Map View',
      'Data Bank',
      'Sources',
      'Pipeline',
      'Manual Parser',
      'Bulk Import',
      'Evidence',
      'Supabase Server',
    ] as const) {
      await goTab(page, tab);
      const dimensions = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      const offenders = dimensions.scrollWidth > dimensions.clientWidth
        ? await page.evaluate(() => Array.from(document.querySelectorAll('*'))
            .map((el) => ({ el, rect: el.getBoundingClientRect() }))
            .filter(({ rect }) => rect.right > 321 && rect.width > 0)
            .sort((a, b) => b.rect.right - a.rect.right)
            .slice(0, 10)
            .map(({ el, rect }) => {
              const chain: string[] = [];
              let cur: HTMLElement | null = el.parentElement;
              for (let i = 0; cur && i < 4; i++) {
                chain.push(`${cur.tagName}.${String(cur.className).slice(0, 60)}`);
                cur = cur.parentElement;
              }
              return `${el.tagName}.${String(el.className).slice(0, 60)} right=${Math.round(rect.right)} w=${Math.round(rect.width)} text=${JSON.stringify((el.textContent ?? '').trim().slice(0, 50))} parents=${chain.join(' < ')}`;
            }))
        : [];
      expect(dimensions.scrollWidth, tab + ' must reflow within 320 CSS px; offenders:\n' + offenders.join('\n'))
        .toBeLessThanOrEqual(dimensions.clientWidth);

      if (tab === 'Map View') {
        const mapLayout = await page.evaluate(() =>
          ['.map-controls-chip', '.map-ctrl-topright', '#map']
            .flatMap((selector) => Array.from(document.querySelectorAll<HTMLElement>(selector)))
            .map((element) => {
              const rect = element.getBoundingClientRect();
              const style = window.getComputedStyle(element);
              return {
                selector: element.className || element.id,
                text: element.innerText,
                ariaLabel: element.getAttribute('aria-label'),
                ariaLabelledBy: element.getAttribute('aria-labelledby'),
                rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
                position: style.position,
                top: style.top,
                left: style.left,
                zIndex: style.zIndex,
              };
            })
        );
        console.log('[map controls layout]', JSON.stringify(mapLayout));
      }
      const violations = await scanAxe(page);
      const blocking = violations.filter((violation) =>
        violation.impact === 'critical' || violation.impact === 'serious',
      );
      if (violations.length > blocking.length) {
        console.log(`[axe ${tab}] non-blocking WCAG findings:`, JSON.stringify(
          violations.filter((violation) => !blocking.includes(violation)),
        ));
      }
      expect(blocking, tab + ' must have no serious/critical WCAG A/AA violations').toEqual([]);
    }

    await goTab(page, 'Data Bank');
    const mobileList = page.getByTestId('databank-mobile-warning-list');
    await expect(mobileList).toBeVisible();
    const actionHeights = await mobileList.locator('button:not(.touch-hit)').evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().height),
    );
    expect(actionHeights.length).toBeGreaterThan(0);
    expect(actionHeights.every((height) => height >= 44), '320px Data Bank actions must remain touch-sized')
      .toBe(true);

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('no horizontal overflow on any primary view and touch targets stay usable', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);

    const menuButton = page.getByRole('button', { name: 'Open console menu' });
    for (const label of ['Map View', 'Pipeline', 'Audit Log', 'Supabase Server'] as const) {
      await menuButton.click();
      await page.getByRole('menuitem', { name: label, exact: true }).click();
      await page.waitForTimeout(500);
      const overflow = (await page.evaluate(
        'JSON.stringify({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth })',
      )) as string;
      const { s, c } = JSON.parse(overflow);
      expect(s, `no horizontal overflow on ${label}`).toBeLessThanOrEqual(c);
    }

    await menuButton.click();
    const items = page.getByRole('menuitem');
    const count = await items.count();
    expect(count).toBe(9);
    for (let i = 0; i < count; i++) {
      const box = await items.nth(i).boundingBox();
      expect(box, `menu item ${i} has a box`).not.toBeNull();
      expect(box!.height, `menu item ${i} height`).toBeGreaterThanOrEqual(40);
    }
    await expect(page.locator('nav[aria-label="Primary quick navigation"]')).toHaveCount(0);

    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('console content keeps its padding (Tailwind utilities not overridden)', async ({ page }) => {
    await openApp(page);
    const padLeft = await page.evaluate(
      "parseFloat(getComputedStyle(document.querySelector('#main-content')).paddingLeft)",
    );
    expect(padLeft, '#main-content must keep p-2/p-3 padding at 375px').toBeGreaterThanOrEqual(8);
  });
});

test.describe('tablet 768', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('no horizontal overflow on Map, Data Bank and Sources at 768 px', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);

    for (const tab of ['Map View', 'Data Bank', 'Sources'] as const) {
      await goTab(page, tab);
      await page.waitForTimeout(500);
      const overflow = (await page.evaluate(
        'JSON.stringify({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })',
      )) as string;
      const { scrollWidth, clientWidth } = JSON.parse(overflow);
      expect(scrollWidth, `no horizontal overflow on ${tab} at 768px`).toBeLessThanOrEqual(clientWidth);
    }

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Touch-target audit (console-ux-68): guards the coarse-pointer layer in
// src/index.css. Runs the console at 390x844 with mobile + touch emulation —
// Chromium reports (pointer: coarse) under this emulation, which is the media
// feature that applies the 44px control / 16px input rules. Authenticated
// tests sign in through the same signInAdmin() UI path as the other suites;
// no auth stub, nothing weakened.
//
// Documented exceptions (see the console-ux-68 PR and docs/ux-audit):
//  - .touch-hit link buttons pass via the expanded ::after hit area, so their
//    44px check measures the inflated rect (+12px vertical / +8px horizontal,
//    mirroring the .touch-hit utility in src/index.css).
//  - The map toolbar buttons styled in public/assets/css/components.css
//    (class prefixes "map-"/"settings-", 34-48px by design) are intentionally
//    not restyled and are excluded here; Leaflet's zoom/attribution <a>
//    controls are out of scope (not button/tab/select/input).
// ─────────────────────────────────────────────────────────────────────────────

const TOUCH_ROUTES = [
  '#/warnings/map',
  '#/warnings/list',
  '#/ingest/pipeline',
  '#/ingest/sources',
  '#/ingest/bulk',
  '#/ingest/manual',
  '#/trace/generations',
  '#/trace/evidence',
  '#/system/supabase',
] as const;

/**
 * One in-page pass per route: measures every visible interactive control and
 * every input font size. Kept as a string payload (see the file header note
 * about page.evaluate and the tsx/esbuild toolchain).
 */
const TOUCH_AUDIT_JS = `(() => {
  const sel = 'button, [role="tab"], summary, select, input:not([type="checkbox"]):not([type="radio"]), textarea';
  const offenders = [];
  const smallFonts = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.getClientRects().length === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const cls = String(el.className || '');
    if (/(^|\\s)(map-|settings-)/.test(cls)) continue;
    const label = (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40);
    let width = rect.width;
    let height = rect.height;
    if (el.classList.contains('touch-hit')) {
      width = Math.max(width, rect.width + 16);
      height = Math.max(height, rect.height + 24);
    }
    if (Math.min(width, height) < 44) {
      offenders.push({ label: label, w: Math.round(width), h: Math.round(height) });
    }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && parseFloat(style.fontSize) < 16) {
      smallFonts.push({ label: label, fs: style.fontSize });
    }
  }
  return JSON.stringify({ offenders, smallFonts, scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth });
})()`;

/**
 * Select a warning to open its detail modal. Prefer the review queue when it
 * exists; otherwise use the first published warning so drawer accessibility
 * coverage does not depend on production having unverified records.
 */
function visibleVerifyButtons(page: Page) {
  return page.locator('#main-content button', { hasText: /^Verify$/ });
}

async function openReviewModal(page: Page) {
  const reviewFab = page.getByRole('button', { name: /Review Next \(\d+\)/ });
  if (await reviewFab.count()) return reviewFab;

  const firstWarningCard = page.getByTestId('databank-mobile-warning-card').first();
  await expect(firstWarningCard).toBeVisible();
  return firstWarningCard.getByRole('button', { name: 'View on map', exact: true });
}

test.describe('touch targets (390x844, hasTouch, authenticated)', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  });
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('no horizontal page scroll on the nine console routes', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    for (const hash of TOUCH_ROUTES) {
      await openApp(page, hash);
      await page.waitForTimeout(300);
      const measured = JSON.parse((await page.evaluate(TOUCH_AUDIT_JS)) as string);
      expect(measured.scrollWidth, 'no horizontal overflow on ' + hash).toBeLessThanOrEqual(measured.clientWidth);
    }
    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('interactive controls meet the 44px touch minimum and inputs render at 16px+', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    const offenders: string[] = [];
    const smallFonts: string[] = [];
    for (const hash of TOUCH_ROUTES) {
      await openApp(page, hash);
      await page.waitForTimeout(300);
      const measured = JSON.parse((await page.evaluate(TOUCH_AUDIT_JS)) as string);
      for (const o of measured.offenders) offenders.push(hash + ': "' + o.label + '" ' + o.w + 'x' + o.h);
      for (const f of measured.smallFonts) smallFonts.push(hash + ': "' + f.label + '" ' + f.fs);
    }
    expect(offenders, 'controls below the 44px touch minimum').toEqual([]);
    expect(smallFonts, 'inputs below the 16px iOS no-zoom minimum').toEqual([]);
    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('a failed verify keeps the row unverified, shows an alert and does not advance the modal', async ({ page }) => {
    const errors = watchPageErrors(page);
    let verifyRequests = 0;
    await page.route('**/api/admin/warning-edit', async (route) => {
      verifyRequests += 1;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'simulated verify failure' }),
      });
    });

    await openApp(page);
    await signInAdmin(page);
    await goTab(page, 'Data Bank');
    await expect(page.locator('#databank-table-header')).toBeVisible();

    const candidatesBefore = await visibleVerifyButtons(page).count();
    const reviewFab = await openReviewModal(page);
    await reviewFab.click();

    const dialog = page.locator('[role="dialog"][aria-labelledby="warning-detail-title"]');
    await expect(dialog).toBeVisible();
    const headingBefore = (await dialog.locator('#warning-detail-title').innerText()).trim();

    await dialog.getByRole('button', { name: /^Verify$/ }).click();

    // The failure is announced inline and the modal stays on this warning —
    // the operator must never mistake a failed verify for a saved one.
    await expect(dialog.getByText('Verify failed — not saved.')).toBeVisible();
    expect(verifyRequests).toBeGreaterThanOrEqual(1);
    await expect.poll(() => dialog.locator('#warning-detail-title').innerText()).toBe(headingBefore);

    await dialog.getByRole('button', { name: /^Close$/ }).click();
    await expect(dialog).toBeHidden();
    expect(
      await visibleVerifyButtons(page).count(),
      'row stays unverified (still a verify candidate)'
    ).toBe(candidatesBefore);

    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('a successful verify fires exactly one request, promotes the row out of the candidate list and advances the modal', async ({ page }) => {
    const errors = watchPageErrors(page);
    let verifyRequests = 0;
    await page.route('**/api/admin/warning-edit', async (route) => {
      verifyRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          warning: {
            status: 'active',
            triage_tier: 'A',
            data_quality: 'EXPLICIT',
            qa_flags: ['verified_by_admin'],
          },
          audit: 'VERIFY',
        }),
      });
    });

    await openApp(page);
    await signInAdmin(page);
    await goTab(page, 'Data Bank');
    await expect(page.locator('#databank-table-header')).toBeVisible();

    const candidatesBefore = await visibleVerifyButtons(page).count();
    expect(candidatesBefore).toBeGreaterThan(0);

    const reviewFab = await openReviewModal(page);
    const fabText = await reviewFab.innerText();
    const queueLength = Number((fabText.match(/\((\d+)\)/) || ['', '0'])[1]);
    test.skip(queueLength < 2, 'modal advance needs at least 2 unverified candidates in the seed data');
    await reviewFab.click();

    const dialog = page.locator('[role="dialog"][aria-labelledby="warning-detail-title"]');
    await expect(dialog).toBeVisible();
    const headingBefore = (await dialog.locator('#warning-detail-title').innerText()).trim();

    await dialog.getByRole('button', { name: /^Verify$/ }).click();

    // One operator action = exactly one audited VERIFY write (single-fire
    // guard); a stray second request from a double tap fails this poll.
    await expect.poll(() => verifyRequests).toBe(1);
    // Success is announced (role=status live region), not just repainted.
    await expect(page.getByText('Verified').first()).toBeVisible();
    // The modal advances to the next queue candidate only on success.
    await expect.poll(() => dialog.locator('#warning-detail-title').innerText()).not.toBe(headingBefore);

    await dialog.getByRole('button', { name: /^Close$/ }).click();
    await expect(dialog).toBeHidden();
    // End-to-end verify semantics (decided 2026-10-26): the mock returns
    // the stored row after an audited VERIFY (Tier A, active, qa_flags
    // ['verified_by_admin']). 'verified_by_admin' is exempt from the
    // confidence penalty, so App.applyServerTruth re-derives 1.0 and the
    // verified row leaves the verify-candidate list.
    expect(
      await visibleVerifyButtons(page).count(),
      'verified row is no longer a candidate'
    ).toBe(candidatesBefore - 1);

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

test.describe('edit drawer (375px, authenticated)', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  test.skip(!hasAdminCredentials, 'requires E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('opens as the only modal, contains keyboard focus and returns to warning details', async ({ page }) => {
    const errors = watchPageErrors(page);
    await openApp(page);
    await signInAdmin(page);
    await goTab(page, 'Data Bank');

    const reviewFab = await openReviewModal(page);
    await reviewFab.click();

    const details = page.locator('[role="dialog"][aria-labelledby="warning-detail-title"]');
    await expect(details).toBeVisible();
    await details.getByRole('button', { name: /^Edit$/ }).click();

    const editor = page.locator('[role="dialog"][aria-labelledby="wem-dialog-title"]');
    await expect(editor).toBeVisible();
    await expect(details).toBeVisible();
    await expect(details).toHaveAttribute('aria-modal', 'false');
    expect(await details.evaluate((el) => el.closest('[inert]') !== null))
      .toBe(true);
    expect(await details.evaluate((el) => el.closest('[aria-hidden="true"]') !== null))
      .toBe(true);
    await expect(page.locator('[role="dialog"][aria-modal="true"]')).toHaveCount(1);
    expect(await page.evaluate('document.body.style.overflow')).toBe('hidden');
    const closeButton = editor.getByRole('button', { name: 'Close edit modal' });
    const cancelButton = editor.getByRole('button', { name: /^Cancel$/ });
    await expect.poll(() => closeButton.evaluate((el) => el === document.activeElement)).toBe(true);

    const panel = editor.locator(':scope > div').first();
    const dimensions = await panel.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      height: el.getBoundingClientRect().height,
      viewportHeight: window.innerHeight,
    }));
    expect(dimensions.scrollWidth, 'edit drawer content must not overflow horizontally')
      .toBeLessThanOrEqual(dimensions.clientWidth);
    expect(dimensions.height).toBe(dimensions.viewportHeight);
    const scrollArea = editor.locator('div.flex-1.overflow-y-auto').first();
    expect(await scrollArea.evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');

    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => cancelButton.evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.press('Tab');
    await expect.poll(() => closeButton.evaluate((el) => el === document.activeElement)).toBe(true);

    await editor.locator('#wem-title').fill('Temporary mobile test edit');
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.keyboard.press('Escape');
    await expect(editor).toBeVisible();
    await expect(details).toHaveAttribute('aria-modal', 'false');
    await expect(page.locator('[role="dialog"][aria-modal="true"]')).toHaveCount(1);

    page.once('dialog', (dialog) => dialog.accept());
    await cancelButton.click();
    await expect(editor).toHaveCount(0);
    await expect(details).toBeVisible();
    await expect(details).toHaveAttribute('aria-modal', 'true');
    expect(await details.evaluate((el) => el.closest('[inert]') === null))
      .toBe(true);
    await expect(page.locator('[role="dialog"][aria-modal="true"]')).toHaveCount(1);
    await expect.poll(() => details.getByRole('button', { name: /^Edit$/ })
      .evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await page.evaluate('document.body.style.overflow')).toBe('hidden');

    expect(errors, 'no uncaught page errors').toEqual([]);
  });
});

