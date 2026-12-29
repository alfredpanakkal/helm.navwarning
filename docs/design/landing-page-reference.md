# Landing page design reference

This document preserves the design direction explored in the closed [PR #230](https://github.com/alfredpanakkal/helm.navwarning/pull/230) without carrying its outdated implementation into the current application.

## Reference source

- Original branch: `vibe/navarea-landing-taste-0a5059`
- Original commit: `303ca488743abac84104391cbfea195ecd9534d9`
- Original PR: [Landing page redesign](https://github.com/alfredpanakkal/helm.navwarning/pull/230)
- The PR was closed without merging. Its branch is intentionally retained.

## Design decisions worth retaining

- Editorial, watchkeeper-focused writing; avoid marketing claims and generic product language.
- Warm sand/off-white surfaces, deep charcoal text and restrained moss-green actions.
- Host Grotesk-like geometric sans typography with a compact monospace treatment for coordinates and technical labels.
- Clear page rhythm, generous whitespace, restrained borders and rounded/pill actions.
- Show the real product and direct users to the live chart, rather than inventing dashboard metrics.
- Responsive sections with consistent horizontal alignment and no horizontal overflow.
- Motion is optional and must respect reduced-motion preferences.

## What is deliberately not carried forward

- The large standalone asset kit, bundled fonts, photo collection and animation framework.
- Decorative mock warning counts or sample records that could be mistaken for live data.
- Duplicated CSS/JS systems and component fragments that are not shared with the application.
- Any changes to the source registry or coordinator attribution.

## Current implementation boundary

The replacement page lives at `public/landing/index.html` and is independent of the application entry point. It uses inline CSS, no runtime JavaScript, no external assets and links to existing application routes. The main chart at `/` remains the canonical product entry point.

This file is a design rationale, not a requirement to reproduce every visual detail of the original branch.
