import { test, expect } from '@playwright/test';

const documentationPages = [
  { path: '/manual/', title: 'HELM.WARNING User Manual | Map, Data Bank & Voyage Planner' },
  { path: '/guides/', title: 'Maritime Guides | HELM.WARNING' },
  { path: '/guides/how-to-use-helm-warning/', title: 'Review NAVAREA warnings | HELM.WARNING' },
  { path: '/about.html', title: 'About HELM.WARNING | NAVAREA Source Registry & Maritime Safety Information' },
  { path: '/navarea/XXI', title: 'NAVAREA XXI Navigational Warnings | HELM.WARNING' },
];

test.describe('public documentation', () => {
  test('manual covers the verified app sections and its search works', async ({ page }) => {
    await page.goto('/manual/', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveTitle(documentationPages[0].title);
    await expect(page.locator('#voyage-planner')).toBeAttached();
    await expect(page.locator('#voyage-planner')).toContainText('does not use warning validity dates');
    await expect(page.locator('#safety')).toBeAttached();
    await expect(page.locator('.manual-image img')).toHaveCount(3);

    const search = page.locator('#manualSearch');
    await search.fill('Voyage Planner');
    await expect(page.locator('#voyage-planner')).toBeVisible();
    await expect(page.locator('#quick-start')).toBeHidden();
    await search.fill('');
    await expect(page.locator('#quick-start')).toBeVisible();
  });

  test('guide index lists six distinct articles and each link resolves', async ({ page }) => {
    await page.goto('/guides/', { waitUntil: 'domcontentloaded' });
    const cards = page.locator('a[data-guide-card]');
    await expect(cards).toHaveCount(6);
    const hrefs = await cards.evaluateAll((items) => items.map((item) => item.getAttribute('href')));
    expect(new Set(hrefs).size).toBe(6);

    for (const href of hrefs) {
      expect(href).toBeTruthy();
      const response = await page.request.get(new URL(href!, page.url()).toString());
      expect(response.status(), href || 'guide link').toBe(200);
    }
  });

  test('About registry contains all 21 regions and no duplicated developer biography', async ({ page }) => {
    await page.goto('/about.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.source-card')).toHaveCount(21);
    await expect(page.locator('.source-portal a')).toHaveCount(21);
    await expect(page.locator('h2', { hasText: 'Safety notice' })).toBeVisible();
    await expect(page.getByText('About the Developer', { exact: true })).toHaveCount(0);
    await expect(page.locator('.source-card[href="/navarea/XXI"]')).toBeVisible();
  });

  test('regional pages explain collection limits and link to maritime guidance', async ({ page }) => {
    await page.goto('/navarea/XXI/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Related maritime guides' })).toBeVisible();
    await expect(page.locator('a[href="/guides/verifying-navigational-warnings"]')).toHaveCount(1);
    await expect(page.locator('main')).toContainText('cannot be retrieved reliably by the automated pipeline');
    await expect(page.locator('main')).toContainText('designated coordinator');
  });

  test('manual, guides, article, About and regional pages fit mobile and desktop viewports', async ({ page }) => {
    for (const entry of documentationPages) {
      const response = await page.goto(entry.path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), entry.path).toBe(200);
      await expect(page).toHaveTitle(entry.title);

      for (const width of [375, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const diagnostic = await page.evaluate(() => ({
          viewport: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          offenders: Array.from(document.querySelectorAll('*'))
            .map((element) => {
              const rect = element.getBoundingClientRect();
              return {
                tag: element.tagName,
                id: (element as HTMLElement).id,
                className: typeof (element as HTMLElement).className === 'string' ? (element as HTMLElement).className : '',
                left: Math.round(rect.left),
                right: Math.round(rect.right),
                width: Math.round(rect.width),
                scrollWidth: (element as HTMLElement).scrollWidth,
                clientWidth: (element as HTMLElement).clientWidth,
                text: (element.textContent || '').trim().slice(0, 70),
              };
            })
            .filter((item) => item.right > window.innerWidth + 1 || item.left < -1)
            .slice(0, 12),
        }));
        const overflow = diagnostic.documentWidth > diagnostic.viewport;
        expect(overflow, `${entry.path} has horizontal overflow at ${width}px: ${JSON.stringify(diagnostic)}`).toBe(false);
      }
    }
  });
});
