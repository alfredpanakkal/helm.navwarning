# Helm.Warning SEO Recovery Runbook

This runbook is for the production release of the warning-detail routing and indexing fixes.

## 1. Pre-release checks

Run from the repository root:

```bash
npm install
npm run build
npm test
npm run seo:production-audit
```

The production audit is read-only. It checks:

- `robots.txt` is reachable and declares the canonical sitemap.
- `sitemap.xml` contains unique URLs on `https://navarea.helmology.com`.
- Every sitemap URL returns HTTP 200 HTML.
- Each indexable page has exactly one self-referencing canonical and robots metadata that explicitly permits `index` and `follow`, without `noindex` or `nofollow`. Other valid directives (for example, `max-image-preview:large`) are allowed.
- On production, no public sitemap page has an `X-Robots-Tag: noindex` or `nofollow` header.
- Warning detail pages contain their bulletin and record-details sections.
- A non-prerendered warning URL still uses the intentional noindex shell.

For a Cloudflare Workers Preview URL, run the same audit against that host while retaining production canonical URLs:

```bash
SEO_AUDIT_FETCH_ORIGIN=https://<preview-subdomain>.workers.dev npm run seo:production-audit
```

Preview mode is enabled only for HTTPS origins whose hostname ends in `.workers.dev`. The audit rejects arbitrary non-production origins rather than treating every alternate host as a trusted preview. In preview mode, the audit requires that header to remain present, while still requiring the HTML robots meta to permit indexing/following and every canonical to point to the production URL. In production mode, the same response header is rejected. Do not remove preview noindex protection to make the audit pass.

Do not run the audit against a production deployment until the approved release is live.

## 2. Release verification

After the approved integration is merged and the normal Cloudflare deployment completes:

1. Open the production homepage and confirm the live map loads.
2. Open at least one generated warning-detail URL from the sitemap.
3. Confirm the original bulletin, metadata, canonical and indexable robots directives are present.
4. Open a deliberately unknown warning URL and confirm the dynamic shell appears with `noindex, follow`.
5. Open all 21 regional pages and check that warning links resolve.
6. Run `npm run seo:production-audit` from a trusted checkout.
7. Review Cloudflare Worker logs for 5xx responses or asset lookup errors.

Do not change the Worker environment, domain, DNS, production secrets, Supabase schema or RLS rules as part of this SEO release.

## 3. Google Search Console recovery

The codebase cannot access the private Search Console URL samples. Use the affected URL lists from the Page indexing reports to complete the final Google-side validation.

### Excluded by noindex

For each affected URL:

1. Open URL Inspection.
2. Test the live URL.
3. Confirm Google receives HTTP 200.
4. Confirm the rendered/source HTML contains indexable robots directives (`index` and `follow`).
5. Confirm no HTTP `X-Robots-Tag: noindex` or `nofollow` header is present.
6. Confirm the canonical is the exact warning URL.
7. After representative URLs pass, select **Validate fix** in the Page indexing report.

Prioritise representative warning-detail URLs across different NAVAREA regions. Do not request indexing for every historical or expired warning.

### Alternate page with proper canonical tag

This status can be legitimate when Google selects the intended canonical URL. For each sample:

- Compare the user-declared canonical with Google's selected canonical.
- Check the final URL after redirects.
- Check trailing-slash and query-string variants.
- Ensure sitemap entries use the canonical URL.
- Change code only when the selected canonical is wrong or the page content is unintentionally duplicated.

Do not remove self-referencing canonicals or force every warning to canonicalise to its regional page.

### Dataset missing license

This is a non-critical structured-data notice. The Dataset aggregates third-party warning bulletins with source-specific reuse terms. The project software license does not license those bulletins.

Do not add a blanket `license` property until the source rights are established. The Dataset now declares source-aware `conditionsOfAccess` and `usageInfo`, and the About page explains the reuse limitation.

## 4. Monitoring

Review Search Console after deployment and again over the following 2–4 weeks:

- Page indexing: no new unintended noindex exclusions.
- Alternate canonical: Google selects the expected canonical.
- Sitemap: submitted and successfully fetched.
- Dataset: no critical structured-data errors.
- Crawl stats: no sustained increase in 5xx responses.

Indexing is controlled by Google's crawling and selection systems; a successful deployment or URL Inspection test does not guarantee immediate indexing.

## 5. Rollback criteria

Stop the release and investigate before proceeding if:

- A generated warning page returns 404 or 5xx.
- A static warning page is served with noindex.
- A dynamic fallback is accidentally indexable.
- Sitemap URLs point to missing or non-canonical pages.
- Any of the 21 regional pages loses warning navigation.
- The live map or warning ingestion experience regresses.

Preserve all warning records and snapshots during remediation. Never delete historical warning data to resolve indexing reports.
