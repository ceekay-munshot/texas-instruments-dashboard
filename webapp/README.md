# TI Product Price Intelligence Dashboard

## Project Overview
- **Name**: TI Price Intelligence Dashboard
- **Goal**: Monitor Texas Instruments semiconductor component pricing across 28 product categories, tracking QoQ % changes from Jun-22 to present with live Mouser Electronics API integration
- **Features**: 16 quarters of verified historical QoQ % data, live Mouser API pricing row, group visibility toggles, CSV export, interactive tooltips with part-level detail

## URLs
- **Production (V1)**: https://texas-instruments-dashboard-final.pages.dev

## V1 Status
- Production verified
- Mouser live API working
- 28 categories supported
- CSV export working
- Refresh button working
- Production commit: `ada3fda`
- Last verified: 2026-04-27

## Data Architecture
- **Historical Data**: Verified QoQ % observations Jun-22 → Mar-26 (16 quarters, 28 categories, hard-coded ground truth in `public/index.html`)
- **Live Data**: Mouser Electronics Search API — real-time unit prices fetched for 2-3 representative TI part numbers per category, averaged and compared against Feb-26 baselines to compute current-quarter QoQ %
- **Baselines**: Actual Mouser prices captured 27-Feb-2026 (USD), stored in `src/index.ts`
- **Storage**: In-memory cache at Worker instance level (6-hour TTL); secrets managed via Cloudflare Pages environment variables
- **Currency**: INR→USD conversion at ₹83.5/$ for Mouser India API responses

### Categories Covered (28 total across 8 groups)
| Group | Categories |
|-------|-----------|
| Power Management | LDO Regulators, AC/DC Switching, DC/DC Switching, Supervisor & Reset, Battery Mgmt |
| Amplifiers | Op-Amps, Instrumentation, Audio Amps |
| Data Converters | ADC, DAC |
| Interface ICs | CAN Transceivers, LIN Transceivers, Ethernet PHYs |
| Isolation | Digital Isolators, Reinforced Isolators |
| Microcontrollers | MSP430, C2000, MSPM0, SimpleLink, Sitara MPU |
| GaN Power | LMG342x (600V), LMG3650 (TOLL), LMG5200 (80V) |
| Data Center Power | 48V Bus Converters, Smart Power Stages, eFuses, Hot-Swap Controllers, TPS536xx (AI Power) |

## User Guide
1. Visit https://texas-instruments-dashboard-final.pages.dev
2. Historical rows (Jun-22 → Mar-26) show verified QoQ % changes — green = price increase, red (brackets) = decrease, bold = ≥5% magnitude
3. Click **⟳ REFRESH LIVE** to fetch current Mouser prices for the live Jun-26 row (takes ~45s for all 28 categories)
4. Hover any live cell (★ Jun-26 row) to see part numbers, exact USD prices, and stock availability
5. Use group toggle buttons to filter categories
6. Click **↓ CSV** to export the full dataset

## Technical Architecture
- **Backend**: Hono Worker (`src/index.ts`) compiled by esbuild → `dist/_worker.js`
- **Frontend (production)**: React app in `src/app.jsx`, compiled by esbuild → `dist/app.js` and referenced from the patched `dist/index.html`. Production ships `src/app.jsx`, **not** the inline JSX block in `public/index.html` — that block is dev-only fallback and is stripped by `build.mjs` on every build.
- **Build**: `node build.mjs` — esbuild compiles Worker + React app, copies static files, patches `index.html`, writes `_routes.json`
- **Routing**: `_routes.json` sends `/api/*` to the Worker; all other paths served as static files by Cloudflare CDN
- **API**: `GET /api/prices` (cached), `GET /api/prices?refresh=true` (force fetch), `GET /api/status`

## Methodology

The dashboard is primarily a **quarter-over-quarter (QoQ) product price monitor** for TI semiconductor categories, with a live row used as an early-warning leading indicator.

- **Historical rows (Jun-22 → Mar-26)** show **QoQ price change vs the previous quarter / prior comparable captured period**. They are pre-computed and hardcoded in `webapp/src/app.jsx` (`HIST` constant). Adding a new quarter requires a code change. The Mar-26 row reflects the Q1-26 close (rolled over 2026-04-28).
- **Live row (★)** is a **live price monitor — not a finalized quarterly row**. It is computed as: current Mouser qty=1 spot price vs the **latest baseline**, expressed as a percentage. Same part number, same quantity break on both ends of the comparison. With the Q1-26 close baseline now in place, the live row tracks Q2-26 spot drift.
- **Latest baseline** is currently the **Q1-26 close captured 2026-04-28**. (Previous baseline was the 27-Feb-26 mid-Q1 partial snapshot — replaced 2026-04-28 because Q1 actually closed 31-Mar-26.) Baseline values are hardcoded in `webapp/src/index.ts` (`BASELINES`). Comparison framing is exposed under the constant set `BASELINE_DATE`, `BASELINE_PERIOD_LABEL`, `BASELINE_LABEL`, `BASELINE_DISPLAY`, `BASELINE_DESCRIPTION`, `BASELINE_ROLLOVER_POLICY`, `BASELINE_REVIEW_AFTER_DAYS`.
- **Live row is not formal company guidance.** It is an early-warning monitor used to spot abnormal up/down moves before the next finalized quarterly baseline is captured.
- **Baseline rollover is manual.** It is *not* automatic. To roll forward (e.g. capture Q2-26):
  1. Run a controlled live fetch at the chosen end-of-quarter cutoff (`/api/prices?refresh=true`).
  2. Update `BASELINES` in `src/index.ts` with the new prices.
  3. Update `BASELINE_DATE`, `BASELINE_PERIOD_LABEL`, and `BASELINE_DISPLAY` in the same file.
  4. Add a new column to `HIST` in `src/app.jsx` reflecting the QoQ change for the closing quarter.
  5. Commit and deploy.
- **Default pricing basis** is qty=1 unit price for all parts. One documented exception: **LMG3650 (TOLL)** has no unit pricing on Mouser and is tracked at its reel/2000 price. The tooltip on that category surfaces a `⚠ reel/2000 price — no unit break` note.
- **Currency**: USD throughout. Mouser India (INR) responses are converted at ₹83.5 / USD before comparison.
- **`L` superscript** on a live cell means the value came from a successful live Mouser fetch in the current request. A cell without `L` (showing `—` or `…`) means that category did not return live data this fetch (rate-limit, no parts, etc.).
- **Live data update cadence**: prices update through the Cloudflare cached API (6 h TTL) — there is no continuous tick-by-tick streaming.
  - The frontend runs a **30-minute auto-check while the tab is visible**, using the cached path only (`/api/prices`, no `refresh=true`). It also performs one cached check whenever the tab becomes visible after being hidden. This never burns Mouser quota.
  - The manual **⟳ Refresh Live** button still bypasses cache (`/api/prices?refresh=true`) and fetches fresh from Mouser.
- **Baseline staleness watch**: the API returns `baselineAgeDays` (computed at request time) and `baselineIsStale = baselineAgeDays > BASELINE_REVIEW_AFTER_DAYS` (default 90 days). When stale, the UI shows a subtle amber "Baseline review due" note. This is informational only — the baseline values do not auto-roll.

### Signal Summary (above the table)

A compact panel that derives a price-monitor signal layer from the live row only — it is **not company guidance** and not a reported financial metric.

- **Source data**: live Mouser qty=1 spot prices vs the 27-Feb-26 anchor for the categories that returned successfully in the current fetch.
- **Tone**: one of `Broad inflation`, `Selective inflation`, `Mixed`, `Broad deflation`, or `Insufficient live data` (when fewer than 50% of categories are live). Determined from breadth (% of basket positive) and median % change.
- **Breadth**: count and percentage of live categories with a positive change vs anchor.
- **Median / Average**: across the live categories only.
- **Top 5 movers** in each direction, plus **strongest / weakest product group** by group-average change.
- **Anomaly flags** (thresholds applied to the absolute live % change vs anchor):
  - `⚡ inflation flag` — change ≥ **+5%**
  - `⬇ deflation flag` — change ≤ **−5%**
  - `◆ major outlier` — `|change| ≥ 10%`
- **Signal sentence**: a one-line interpretation generated from the metrics above.

If `liveData` is missing the panel shows "Waiting for live Mouser data." If only a subset of categories returned live, the panel marks itself "partial coverage" and notes the count in the interpretation line.

## Deployment

**Platform**: Cloudflare Pages (Git integration with this repo's `main` branch)

| Setting | Value |
|---|---|
| Project name | `texas-instruments-dashboard-final` |
| Root directory | `webapp` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Production branch | `main` |
| Required production secret | `MOUSER_API_KEY` |
| Compatibility flags | `nodejs_compat` (declared in `wrangler.jsonc`) |

The `MOUSER_API_KEY` secret is set under **Settings → Variables and Secrets → Production** on the Pages project (encrypted, type: Secret). After adding or changing the secret, redeploy — Pages does not pick up new secret values on the existing deployment.

**Tech stack**: Hono 4.7 + TypeScript + esbuild + Mouser Electronics API.

## Security

- `.dev.vars` is **local only** and must **never** be committed. Both `webapp/.gitignore` and the repo root `.gitignore` exclude it.
- The `MOUSER_API_KEY` belongs only in one of two places:
  - `webapp/.dev.vars` for local development (gitignored), or
  - The Cloudflare Pages **Production** secret for the live deployment.
- Never commit the key to source, never paste it into PRs/issues/chat, never include it in build artifacts.
- The original `.tar.gz` import archive contained a copy of `.dev.vars`; the root `.gitignore` also excludes `*.tar.gz` to prevent accidental re-commit. Treat any key that has been distributed in such an archive as compromised — rotate before relying on it long-term.

## Multi-source roadmap (Phase 6 — Nexar single-SKU test)

The dashboard currently runs on a single source (Mouser). We are starting the work to add a second source — **Octopart / Nexar** — for cross-checking, broader distributor coverage, and inventory + price-break visibility. The current stage is **single-SKU validation only**: no full-basket fetches against Nexar yet, no UI integration of Nexar-derived numbers into the live row.

### Endpoints

- `GET /api/sources/status` — reports configuration state for each source (Mouser, Octopart/Nexar) without echoing secret values.
- `GET /api/nexar/test?mpn=TPS7A8300RGWR` — single-SKU Nexar test. Defaults to `TPS7A8300RGWR` if `mpn` is omitted. Returns a normalized JSON shape (see below). When secrets are missing, returns `{ configured: false, status: "not_configured" }` cleanly with no error.

### Required secrets

| Secret | Where it's used |
|---|---|
| `NEXAR_CLIENT_ID` | Nexar OAuth2 `client_credentials` token request |
| `NEXAR_CLIENT_SECRET` | Nexar OAuth2 `client_credentials` token request |

Set both locally in `webapp/.dev.vars` (gitignored) and on Cloudflare Pages as Secret-typed environment variables. Without them, `/api/nexar/test` always returns the `not_configured` payload — it never errors.

### Trusted distributor methodology

Nexar returns offers from many sellers — authorized distributors, regional resellers, marketplaces, and brokers. We **do not blindly average** these into the core pricing/inventory signal. Instead each offer is classified as:

- `authorized_or_core` — matches our trusted allowlist
- `marketplace_or_broker` — named seller that does not match the allowlist
- `unknown` — seller name is missing or empty

The trusted allowlist (`webapp/src/data/sourceTypes.ts`):
**Mouser, DigiKey, Texas Instruments, Arrow, Newark, Farnell, element14, RS, TME, Future Electronics, Avnet.**
Matching is case-insensitive with word-boundary regex; ambiguous bare codes like "RS" alone are not matched (only "RS Components", "RS Pro", etc.) to avoid false positives. Trusted distributor names are canonicalized for deduplication so the same distributor's Cut Tape / Tape & Reel / Custom Reel offers collapse into one entry in `trustedDistributors`.

### Price metric methodology (post-Phase 7 hardening)

Trusted distributors often quote multiple offers per part — qty=1 unit pricing on Cut Tape, plus high-MOQ pricing on Tape & Reel where the per-unit number drops at quantity ≥ 1000. Naive "lowest unit price" comparison lets the high-MOQ reel price win even when **inventory is zero and you would have to buy 3000 pieces**. That is wrong for shortage monitoring. Phase 7 separates price metrics into three intent-clear fields:

| Field | Definition | Use as |
|---|---|---|
| **`bestTrustedAvailableUnitPrice`** | Lowest trusted unit price among offers with `inventory > 0`, preferring qty ≤ 10 with no `quantityBasisWarning`; falls back to any in-stock trusted offer if no preferred match exists. | **Primary signal.** This is what to chart, what to alert on, and what to use for shortage monitoring. |
| `bestTrustedQuotedUnitPrice` | Lowest trusted unit price across **all** trusted offers regardless of inventory or MOQ. | Reference / floor quote. May be a 3000-piece reel with zero stock — accompanying warnings make this explicit. |
| `bestAnyUnitPrice` | Lowest unit price across **all** offers including brokers. | Market-floor / debug reference only. **Not** investor-grade. The `best_any_price_from_broker` warning flags when this came from a marketplace seller. |

`bestTrustedUnitPrice` is preserved as a backward-compat alias. It equals `bestTrustedAvailableUnitPrice` whenever any trusted offer is buyable; otherwise it falls back to `bestTrustedQuotedUnitPrice`, and the `warnings` array surfaces `best_trusted_quote_zero_inventory` / `best_trusted_quote_requires_high_moq` as appropriate.

Each best-* metric carries companion fields (`*Distributor`, `*Inventory`, `*QtyBasis`) so a consumer can immediately see which distributor/SKU/qty-break the price came from without re-scanning `allOffers[]`.

### Top-level warnings

The `warnings: string[]` array is methodology-explicit and meant to be surfaced verbatim. Possible values:

- `best_trusted_quote_requires_high_moq` — the cheapest trusted-quoted offer comes from a price break with quantity > 10 (e.g. a 3000-piece reel quote).
- `best_trusted_quote_zero_inventory` — the cheapest trusted-quoted offer is currently out of stock.
- `best_any_price_from_broker` — the lowest unit price across all offers comes from a marketplace/broker seller, not a trusted distributor.
- `broker_inventory_excluded_from_core_signal` — present whenever any broker offer is in the result. Reminds consumers that broker inventory and broker prices are **not** blended into trusted aggregates.

### Inventory aggregations

| Field | Definition |
|---|---|
| `totalTrustedInventory` | Sum of all trusted offer inventories (legacy field kept for backward compatibility). |
| **`totalTrustedAvailableInventory`** | Sum of trusted inventories where `inventory > 0` only — intent-clear name for shortage monitoring. |
| `totalBrokerInventory` / `totalBrokerAvailableInventory` | Same pair for broker / marketplace offers. Tracked separately and **never** blended into the trusted total. |

### Normalized response (success path)

```jsonc
{
  "configured": true,
  "status": "ok",
  "source": "octopart_nexar",
  "requestedMpn": "TPS7A8300RGWR",
  "matchedMpn": "TPS7A8300RGWR",
  "manufacturer": "Texas Instruments",
  "description": "…",
  "fetchedAt": "2026-04-28T…Z",
  "sellerCount": 12,
  "offerCount": 18,
  "trustedOfferCount": 4,
  "brokerOfferCount": 14,
  "totalTrustedInventory": 12345,
  "totalBrokerInventory": 678,
  "bestTrustedUnitPrice": 7.0861,
  "bestAnyUnitPrice": 6.92,
  "trustedDistributors": ["DigiKey", "Mouser", "Texas Instruments"],
  "allOffers": [
    {
      "distributor": "DigiKey",
      "distributorTier": "authorized_or_core",
      "inventory": 4123,
      "moq": 1,
      "packaging": "Cut Tape",
      "unitPrice": 7.12,
      "unitPriceQty": 1,
      "currency": "USD",
      "priceBreaks": [{ "quantity": 1, "price": 7.12, "currency": "USD" }, /* … */],
      "clickUrl": "https://…"
    }
  ]
}
```

`unitPrice` always prefers the lowest-quantity break with `quantity ≤ 10`. If a seller only quotes higher-MOQ pricing, the lowest-available break is used and `quantityBasisWarning: true` is set on that offer.

### What this does NOT do (intentionally)

- It does not run a full 28-category fetch against Nexar — that's the Phase 6+ next step after we've validated the response shape on real data.
- It does not feed Nexar prices into the live row, the Signal Summary, or the CSV. The existing Mouser flow is unchanged.
- It does not blend broker prices into the trusted average.

### Phase 8 — tiny basket preview

`GET /api/nexar/basket-preview` is a **quota-bounded multi-SKU validation endpoint**. It is **not** the full production multi-SKU system. It exists to prove that category-level averaging works end-to-end against real Nexar data without burning the Evaluation app's limited supply quota.

**Bounded behavior:**

- **Max 4 Nexar MPN calls per invocation**, enforced by `BASKET_PREVIEW_MAX_CALLS` in `webapp/src/data/tiBasket.ts`. The endpoint refuses to run if the configured basket exceeds that cap.
- **Tiny preview basket**: 2 categories × 2 SKUs = 4 MPNs total. All 4 SKUs already exist as primary/fallback parts in `PART_MAP`; we are not introducing new SKUs.
- **No daily jobs.** No cron, no background timers, no long-term cache. The endpoint runs only on direct request.
- **Quota errors isolated** via `Promise.allSettled`. A failure on one SKU returns a sanitized error stub for that SKU without blocking the others; the top-level `status` reports `ok` / `partial` / `error` accordingly.
- The response always includes `remainingEvaluationQuotaNote: "Evaluation app is limited; do not run full basket until paid/approved plan."` and `basketStatus: "needs_expansion"` to keep the constraint visible.

**Category-average methodology:**

- Per-category `avgBestTrustedAvailableUnitPrice` and `medianBestTrustedAvailableUnitPrice` are computed **only from the SKUs in that category whose `bestTrustedAvailableUnitPrice` is non-null** — i.e. they had at least one in-stock trusted offer with usable unit pricing.
- If every SKU in a category has null `bestTrustedAvailableUnitPrice` (e.g. all out of stock at trusted distributors), the average **falls back** to `bestTrustedQuotedUnitPrice` and the category emits the `category_average_uses_quoted_fallback` warning.
- Broker prices are **never blended** into category averages. Broker inventory is reported separately as `totalBrokerAvailableInventory` per SKU and per category.
- `sampleCoverage: "limited"` is always returned in this phase — 2 SKUs per category is below the threshold for production confidence.

**SKUs in the current preview basket:**

| Category | Group | SKU | Role |
|---|---|---|---|
| LDO Regulators | Power Management | `TPS7A8300RGWR` | primary |
| LDO Regulators | Power Management | `TPS7A4501DCQR` | legacy_fallback |
| Battery Management | Power Management | `BQ25896RTWT` | primary |
| Battery Management | Power Management | `BQ76952PFBR` | legacy_fallback |

**Full daily capture against the full 28-category basket requires a paid/approved Nexar supply plan.** Once that plan is in place, raise `BASKET_PREVIEW_MAX_CALLS` and expand `PHASE_8_BASKET_PREVIEW` (or replace it with a fuller config) — but do not change either constant under the Evaluation app.

### Phase 9 — Table-level source enrichment

The main pricing table remains the source-of-truth UI. Rather than building a separate Nexar panel as a destination, Nexar preview data **enriches the existing live cells** for the categories it covers. The customer asks "is this category move real?" — the answer is composed by reading the live cell, hovering for the historical Mouser context, and then reading the Nexar trusted-basket section in the same tooltip.

**What it adds visually:**

- **`NX` superscript marker** next to the existing `L` marker on live cells **only for categories covered by the Nexar basket preview** (currently `pm_ldo` and `pm_batt`). Other cells are unchanged. The marker is small and uses the blue accent (`#3d8ef0`); it does not redesign the cell.
- **A "Nexar trusted basket check" section** at the bottom of the tooltip, only for covered categories. It surfaces: SKU coverage (`skuCount / quotedSkuCount`), avg / median trusted-available unit price, total trusted available inventory, broker inventory shown separately and labelled "(separate, excluded from core signal)", trusted distributor list, and a **source-coverage confidence** label.
- **A compact "REFRESH BASKET SOURCE CHECK" button** next to the live-row divider. Title attribute reads "uses Nexar eval quota". This is the only path that ever sends `?refresh=true`.
- **A small status chip** next to that button: `NX: <n> cats · cached/fresh · TTL 24h`.
- **One-line legend addition**: "NX marker = Nexar trusted basket preview available for that category (tiny sample only; broker inventory excluded from core signal)".

**Source-coverage confidence (NOT direction confirmation).** Per category the tooltip reports one of three labels:

| Label | Condition |
|---|---|
| `multi-source` | At least 2 trusted distributors in `trustedDistributorCoverage` AND at least one quoted available price |
| `single-source` | Exactly 1 trusted distributor with quoted available price |
| `insufficient` | No trusted available price |

This is intentionally **coverage confidence, not price-move confirmation**. We do not yet have daily Nexar snapshots, so we cannot say "the move is confirmed" — only "we have multi-distributor coverage to corroborate the spot price". Direction-confirmation requires a daily basket snapshot and a basket-level baseline (separate phase).

**Quota safety on the page-load path:**

- **Backend cache**: `/api/nexar/basket-preview` is wrapped in a 24 h Cloudflare edge cache. Only `ok` and `partial` responses are cached. `not_configured` and `error` responses are intentionally NOT cached — the next request retries cleanly.
- **Frontend initial mount**: `fetchBasketPreview(force=false)` only — never sends `?refresh=true` automatically. So 1000 page loads in a 24 h window cost at most one chain of 4 Nexar calls (the first one after the cache expires); everything else is a CF cache hit.
- **Manual refresh button**: only path that ever sends `?refresh=true`. The button title warns "uses Nexar eval quota".
- **Hard cap retained**: `BASKET_PREVIEW_MAX_CALLS = 4` is unchanged.

**What this does NOT do (intentionally):**

- It does not replace the historical QoQ rows.
- It does not change how the Mouser live row's `qoqPct` is calculated. The main `⟳ REFRESH LIVE` button still only refreshes Mouser.
- It does not blend Nexar data into `bestTrustedAvailableUnitPrice` for a cross-source category average yet — for that we need a Nexar daily snapshot history.
- It does not add an NX marker to non-preview categories. Other 26 categories render exactly as before.

Full replacement of historical QoQ rows by a Nexar daily-snapshot basket index is the next major step, gated on a paid/approved Nexar supply plan and a basket-level baseline capture.

### Phase 10 — Persistent source memory for TI

The customer's actual ask is **price + inventory + distributor evidence over time**, not just "show more rows." The 24 h CF cache (Phase 6/9) protects API quota for page loads but is ephemeral — it overwrites itself, so no trend can be computed from it alone. Phase 10 adds a durable snapshot layer that sits *next to* the cache, not inside it.

**Architecture:** `API sources → hot cache (24h) → daily normalized snapshots (KV) → trend analytics → enriched table`

**Why representative SKU baskets:** full TI.com coverage may be blocked or too expensive initially. Each category in `webapp/src/data/tiBasket.ts` carries its own `representativeReason`, `importanceTier`, and `sourceCoverageTarget` so the basket is a deliberate, documented investor reference rather than "every SKU we could find." Phase 10 only persists snapshots for the existing tiny preview basket (4 SKUs, 2 categories) — expansion is gated on Nexar quota.

**Required Cloudflare bindings/secrets** (configured in CF Pages → Settings, **not** in `wrangler.jsonc` so a missing binding never fails a deploy):

| Binding | Purpose |
|---|---|
| `SOURCE_SNAPSHOTS_KV` (KV namespace) | Durable storage for one snapshot per UTC date |
| `SNAPSHOT_CAPTURE_SECRET` (env var) | Shared secret required for `POST /api/snapshots/capture` |

When either is missing, every snapshot endpoint returns `configured: false, status: "snapshot_storage_not_configured"` (or `capture_secret_not_configured`) with HTTP 200 — never crashes the page.

**Endpoints:**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/snapshots/capture` | Header `X-Capture-Secret` or `?secret=` | Capture today's snapshot (4 fresh Nexar calls, hard-capped). Refuses if today already captured unless `?overwrite=true`. |
| `GET` | `/api/snapshots/latest` | none | Most recent snapshot. |
| `GET` | `/api/snapshots/history?days=30` | none | Up to 90 days of snapshots. |
| `GET` | `/api/snapshots/trends?days=30` | none | Per-category and per-SKU trend signal computed from earliest vs latest snapshot in the window. |

Capture is **never** triggered from page load. The frontend reads `latest` and `trends` only — that's enough to surface a tiny "Snapshot memory: configured · latest snapshot: YYYY-MM-DD · Trend engine: ready" status line in the legend without any quota cost.

**KV key format:** `source-snapshots/texas_instruments/octopart_nexar/representative_basket_preview/YYYY-MM-DD`. The path is intentionally hierarchical so future sources (mouser_direct, digikey_direct, arrow_direct, ti_direct) and modes (full_basket) slot in alongside without collision.

**Trend signal classification.** With ≥ 2 snapshots in the window, per category (and per SKU when computable) we compute `priceChangePct` and `inventoryChangePct` between the earliest and latest snapshot's `bestTrustedAvailableUnitPrice` and `totalTrustedAvailableInventory`, then label:

| Signal | Rule |
|---|---|
| `possible_shortage` | price up (>+1%) AND trusted inventory down (<−5%) |
| `easing_supply` | price down (<−1%) AND trusted inventory up (>+5%) |
| `tight_but_unpriced` | price flat-or-down AND trusted inventory down materially (<−10%) |
| `price_pressure_without_stock_signal` | price up AND inventory flat-or-up |
| `mixed` | any other combination, or one side is null |
| `insufficient_history` | <2 distinct dates in the window, or SKU only present in latest |

Thresholds are conservative on purpose so a single noisy observation doesn't flip the signal. These are **coverage-based observations of what the data shows**, not predictions.

**Future sources** that the schema is already shaped to absorb without breakage: DigiKey direct, Arrow direct, TI.com (representative-SKU sampling if scraping is blocked), expanded Octopart/Nexar coverage once a paid Nexar supply plan is in place.

**What this phase does NOT do:**
- It does not replace the live row. Mouser flow and Phase 9 NX enrichment are unchanged.
- It does not show shortage flags in the main table yet — the trend engine is ready, but it needs ≥2 snapshots before any classification appears, and the customer-facing surface for trend signals is a later phase.

### Scheduled source snapshot capture

Daily snapshots are captured by a GitHub Actions workflow at `.github/workflows/ti-snapshot-capture.yml` so the dashboard accumulates source memory automatically without any page-load fetches and without a long-running worker.

**Schedule:** runs once per UTC day at **07:30 UTC** (`cron: 30 7 * * *`). Also exposes `workflow_dispatch` for ad-hoc manual runs from the GitHub Actions UI or `gh workflow run`.

**What it calls:**
```
POST https://texas-instruments-dashboard-final.pages.dev/api/snapshots/capture
Header: X-Capture-Secret: <repo secret SNAPSHOT_CAPTURE_SECRET>
```

**Required GitHub Actions repository secret:** `SNAPSHOT_CAPTURE_SECRET`. It **must match** the same-named secret stored on the Cloudflare Pages project (**Settings → Variables and Secrets → Production**). The Pages secret is what the worker compares against; the Actions secret is what the workflow sends. If these two values diverge, every scheduled run will return `unauthorized` and fail.

Set the GitHub Actions secret under: **Settings → Secrets and variables → Actions → New repository secret**. Never commit it, never echo it, never paste it into commit messages.

**Idempotent skip:** the worker refuses to overwrite an existing same-day snapshot unless the request includes `?overwrite=true`. The workflow does **not** pass `overwrite=true`, so if a manual capture has already run for the day, the worker returns `status: "already_exists_for_today"` and the workflow treats that as a success — not a failure. This means it is safe to run the workflow manually before or after the scheduled time.

**Hard-fail statuses (workflow fails red):**
- HTTP non-200 with a non-JSON response body
- `unauthorized` — secret mismatch between GitHub and Cloudflare
- `snapshot_storage_not_configured` — KV namespace not bound on Pages
- `capture_secret_not_configured` — secret not set on Pages
- `nexar_not_configured` — Nexar OAuth credentials not set on Pages
- any other shape where `success !== true`

**Logs are sanitized.** The workflow only prints the response fields `success`, `status`, `message`, `snapshotDate`, `key`, `overwritten`, `categoryCount`, `skuCount`, `callsUsed`, `maxCalls`, `storageConfigured`, `captureSecretConfigured`, `nexarConfigured`, `schemaVersion`. The secret is sent as a request header, never written to logs; GitHub Actions also auto-masks the value if it ever leaks.

### Current source evidence layer (Phase 14A)

The customer asked: *"is this category move real?"* That answer needs price + inventory + multi-distributor evidence over time. The trend engine in [`snapshotTrends.ts`](webapp/src/sources/snapshotTrends.ts) is the long-term answer, but it's gated on ≥2 daily snapshots. To bridge the wait, the **latest** snapshot can already support source-confidence and distributor-transparency labels today — without faking history.

**Endpoint:** `GET /api/snapshots/evidence/latest`. Read-only, never calls Nexar, never triggers capture. Reads the latest snapshot from KV, derives evidence in [`snapshotEvidence.ts`](webapp/src/sources/snapshotEvidence.ts), returns:

```jsonc
{
  "configured": true,
  "status": "ok",
  "latestSnapshotDate": "2026-04-28",
  "evidence": {
    "snapshotDate": "2026-04-28",
    "capturedAt": "…",
    "source": "octopart_nexar",
    "mode": "representative_basket_preview",
    "overallEvidenceStatus": "moderate_current_evidence",
    "overallSourceConfidenceScore": 72,
    "categoryCount": 2,
    "skuCount": 4,
    "categories": [
      {
        "categoryId": "pm_ldo",
        "categoryLabel": "LDO Regulators",
        "snapshotDate": "2026-04-28",
        "representativeSkuCount": 2,
        "quotedSkuCount": 2,
        "validSkuCount": 2,
        "failedSkuCount": 0,
        "trustedDistributorCount": 5,
        "trustedDistributors": ["DigiKey","Texas Instruments","Mouser","Arrow","TME"],
        "avgTrustedPrice": 4.7405,
        "medianTrustedPrice": 4.7405,
        "totalTrustedInventory": 191911,
        "totalBrokerInventory": 907256,
        "brokerInventoryRatio": 0.825,
        "sourceConfidenceScore": 100,
        "evidenceStatus": "strong_current_evidence",
        "warnings": [],
        "skus": [/* per-SKU evidence — see SkuEvidence type */]
      }
    ]
  },
  "trendReadiness": {
    "status": "pending_until_two_snapshots",
    "observationCount": 1,
    "firstDate": "2026-04-28",
    "latestDate": "2026-04-28"
  }
}
```

**Source-confidence scoring (0-100, additive, clamped).** Documented in code:

| +pts | Rule |
|---|---|
| +25 | At least one trusted/core distributor has a price (`avgTrustedPrice != null`) |
| +25 | At least one trusted/core distributor has inventory > 0 |
| +20 | 3+ trusted/core distributors are present in the category |
| +15 | The primary SKU has valid data (status `ok`) |
| +10 | Broker inventory is separately tracked and excluded from core signal (always true in our schema) |
| +5  | No failed-SKU warnings |

| Score | Status |
|---|---|
| 80-100 | `strong_current_evidence` |
| 60-79  | `moderate_current_evidence` |
| 40-59  | `weak_current_evidence` |
| <40    | `insufficient_current_evidence` |

The same scoring shape is applied per-SKU; the top-level `overallEvidenceStatus` is the **worst** category status (conservative — if any category is weak, the dashboard says weak).

**This is current evidence quality — NOT a shortage signal.** Shortage / easing labels stay gated behind the trend endpoint and require ≥2 dated snapshots.

**Dedup rule.** Snapshot capture stores raw `sourceObservations[]` exactly as Nexar returned them. The evidence layer dedupes only the *derived* output:

> Same `source + canonical(distributor) + currency + unitPrice + availableInventory` → keep one.

Canonical names (e.g. "Digi-Key" → "DigiKey", "Arrow Electronics" → "Arrow") come from [`sourceTypes.ts`](webapp/src/data/sourceTypes.ts). Distinct prices or distinct stock counts from the same distributor are **not** collapsed — they are real, separately-informative observations (e.g. Cut Tape qty=1 vs Tape & Reel qty=3000 from the same distributor at different price breaks). The duplicate count removed is reported as `duplicateObservationCount` per SKU; the kept count is `cleanedObservationCount`.

**UI surface.** The legend status line gains a `Source evidence: <status> (<score>/100)` segment and a `Trend signal: pending until 2 daily snapshots` segment when the trends endpoint reports insufficient history. Inside each NX-marked cell's tooltip, a "Snapshot evidence" section appears with confidence score, trusted distributors, trusted vs broker inventory, failed-SKU count, and the same trend-pending caveat — so a user can hover and see the underlying evidence behind the latest values without leaving the table.

### Representative basket coverage (Phase 15A)

The customer needs more than the original 4-SKU tiny preview to feel confident the table is a real source-of-truth view. Phase 15A expands the **monitored catalog** while keeping the **daily-sampled** set within the existing Nexar Evaluation quota cap. The two are now distinct:

- **Monitored catalog** — what the dashboard *recognizes* as representative TI categories (7 categories, 14 SKUs as of this phase). Lives in [`tiBasket.ts`](webapp/src/data/tiBasket.ts).
- **Daily-sampled set** — what `POST /api/snapshots/capture` actually fetches each day. Hard-capped at `BASKET_PREVIEW_MAX_CALLS` (= 4). The sampling helper `selectSampledSkus()` deterministically picks the top-N by `(samplingPriority, categoryRole, role)`.

Today the cap of 4 is consumed by the two anchor categories — `pm_ldo` and `pm_batt`, both at `samplingPriority: 1`. The five additional categories (`pm_dcdc`, `amp_op`, `dac_adc`, `if_can`, `mcu_msp`, all at `samplingPriority: 2-3`) sit in the **monitored watchlist** and only start daily-sampling once `BASKET_PREVIEW_MAX_CALLS` is raised — gated on a paid Nexar supply plan. **Capture call count does not change in this phase.**

**Catalog metadata.** Per-category: `categoryRole` (`anchor` / `secondary` / `watchlist`), `whyItMatters` (investor-facing one-liner explaining why the category is a meaningful price-signal proxy), `sourceCoverageTarget` (which sources we want to cover for this category). Per-SKU: `samplingPriority` (1 → sampled first, 3 → watchlist), `fallbackFor` (when this SKU is a fallback for a primary, the primary's mpn), plus the existing `representativeReason` / `importanceTier` / `sourceCoverageTarget` from Phase 10.

**Endpoints:**

| Method | Path | Behavior |
|---|---|---|
| `GET` | `/api/nexar/basket-coverage` | **NEW.** Read-only catalog reflection. No Nexar calls. Returns full monitored catalog with `sampledSkus` / `unsampledSkus` arrays per category, plus `currentSampleLimit` and `sampleLimitReason`. Cheap; safe for page-load fetch. |
| `GET` | `/api/snapshots/evidence/latest` | Now includes a top-level `coverage` block: `{ basketCatalogSkuCount, sampledSkuCount, unsampledSkuCount, sampleLimit, sampleLimitReason }`. |
| `POST` | `/api/snapshots/capture` | Internally uses `selectSampledSkus` instead of taking all SKUs. Records coverage detail in `snapshot.metadata` (`sampledSkus`, `unsampledSkus`, `sampleLimit`, `sampleLimitReason`) so historical snapshots remember which subset was sampled. |

**UI surface.** The legend gains a `Basket coverage: <sampled> / <total> sampled (quota-limited)` segment. Each NX-marked tooltip's "Snapshot evidence" section gains a `Representative coverage: sampled N of M monitored SKUs` line, and (when applicable) `· N watchlist pending higher quota` in amber. Subtle, no redesign.

**This protects against false confidence from a too-small basket.** A user looking at the dashboard sees "4 of 14 sampled" rather than "4 SKUs" — making the limit and the expansion path visible.

### Quota-safe rotating sampling (Phase 15B)

Phase 15A grew the catalog to 14 SKUs but the daily Nexar quota cap (`BASKET_PREVIEW_MAX_CALLS = 4`) stayed put. Without rotation, the same 4 anchor SKUs would be sampled every day and the other 10 would never accumulate observed history. Phase 15B fixes that with **anchor + rotation** — a deterministic, date-driven policy that keeps the daily call count flat:

- **Daily cap stays at 4.** No new Nexar calls. Capture endpoint only — page loads never trigger capture or fan out to Nexar from the UI.
- **Catalog vs. sampled set differ on purpose.** Catalog is 14 SKUs across 7 categories. Sampled-today is up to 4 SKUs.
- **2 anchor continuity slots.** One primary per anchor category (`pm_ldo`, `pm_batt`) — sampled every day so price/inventory series for the most-trafficked TI franchises remain unbroken.
- **2 rotation slots.** The remaining 5 secondary/watchlist categories (`amp_op`, `dac_adc`, `pm_dcdc`, `if_can`, `mcu_msp`) cycle through using `rotationIndex = days-since-1970-01-01-UTC`. Each day's pick is `(rotationIndex × rotationSlots + slot) mod rotationPoolSize`. Same UTC date → same SKUs everywhere (capture, basket-preview, basket-coverage). Adjacent slot indices are always distinct mod the pool size, so the same category never appears twice in one day's plan.
- **Fallback substitution on failure.** If the most recent stored snapshot recorded an anchor primary at `status: error` or `no_match`, capture substitutes the anchor's `legacy_fallback` SKU into that slot for one day (reason: `fallback_for_failed_primary`). This consumes the same one Nexar call — the slot count is unchanged.
- **Anchors never rotate out.** Anchors are continuity, not rotation. If you raise `BASKET_PREVIEW_MAX_CALLS`, anchors keep their slots and the rotation pool gets more concurrent slots per day (the cycle shortens).
- **No fake history.** The system never invents a past observation for an unsampled SKU. Unsampled categories simply have no datapoint for that day; their history begins on the day they next land in a rotation slot.
- **`nextRotationPreview` is a planned simulation, not observed data.** It re-runs the same selector against future UTC dates so the UI can answer "when will this category next be sampled?". It is not a promise — if the catalog shape changes, the plan changes with it.

`estimatedFullCycleDays = ceil(rotationPoolSize / rotationSlots)`. Today: `ceil(5 / 2) = 3 days` to touch every rotation-pool category at least once. Anchors are touched daily on top of that.

**Endpoint changes (Phase 15B):**

| Method | Path | New behavior |
|---|---|---|
| `GET` | `/api/nexar/basket-coverage` | Adds `samplingPolicy`, `snapshotDate`, `rotationIndex`, `rotationPoolSize`, `rotationSlots`, `anchorSlots`, `estimatedFullCycleDays`, `nextRotationPreview[]` (next 7 UTC days). Per-category: `sampledToday`, `nextExpectedSampleDate`, plus `reason` on each `sampledSkus[]` / `unsampledSkus[]` row. Still read-only; never calls Nexar. |
| `GET` | `/api/nexar/basket-preview` | Now selects via the rotating policy (same SKUs as capture for the day). Still hard-bounded to `BASKET_PREVIEW_MAX_CALLS`. Coverage block in the response carries the rotation metadata. |
| `POST` | `/api/snapshots/capture` | Reads the previous snapshot (one KV `get`) to detect anchor-primary failures; passes them as `recentlyFailedMpns` to `selectSampledSkus` so the day's plan substitutes a fallback for that slot. Records `samplingPolicy`, `rotationIndex`, `estimatedFullCycleDays`, `sampledSkus` (with `reason`), `unsampledSkus`, and `nextRotationPreview` into `snapshot.metadata`. Old snapshots that pre-date these keys remain readable. |
| `GET` | `/api/snapshots/evidence/latest` | `coverage` block now also exposes `samplingPolicy`, `rotationIndex`, `estimatedFullCycleDays`. |

**UI surface.** The legend status line becomes `Basket coverage: 4 / 14 sampled today · rotating coverage · full cycle ~3 days`. Inside an NX-marked tooltip, the snapshot-evidence section gains a one-line `Sampling policy: anchor + rotation`; for cells whose category is **not** sampled today, an amber line appears: `Watchlist category — next expected sample: YYYY-MM-DD`. No redesign.

### Canonical TI taxonomy and free-source strategy (Phase 16A)

A Nexar evaluation cap of 4 calls/day is the permanent ceiling — there is no paid-quota plan being pursued. To keep the dashboard honest about coverage, Phase 16A separates the **canonical TI taxonomy** (what the dashboard *claims* to monitor) from the **per-source coverage** (what each source actually fills in).

**The 8 major groups and their 28 customer-facing subcategories** live in [`tiTaxonomy.ts`](webapp/src/data/tiTaxonomy.ts):

| Group | Subcategories |
|---|---|
| Power Management (5) | LDO Regulators · AC/DC Switching · DC/DC Switching · Supervisor & Reset · Battery Mgmt |
| Amplifiers (3) | Op-Amps · Instrumentation · Audio Amps |
| Data Converters (2) | ADC · DAC |
| Interface ICs (3) | CAN Transceivers · LIN Transceivers · Ethernet PHYs |
| Isolation (2) | Digital Isolators · Reinforced Isolators |
| Microcontrollers (5) | MSP430 · C2000 Real-Time · MSPM0 · SimpleLink · Sitara MPU |
| GaN Power (3) | LMG342x (600V) · LMG3650 (TOLL) · LMG5200 (80V) |
| Data Center Power (5) | 48V Bus Converters · Smart Power Stages · eFuses · Hot-Swap Controllers · TPS536xx (AI Power) |

Each subcategory has a stable canonical id (e.g. `power_ldo`, `mcu_msp430`, `dc_tps536xx_ai_power`). Existing legacy ids (`pm_ldo`, `mcu_msp`, `dc_tps`, …) keep working — they map to the canonical id via `LEGACY_TO_CANONICAL` in `tiTaxonomy.ts`. New records carry both ids so historical snapshots remain readable.

**Per-source coverage today:**

| Source | Role | Coverage | Cost |
|---|---|---|---|
| Mouser | **Free full backbone** | All 28 subcategories daily; price + AvailabilityInStock + lead-time when Mouser exposes them | Free |
| Nexar (Octopart) | **Sparse rotating corroboration** | 4 SKUs/day, anchor + UTC-day rotation across 7 categories | Evaluation quota only |
| TI Direct | future | — | — |
| DigiKey Direct | future | — | — |
| Arrow Direct | future | — | — |

**Source agreement is what the customer cares about — not raw coverage count.** A canonical subcategory is most trustworthy when both Mouser and Nexar return prices that agree within 5%; that is `strong_agreement`. 5–15% delta is `moderate_agreement`; >15% is `divergent`. When only one source has data, `single_source_only`. When neither has data yet, `insufficient_data`.

**No fake history.** Mouser and Nexar snapshots are stored as raw observed data — never synthesized. Trends (shortage / easing) still require ≥2 dated snapshots and are gated behind the trends endpoint as before.

**Endpoints (Phase 16A):**

| Method | Path | Behavior |
|---|---|---|
| `GET` | `/api/ti/taxonomy` | **NEW.** The canonical taxonomy + a coverage rollup. Read-only; no external calls. |
| `GET` | `/api/nexar/basket-coverage` | Adds a `taxonomyCoverage` block (which canonical subcategories the rep basket covers vs not) and a top-level `taxonomyVersion`. Still read-only. |
| `POST` | `/api/snapshots/mouser/capture` | **NEW.** Free full Mouser backbone capture. Same `SNAPSHOT_CAPTURE_SECRET`. Stores under `source-snapshots/texas_instruments/mouser_direct/full_mouser_category_snapshot/YYYY-MM-DD`. Idempotent per UTC date; `?overwrite=true` replaces. |
| `GET` | `/api/snapshots/mouser/latest` | **NEW.** Read-only; latest stored Mouser snapshot. |
| `GET` | `/api/snapshots/mouser/history?days=30` | **NEW.** Window of stored Mouser snapshots (max 90 days). |
| `GET` | `/api/snapshots/mouser/trends?days=30` | **NEW.** Reuses the existing trend engine over Mouser snapshots — `insufficient_history` until ≥2 dated snapshots. |
| `GET` | `/api/snapshots/evidence/combined` | **NEW.** Combines latest Mouser + latest Nexar snapshots. Emits `sourceAgreement[]` per canonical subcategory with price delta, inventory delta, and `agreementStatus`. Includes `legacyToCanonical` so the UI can map cell ids to canonical ids without shipping the taxonomy module to the browser. |

**Snapshot schema additions.** `Snapshot.mode` now accepts `'full_mouser_category_snapshot'`. Each `SnapshotCategory` carries an optional `canonicalCategoryId`. Older snapshots remain readable.

**UI surface.** The legend gains a subtle line: `Taxonomy: 28 TI subcategories · Mouser backbone · Nexar rotating corroboration · Mouser snapshot YYYY-MM-DD · Nexar snapshot YYYY-MM-DD`. Inside the per-cell tooltip, when both sources have observed today, a "Combined source evidence" block appears with Mouser price, Nexar price, price delta %, inventory comparison, and the agreement status. Shortage/easing labels still require ≥2 dated snapshots — Phase 16A surfaces *agreement*, not direction.

**GitHub Actions workflow.** [`.github/workflows/ti-snapshot-capture.yml`](.github/workflows/ti-snapshot-capture.yml) now runs Mouser capture *first*, then Nexar capture, in a single daily run (07:30 UTC). Mouser-first ordering means the dashboard always gets a complete daily backbone even if Nexar fails. Both treat `already_exists_for_today` as success. Total Nexar calls per day remains ≤ 4.

### Source Agreement Table (Phase 16B)

Phase 16A made the combined-evidence data available, but it was hidden inside per-cell tooltips and raw JSON. Phase 16B surfaces it as a readable, sortable table at the top of the page so the customer can see — at a glance — where Mouser and Nexar agree, where they diverge, and where coverage is single-source today.

**Where it appears.** Directly below the page legend and above the existing live signal summary. No redesign of the main grid — the table is a self-contained strip that consumes the already-fetched [`/api/snapshots/evidence/combined`](#endpoints-phase-16a) payload (no extra page-load fetch, no Nexar calls).

**What "agreement" means.** For each canonical TI subcategory the worker returns:

- `mouserPrice` — Mouser-direct trusted average for that subcategory today.
- `nexarTrustedPrice` — Nexar trusted average for the same subcategory today (only present if Nexar's rotating sample touched the subcategory).
- `priceDeltaPct = (nexar − mouser) / mouser × 100`.
- `agreementStatus`:
  - `strong_agreement` — both sources priced; |Δ| ≤ 5%.
  - `moderate_agreement` — both sources priced; |Δ| ≤ 15%.
  - `divergent` — both sources priced; |Δ| > 15%.
  - `single_source_only` — only one of the two sources priced today.
  - `insufficient_data` — neither source priced today.

**Sort order** (most-actionable first): `divergent` → `moderate_agreement` → `strong_agreement` → `single_source_only` → `insufficient_data`. Ties break alphabetically by canonical id so the order is stable across reloads.

**Filter chips.** Four chips above the table — `All`, `Divergent`, `Agreement` (strong + moderate), `Single-source only` — let the customer narrow to the rows they care about. Counts in chip labels reflect the full result set, not the current filter.

**Summary cards** above the table:
- `Total categories` (always 28 — the canonical taxonomy)
- `Both sources` — how many subcategories Mouser AND Nexar priced today
- `Strong / moderate` — how many of those are within ±15%
- `Divergent` — how many of those exceed ±15%
- `Single-source only` — how many are only one of the two sources

**Why single-source rows are not bad.** Nexar runs under a permanent 4-call/day evaluation cap. Even with anchor + UTC-day rotation it can only touch a small subset of the 28 subcategories on any given day. Mouser is the full free backbone — every subcategory has a Mouser observation daily. So the *expected* steady-state is: **most rows are single-source (Mouser only)**, a handful are dual-sourced (Nexar's rotation hit them today), and a few are divergent or in agreement. Single-source is the *normal* mode of operation, not a degraded state.

**Why this is not yet trend direction.** This table answers "do my two sources agree today?" — it deliberately does NOT answer "is supply tightening or easing?". Shortage / easing labels still require ≥2 dated snapshots in the trends endpoint and stay gated in the existing trend-readiness path. The table includes a small italic caveat reinforcing this.

**Graceful empty / partial states.**
- No `combinedEvidence` yet → "Waiting for Mouser + Nexar snapshots…" (slim header strip).
- KV not configured → "Snapshot storage not configured." (informational, not an error).
- `status: mouser_only` (Mouser captured, Nexar not yet) → "Mouser backbone active (YYYY-MM-DD); Nexar corroboration pending."
- All rows single-source → table renders normally; this is by design.

### Trend labels and gating (Phase 17A)

The Source Agreement Table tells the customer "do my two sources agree today?". It does not — and must not — answer "is this category in shortage or easing?". Phase 17A adds a separate **Trend** column that does answer that question, but **only** where dated-snapshot history actually supports the answer. Everywhere else it shows `Pending`.

**Strict rules.**
- **Source agreement is not trend.** Two sources agreeing on today's price says nothing about direction. The Trend column is computed from dated snapshots only.
- **Need ≥2 distinct UTC-dated snapshots** for the chosen source. With only one snapshot, `Pending`.
- **No fake history.** The trend engine consumes the actual stored snapshots only. It never synthesizes intermediate dates and never carries values forward.

**Per-row resolution (worker-side, in `/api/snapshots/evidence/combined`):**
- Compute Mouser trend across the last 30 days of stored Mouser snapshots.
- Compute Nexar trend across the last 30 days of stored Nexar snapshots.
- For each canonical subcategory:
  1. **Prefer Mouser** when Mouser produced both `priceChangePct` and `inventoryChangePct` for the row — Mouser is the full backbone covering all 28 subcategories.
  2. **Fall back to Nexar** when Mouser has no usable trend (because Mouser still needs ≥2 snapshots, or because that category is missing from one Mouser run). Nexar's rotating sample only covers a handful of canonical subcategories on any given day, so Nexar fallback is sparse by design.
  3. **If both sources have a usable, materially-disagreeing signal**, the row is downgraded to `Mixed` and the per-row payload includes both `mouserSignal` and `nexarSignal` plus a `sourcesDisagree: true` flag for tooltips.
  4. **Otherwise** the row stays `Pending` (`signal: 'insufficient_history'`, `source: null`).
- Trend signals reuse the existing engine in [`snapshotTrends.ts`](webapp/src/sources/snapshotTrends.ts): `possible_shortage`, `easing_supply`, `tight_but_unpriced`, `price_pressure_without_stock_signal`, `mixed`, `insufficient_history`.

**Endpoint additions (Phase 17A) — same `/api/snapshots/evidence/combined`, no new endpoints, no extra fetches from the page.**

```
{
  ...existing fields,
  sourceAgreement: [{
    ...existing fields,
    trend: {
      signal,                        // 'possible_shortage' | 'easing_supply' | 'tight_but_unpriced'
                                     //   | 'price_pressure_without_stock_signal' | 'mixed' | 'insufficient_history'
      source,                        // 'mouser' | 'nexar' | null
      priceChangePct,
      inventoryChangePct,
      firstDate, latestDate,
      mouserSignal, nexarSignal,     // populated when both sources had a usable trend
      sourcesDisagree,               // true → row downgraded to 'mixed'
      observationCount               // dated snapshots powering the chosen source's trend
    }
  }],
  trendReadiness: {
    mouser: { status, observationCount, firstDate, latestDate },
    nexar:  { status, observationCount, firstDate, latestDate },
  },
  sourceTrendStatus: 'mouser_ready' | 'nexar_ready' | 'both_ready' | 'pending',
}
```

**UI surface (no redesign).** The Source Agreement Table gains one new column — `Trend` — with values:

| Signal | Label |
|---|---|
| `possible_shortage` | Possible shortage |
| `easing_supply` | Easing supply |
| `tight_but_unpriced` | Tight inventory |
| `price_pressure_without_stock_signal` | Price pressure |
| `mixed` | Mixed |
| `insufficient_history` | Pending |

Each cell carries the source as a small subtag (`· mouser` / `· nexar`) and an amber `· sources disagree` tag when the resolution had to downgrade to `Mixed` due to source disagreement. Hovering the cell shows `Trend uses dated snapshots, not same-day source comparison.` (or `Needs 2 dated snapshots.` for the `Pending` state).

A small **Trend readiness** line appears just above the table:

```
Trend readiness: Mouser: N snapshots · pending until 2 dated snapshots · Nexar: M snapshots · ready
                 Trend uses dated snapshots, not same-day source comparison.
```

**Why Mouser preferred?** Mouser is the free full backbone — every category has a Mouser observation daily. Nexar only touches the rotating sample subset (≤ 4 SKUs/day). Mouser-preferred resolution maximizes the number of categories that can ever leave `Pending`. Nexar fallback covers the early window before Mouser has accumulated 2 dated snapshots, and then quietly fades out as Mouser catches up.

#### Trend confidence (Phase 17B)

Phase 17A makes labels appear only where dated history supports them. Phase 17B adds a **confidence band** so a 2-day Nexar-only signal is never read as a fully validated direction call. Each row's `trend` payload now includes:

```
trend: {
  ...existing fields,
  trendConfidence: 'high' | 'medium' | 'low' | 'pending',
  trendConfidenceReason: '...',          // human-readable explanation
  confidenceScore: 0..100,               // pending 0–25, low 35–50, medium 60–75, high 80–95
}
```

The top-level `trendConfidenceCounts` field is a histogram of the four bands across all 28 canonical subcategories so the UI can show a one-line summary above the table.

**Bands:**

| Confidence | When it fires | Score | Reason copy |
|---|---|---:|---|
| `pending` | `signal === 'insufficient_history'` | 10 | "Needs 2 dated snapshots from at least one source." |
| `low` | Only Nexar useful, `observationCount === 2` (just-enough Nexar history, no Mouser corroboration) | 40 | "Early Nexar-only trend; Mouser backbone needs another dated snapshot." |
| `low` | Both sources useful but signals materially disagree | 45 | "Sources disagree on direction (Mouser: …; Nexar: …). Treat as low-confidence." |
| `medium` | Mouser useful, Nexar missing | 65 | "Mouser backbone trend; Nexar corroboration not yet available for this category." |
| `medium` | Nexar useful with `observationCount ≥ 3`, Mouser missing | 65 | "Nexar trend with 3+ dated snapshots; Mouser corroboration not yet available." |
| `high` | Both sources useful, signals agree | 85 | "Both Mouser and Nexar trends agree on direction." |

**Why Nexar-only 2-day signals are low confidence.** Two dated points is the absolute minimum for a slope, and Nexar's rotating sample touches each category infrequently — a 2-day Nexar trend can be a real signal *or* the artifact of a single bad observation. We surface it (so divergent days aren't hidden) but tag it `Low confidence` so the customer doesn't read it as conclusive.

**Why Mouser becomes primary after 2 snapshots.** Once Mouser has ≥2 dated snapshots, every canonical subcategory has the same 2-point history at minimum, computed from the full backbone — there is no rotation gap. Per-row resolution prefers Mouser; Nexar then either corroborates (→ `High`), disagrees (→ `Low` and `signal: mixed`), or is silent (→ `Medium`).

**Why mixed signals are not hidden.** When both sources disagree on direction, the row stays visible with `signal: 'mixed'`, `sourcesDisagree: true`, `Low confidence`, and a tooltip naming both source signals. Hiding the disagreement would be worse than showing it cautiously.

**Why pending is not a failure.** Until Mouser hits the 2-snapshot threshold (next daily run after first capture), most rows stay `Pending`. That's the conservative, honest state — not a bug. The Trend confidence summary above the table makes the count visible.

**UI display.** Each Trend cell now renders `<Label> · <source> · <Confidence band>` with the confidence text colored by band (mint = high, teal = medium, amber = low, muted = pending). The hover tooltip on the cell includes `Confidence: <band>. Reason: <trendConfidenceReason>` so the customer can see exactly why the band was assigned.

### Manual distributor evidence import (Phase 18A)

Nexar will not be paid-tier and aggressive scraping is off the table — but the customer still wants DigiKey, Arrow, and TI.com pricing alongside Mouser. Phase 18A adds a **manual import adapter** so an operator can paste or upload distributor data from a portal/export and land it as a normalized `Snapshot` with explicit provenance metadata. This is observed evidence, not synthesized history.

**Why it exists.** It unblocks DigiKey/Arrow/TI evidence today without adding a paid API dependency or a brittle scraper. The cost is a manual operator step; the upside is full provenance and zero quota risk.

**Accepted manual sources.**

| `source` | KV prefix |
|---|---|
| `digikey_manual` | `source-snapshots/texas_instruments/digikey_manual/manual_distributor_snapshot/YYYY-MM-DD` |
| `arrow_manual` | `source-snapshots/texas_instruments/arrow_manual/manual_distributor_snapshot/YYYY-MM-DD` |
| `ti_manual` | `source-snapshots/texas_instruments/ti_manual/manual_distributor_snapshot/YYYY-MM-DD` |
| `other_manual` | `source-snapshots/texas_instruments/other_manual/manual_distributor_snapshot/YYYY-MM-DD` |

**Endpoints.**

| Method | Path | Behavior |
|---|---|---|
| `POST` | `/api/snapshots/manual/import` | Validates and stores one snapshot per `(source, snapshotDate)`. Auth: `X-Capture-Secret` (same as Mouser/Nexar capture). Idempotent per UTC date; `?overwrite=true` replaces. |
| `GET` | `/api/snapshots/manual/latest?source=digikey_manual` | Latest stored manual snapshot for the given source. |
| `GET` | `/api/snapshots/manual/history?source=digikey_manual&days=30` | Window of stored manual snapshots (max 90 days). |
| `GET` | `/api/snapshots/evidence/combined` | Now also reads the latest manual snapshots and joins them per canonical subcategory; see "Combined evidence changes" below. |

**JSON payload shape.**

```json
{
  "source": "digikey_manual",
  "snapshotDate": "2026-04-30",
  "capturedAt": "2026-04-30T12:34:56Z",
  "provenance": {
    "importedBy": "operator",
    "sourceUrl": "https://www.digikey.com/...",
    "sourceFileName": "digikey-export-20260430.csv",
    "notes": "exported via DigiKey customer portal"
  },
  "rows": [
    {
      "canonicalCategoryId": "power_ldo",
      "legacyPartMapId": "pm_ldo",
      "categoryLabel": "LDO Regulators",
      "mpn": "TPS7A8300RGWR",
      "distributor": "DigiKey",
      "unitPrice": 7.12,
      "availableInventory": 4521,
      "leadTimeDays": 84,
      "currency": "USD",
      "observedAt": "2026-04-30T12:30:00Z",
      "confidence": "manual_operator_import"
    }
  ]
}
```

**Mapping rules** (per row):
1. If `canonicalCategoryId` is present, use it.
2. Else map `legacyPartMapId` via `LEGACY_TO_CANONICAL`.
3. Else look up the MPN in `PART_MAP` to find its category.
4. Otherwise the row is kept under `categoryId: 'manual_unmapped'` with a warning. We never silently drop rows.

**Validation rules.** `source` must be allowed; `rows` is required and ≤ 500; per row `mpn` and `distributor` are required strings; `unitPrice`, `availableInventory`, `leadTimeDays` must be numbers or null; negatives are rejected; `currency` defaults to `USD`. Errors come back as `{ code, message }` with HTTP 400 — no stack traces.

**Confidence handling.** Each manual observation is tagged `confidence: 'manual_operator_import'` (unless the operator explicitly marks it `authorized_or_core`). Manual rows do **not** flow into the trusted-available signal pool by default — they're carried as additional `sourceObservations` only. This is what protects the Mouser backbone from being silently overridden by paste-from-screen data.

**Example curl.** The capture secret is read from your shell — never paste it into the README or commit.

```bash
curl -X POST 'https://texas-instruments-dashboard-final.pages.dev/api/snapshots/manual/import' \
  -H "X-Capture-Secret: $SNAPSHOT_CAPTURE_SECRET" \
  -H 'Content-Type: application/json' \
  --data @digikey-2026-04-30.json
```

**Combined evidence changes.** `/api/snapshots/evidence/combined` now also returns:

```
{
  ...existing fields,
  manualSources: {
    digikey_manual: { latestSnapshotDate, categoryCount, skuCount } | null,
    arrow_manual:   { latestSnapshotDate, categoryCount, skuCount } | null,
    ti_manual:      { latestSnapshotDate, categoryCount, skuCount } | null,
    other_manual:   { latestSnapshotDate, categoryCount, skuCount } | null
  },
  manualSourceStatus: 'manual_sources_available' | 'no_manual_sources',
  sourceAgreement: [{
    ...existing fields,
    manualEvidence: [{
      source, distributor,
      unitPrice, availableInventory, leadTimeDays, observedAt,
      priceDeltaVsMouserPct, inventoryDeltaVsMouserPct
    }],
    agreementCorroboration: {
      corroboratingSourceCount,           // |Δ| ≤ 5% vs Mouser
      divergentManualSourceCount,         // |Δ| > 15% vs Mouser
      manualSourcesPresent,               // ['digikey_manual', ...]
      warning                             // 'manual_source_divergence' | null
    }
  }]
}
```

**Manual evidence does not override Mouser backbone.** The existing `agreementStatus`, `trend`, and `trendConfidence` fields are unchanged by manual sources. Manual rows only add per-row context plus the optional `manual_source_divergence` warning.

**UI surface (no redesign).** Below the Source State cell, a small subtext line appears when manual evidence exists for a row:

```
Manual evidence: 1 source (digikey)              ← muted
Manual evidence: 2 sources (digikey, arrow) · manual divergence   ← amber tag if divergent
```

Hovering the line shows each manual source's price and the price delta vs Mouser.

**No page-load capture.** Manual import is `POST` only and gated by `SNAPSHOT_CAPTURE_SECRET`. The browser bundle never invokes it. No new client-side fetches were added.

**No paid API dependency.** This adapter ingests data the operator already has access to, on the operator's terms, with explicit provenance.

### DigiKey sandbox adapter (Phase 19A)

A DigiKey **sandbox** application has been provisioned. Phase 19A adds a small, defensive connectivity adapter so we can verify OAuth + product/price/inventory reads against the sandbox before building any DigiKey snapshot pipeline. **The adapter is not customer-facing yet** — it does not write to KV, it does not change combined evidence, and it never runs from page load.

**Sandbox-only.** The adapter refuses to run unless `DIGIKEY_ENV === 'sandbox'`. Production DigiKey endpoints are not touched in this phase.

**Required environment variables** (set on the Cloudflare Pages project, never in `.dev.vars` checked into git):

| Var | Purpose |
|---|---|
| `DIGIKEY_CLIENT_ID` | DigiKey sandbox app client id |
| `DIGIKEY_CLIENT_SECRET` | DigiKey sandbox app client secret |
| `DIGIKEY_ENV` | Must be exactly `sandbox`. Anything else → adapter refuses to run. |

The adapter never logs the client id, the client secret, or the access token. The probe response also never echoes them back.

**Endpoints.**

| Method | Path | Auth | Behavior |
|---|---|---|---|
| `GET` | `/api/digikey/status` | none | Returns `{ configured, env, clientIdConfigured, clientSecretConfigured, sandboxOnly: true, probeEndpoint, probeMaxMpns }`. Booleans only — never returns secret values. |
| `POST` | `/api/digikey/sandbox/probe` | `X-Capture-Secret` (same shared secret as Mouser/Nexar/manual capture) | Accepts `{ "mpns": ["TPS7A8300RGWR", ...] }`. Max **3** MPNs per probe. Hits the DigiKey sandbox via OAuth client_credentials + v4 keyword search. Returns a normalized result per MPN. **Never stores to KV.** |

**Probe response shape:**

```
{
  success: boolean,
  status: 'ok' | 'partial' | 'no_results' | 'digikey_auth_failed' | 'digikey_env_not_sandbox' | 'digikey_not_configured' | 'invalid_payload' | 'too_many_mpns',
  env: 'sandbox' | 'missing' | 'unsupported',
  callsAttempted: number,
  results: [{
    mpn,
    found,
    rawStatus,           // 'ok' | 'no_match' | 'error' | 'auth_failed' | 'rate_limited'
    unitPrice,
    availableInventory,
    leadTimeDays,
    currency,
    distributor: 'DigiKey',
    warnings: [...]
  }],
  errors: [{ code, message }]
}
```

**Defensive behavior.** When the DigiKey response shape is unexpected, the adapter records the HTTP status and a warning code (e.g. `digikey_no_products_in_response`, `digikey_no_price_in_response`) rather than crashing. When auth fails, every subsequent MPN is skipped and the overall status becomes `digikey_auth_failed`. **No fabricated success.**

**Example curl** (the secret is read from your shell — never paste it into the README or commit):

```bash
curl -s "https://texas-instruments-dashboard-final.pages.dev/api/digikey/status"

curl -X POST 'https://texas-instruments-dashboard-final.pages.dev/api/digikey/sandbox/probe' \
  -H "X-Capture-Secret: $SNAPSHOT_CAPTURE_SECRET" \
  -H 'Content-Type: application/json' \
  --data '{"mpns": ["TPS7A8300RGWR", "BQ25896RTWT"]}'
```

**No page-load calls.** Probe is `POST` only and auth-gated. The browser bundle does not invoke it. No new client-side fetches.
**No KV writes.** Phase 19A is connectivity verification only.
**No customer-facing exposure.** Source agreement, trends, manual evidence, and the dashboard UI are unchanged.

#### DigiKey sandbox 403 checklist (Phase 19A.1)

If the probe returns `digikey_product_forbidden` / `digikey_product_not_entitled` / `digikey_auth_failed`, the response now includes a `diagnostics` block that pinpoints the failure stage and a sanitized DigiKey error code without ever echoing credentials. Walk through this list:

1. **Open the DigiKey developer portal.** Go to your sandbox application's "Apps" entry.
2. **ProductInformation V4** is selected as one of the app's APIs/products. (If only V3 is selected, V4 endpoints will return 403.)
3. **Click _Save_** after toggling APIs/products on. Toggling alone is not enough — Save commits the entitlement.
4. **App key status is _Approved_.** Pending/Rejected keys cannot mint usable tokens against V4.
5. **Wait 5–10 minutes after Save.** Entitlement propagation is asynchronous on the sandbox; new approvals can take a few minutes before product calls succeed even though the token endpoint already mints tokens.
6. **Confirm the env vars come from the same sandbox app.** A common mismatch is using a sandbox `client_id` with a production `client_secret` (or vice versa) — token issuance can succeed against one tier and product calls fail against another.
7. **After updating Cloudflare env vars, redeploy or restart** the Pages project so the worker picks up the new values. Cloudflare Pages applies env-var changes only on a subsequent deploy.
8. **Read the probe diagnostics.**
   - `diagnostics.tokenStage.ok = false` → token endpoint is rejecting your credentials. Likely cause: client id/secret mismatch or wrong-tier credentials. The `sanitizedDigiKeyErrorCode` will commonly be `invalid_client`.
   - `diagnostics.tokenStage.ok = true` and `diagnostics.productStage.ok = false` with `failureClass: 'digikey_product_not_entitled'` → ProductInformation V4 entitlement is missing or hasn't propagated. Re-check step 1–5.
   - `diagnostics.productStage.lastFailureClass = 'digikey_product_forbidden'` (no specific entitlement code) → frequently a mis-shaped request: required `X-DIGIKEY-Client-Id` header missing or wrong casing, or wrong endpoint method.
   - `diagnostics.productStage.endpointTried` includes both `/products/v4/search/keyword` (POST) and `/products/v4/search/{mpn}/productdetails` (GET) — the adapter automatically falls back to the second on 4xx from the first, so you can see whether either path works.
9. **What the sanitizer redacts.** Bearer tokens, anything looking like a JWT or long base64 token, the configured client id/secret if they ever appear in a body. Headers are never echoed. The probe response is safe to paste into a bug report.

#### Phase 19A.2 — header alignment with the official sandbox sample

DigiKey's official sandbox `ProductSearch` example calls `GET /products/v4/search/{part}/productdetails` with these headers:

```
Authorization: Bearer <token>
X-DIGIKEY-Client-Id: <client id>
X-DIGIKEY-Customer-Id: 0
X-DIGIKEY-Locale-Site: US
X-DIGIKEY-Locale-Language: en
X-DIGIKEY-Locale-Currency: USD
```

Phase 19A.1 had removed `X-DIGIKEY-Customer-Id` (sandbox often rejects it as `0` was hand-wavingly excluded). That turned out to be wrong — DigiKey's sandbox **expects** the header. Phase 19A.2 puts it back and adds two diagnostic flags so an operator can confirm at a glance:

- `diagnostics.productStage.customerIdHeaderSent: true` — every product call now includes `X-DIGIKEY-Customer-Id: 0`.
- `diagnostics.productStage.primaryStrategy` — `digikey_product_number_productdetails` when the input ends in `-ND` (DigiKey product number, e.g. `P5555-ND`); `keyword_search` for manufacturer MPNs (e.g. `TPS7A8300RGWR`); `mixed` when the probe contains both kinds.

The per-input `results[i].diagnostics` carries the same `primaryStrategy` + `customerIdHeaderSent` so it's clear which endpoint was tried first for each MPN and whether the header was present on that call. Headers themselves are never echoed back; only the boolean is exposed.

**If `P5555-ND` still returns 403 after this patch**, the dashboard now matches DigiKey's official sandbox `ProductSearch` sample exactly — header set, primary endpoint, and method. At that point the root cause is on DigiKey's side (entitlement propagation, sandbox app configuration, or backend) rather than the dashboard code, and the next step is to escalate to DigiKey support with the sanitized `diagnostics` block from the probe response.

### Texas Instruments direct API (Phase 20A)

We now have an approved TI Product Information API key. The TI Store API suite (Inventory & Pricing) is in approval. Phase 20A wires both into the dashboard with the same secret-hygiene contract as the DigiKey adapter:

- The OAuth client_credentials flow lives entirely on the worker. **Token is never returned to callers** and never reaches the frontend bundle.
- Token cached in-memory for **55 minutes** (or sooner if TI's `expires_in` is shorter).
- The Store API endpoint **refuses to call TI** unless `TI_STORE_API_ENABLED=true` AND the underlying app is approved. Default state is `pending_approval` and the operator flips the flag once TI confirms.
- All error bodies pass through the same redaction pipeline — Bearer tokens, JWT-shaped strings, the configured client id/secret are all stripped before any string is echoed.

**Required Cloudflare Pages env vars:**

| Var | Required | Default | Purpose |
|---|---|---|---|
| `TI_CLIENT_ID` | ✓ | — | TI Developer Portal app client id |
| `TI_CLIENT_SECRET` | ✓ | — | TI Developer Portal app client secret |
| `TI_API_ENV` | ✓ | — | Must be exactly `production`. Anything else disables the adapter. |
| `TI_STORE_API_ENABLED` | optional | `false`/`pending_approval` | Operator flag. `true` once TI Store API suite approval lands; otherwise treated as `pending_approval`. |

**Optional URL overrides (Phase 20A.1).** None of these are secrets; they exist so an operator can repoint the adapter at TI's exact endpoint paths via Cloudflare env vars without a code redeploy. Templates substitute `{partNumber}` at request time.

| Var | Default |
|---|---|
| `TI_TOKEN_URL` | `https://transact.ti.com/v1/oauth/accesstoken` |
| `TI_PRODUCT_INFO_URL_TEMPLATE` | `https://transact.ti.com/v1/products/{partNumber}` |
| `TI_PRODUCT_INFO_EXTENDED_URL_TEMPLATE` | `https://transact.ti.com/v1/products-extended/{partNumber}?page=0` |
| `TI_INVENTORY_PRICING_URL_TEMPLATE` | `https://transact.ti.com/v1/store/products/inventory-pricing?partNumber={partNumber}` |

**Endpoints:**

| Method | Path | Auth | Behavior |
|---|---|---|---|
| `GET` | `/api/ti/status` | none | Page-load safe. Performs at most one cached OAuth round-trip per 55 min. Returns `{ configured, tokenOk, productInfoApi, storeApi, lastSuccessfulRefresh }`. **Never returns the token.** |
| `GET` | `/api/ti/product-info?partNumber=…` | `X-Capture-Secret` | Hits TI Product Information API. Returns the normalized product record with `source: 'Texas Instruments Product Information API'`. |
| `GET` | `/api/ti/inventory-pricing?partNumber=…` | `X-Capture-Secret` | Until `TI_STORE_API_ENABLED=true`, returns `status: pending_approval` without contacting TI. After enabling, returns the normalized inventory + pricing record with `source: 'Texas Instruments Store API'`. |

**Normalized Product Information shape:**

```
{
  source: 'Texas Instruments Product Information API',
  status: 'ok' | 'no_match' | 'auth_failed' | 'rate_limited' | 'error' | 'token_failed' | 'not_configured',
  partNumber, genericPartNumber, description, lifecycleStatus, package, datasheetUrl,
  qualityReliability,                 // pass-through object when TI provides one
  fetchedAt,
  warnings,
  diagnostics: { httpStatus, sanitizedCode, sanitizedMessage }
}
```

**Normalized Inventory & Pricing shape (Stage 2):**

```
{
  source: 'Texas Instruments Store API',
  status: 'ok' | 'no_match' | 'pending_approval' | 'auth_failed' | …,
  partNumber, quantity, pricing[],     // [{breakQuantity, unitPrice, currency}]
  orderLimit,
  futureInventory[],                   // [{forecastDate, forecastQuantity}]
  forecastDate, forecastQuantity,      // earliest forecast row, for convenience
  fetchedAt, warnings, diagnostics
}
```

**UI surface.** The Insights tab gains a small "TI Direct API" card with four columns:

- Credentials — `configured · token ok` / `configured · token failed` / `not configured`
- Product Information API — `active` / `auth failed` / `not configured`
- Store API — `active` / `pending approval` / `disabled` / `auth failed`
- Last token refresh — short timestamp; tags `cached` when the value came from the 55-min cache

When Store API is in `pending approval`, an italic note appears below the card: **"TI Store API approval pending — Product Information API active."** No live product or inventory data is rendered in the customer-facing Prices tab in this phase.

**What does NOT happen in Phase 20A:**

- No KV writes. Per-call results are returned ad-hoc and not stored as snapshots yet.
- No customer-facing exposure of TI live data — the card is the only visible surface, and it shows status only.
- No GitHub Actions wiring for TI capture yet — that comes once Store API is live and we know what daily ingest cadence makes sense.

#### Phase 20A.1 — token-URL fix and operator-safe overrides

The first probe against the deployed adapter surfaced TI's own gateway error `TI-API-00221: "No API Endpoint Found"` at HTTP 404 on the OAuth token call. The 19A-era guess `https://transact.ti.com/v2/oauth/token` is **not** TI's production OAuth path. Phase 20A.1 fixes the default to TI's documented endpoint and adds operator-safe URL overrides:

- **Default token URL** is now `https://transact.ti.com/v1/oauth/accesstoken` (POST, `Content-Type: application/x-www-form-urlencoded`, body `grant_type=client_credentials&client_id=…&client_secret=…`). The body and method are unchanged from Phase 20A.
- **`TI_TOKEN_URL`** env var overrides the default — paste a different URL into Cloudflare env vars and redeploy/restart, no code change needed. Same pattern for `TI_PRODUCT_INFO_URL_TEMPLATE`, `TI_PRODUCT_INFO_EXTENDED_URL_TEMPLATE`, and `TI_INVENTORY_PRICING_URL_TEMPLATE`.

`/api/ti/status` now exposes safe URL diagnostics so the operator can confirm at a glance which host + path the adapter is calling — without ever surfacing query strings (which could carry secrets if a misconfigured override pasted them) or any credential value:

```
diagnostics: {
  tokenHttpStatus,
  attemptedTokenHost: "transact.ti.com",
  attemptedTokenPath: "/v1/oauth/accesstoken",
  attemptedProductInfoHost: "transact.ti.com",
  attemptedProductInfoPath: "/v1/products/_placeholder_",
  attemptedInventoryPricingHost: "transact.ti.com",
  attemptedInventoryPricingPath: "/v1/store/products/inventory-pricing",
  tokenUrlOverridden: false,
  productInfoUrlOverridden: false,
  inventoryPricingUrlOverridden: false,
  sanitizedCode, sanitizedMessage,
}
```

If a 4xx still shows up after this patch, the operator has the host + path right in the response and can compare to TI's portal docs without grepping the codebase or asking for new env-var docs.

**Example operator probe** (the secret comes from your shell — never paste it):

```bash
# Status (no auth needed)
curl -s "https://texas-instruments-dashboard-final.pages.dev/api/ti/status" | python3 -m json.tool

# Product info (auth-gated)
curl -s "https://texas-instruments-dashboard-final.pages.dev/api/ti/product-info?partNumber=TPS7A8300RGWR" \
  -H "X-Capture-Secret: $SNAPSHOT_CAPTURE_SECRET" | python3 -m json.tool

# Inventory & pricing (returns pending_approval until TI_STORE_API_ENABLED=true)
curl -s "https://texas-instruments-dashboard-final.pages.dev/api/ti/inventory-pricing?partNumber=TPS7A8300RGWR" \
  -H "X-Capture-Secret: $SNAPSHOT_CAPTURE_SECRET" | python3 -m json.tool
```

### TI watched-parts inventory capture (Phase 21B)

The 32-part TI watched universe is captured once a day by GitHub Actions —
[`.github/workflows/ti-inventory-capture.yml`](../.github/workflows/ti-inventory-capture.yml).
The workflow runs four separate `POST /api/ti/inventory/capture?offset={0,8,16,24}&limit=8`
requests against production, then verifies `/inventory/latest`,
`/history/summary`, and `/signals/latest` before passing.

**Schedule:** `15 7 * * *` (07:15 UTC daily). The workflow also has
`workflow_dispatch` so an operator can trigger an ad-hoc run.

**Required GitHub repo secret:** `SNAPSHOT_CAPTURE_SECRET` — must match the
same-named env var on the Cloudflare Pages project. Add it under
**Settings → Secrets and variables → Actions → New repository secret**. The
workflow refuses to run if the secret is missing, and never echoes its value.

**Manual trigger:**

```bash
# From a clone with the gh CLI authenticated:
gh workflow run ti-inventory-capture.yml --ref main

# Or in the browser:
# Repo → Actions → "TI Watched-Parts Inventory Capture" → Run workflow
```

**Expected success output (per batch, ×4):** the workflow prints a one-line
JSON for each `POST /capture`:

```jsonc
{
  "success": true,
  "status": "ok",
  "offset": 0,
  "limit": 8,
  "attemptedThisBatch": 8,
  "capturedThisBatch": 8,
  "failedThisBatch": 0,
  "staleThisBatch": 0,
  "diagnostics.history": { "backend": "d1", "rowsAppended": 8, "errors": [] },
  "diagnostics.signals": { "computed": 8, "persisted": 8, "errors": [] }
}
```

…then a totals line:

```
─── Batch totals ───
  captured:           32 (expected 32)
  failed:             0
  stale:              0
  rowsInserted:       32
  signalsPersisted:   32
```

…and three post-capture verify steps. The run is green only when every
batch and every verify passes.

**Failure modes (sorted by frequency):**

| Symptom | Cause | Fix |
|---|---|---|
| `unauthorized` on every batch | repo secret mismatch with Cloudflare Pages | sync `SNAPSHOT_CAPTURE_SECRET` in both places |
| `staleThisBatch > 0` | TI Store API rate-limited or 5xx | re-run `workflow_dispatch`; if it persists, check TI status |
| `diagnostics.history.errors` contains `d1:rich_insert_unsupported_falling_back_to_basic_until_migration_0002_applied` | one of the 9 extended snapshot columns is missing in production D1 | run `SELECT name FROM pragma_table_info('ti_inventory_price_snapshot');` in the D1 Console and `ALTER TABLE … ADD COLUMN …` for any missing column from migration `0002_signals_and_extended_snapshot.sql` |
| `diagnostics.signals.errors` contains `D1_ERROR: no such table: ti_inventory_price_signal` | `ti_inventory_price_signal` table is not yet created in production D1 | run the `CREATE TABLE IF NOT EXISTS ti_inventory_price_signal …` block from migration `0002` in the D1 Console |
| `latestCapturedAt did not advance` | response read from a stale D1 read replica before propagation | re-fetch `/history/summary` 30 seconds later; if it stays stale, re-run the workflow |
| `Batch offset=… returned non-JSON` | Pages Function deploy in flight or 5xx | wait for the active deploy to finish, then re-run |

**Hard restrictions (do not change in this phase):**

- The workflow uses the four-batch path. Do **not** switch the production
  path to `POST /api/ti/inventory/capture-all` — the batched path keeps
  per-call payloads small, lets one bad batch fail without poisoning the
  others, and matches the operator-UI loop.
- The workflow never calls `POST /v2/store/products/catalog`. The TI
  catalog universe expansion is out of scope for Phase 21B.
- The 32-part watched universe is the only thing the workflow ever sweeps
  through. Universe expansion is a separate phase.
- The TI Product Info adapter and the TI Store Inventory adapter are
  considered stable. Don't refactor them as part of this workflow change.
- The workflow must never echo `SNAPSHOT_CAPTURE_SECRET` or any TI
  Bearer / `transact.ti.com` URL. The verify step also does a defensive
  `grep -F` over `/signals/latest` for forbidden tokens.

### TI universe catalog ingest — quota self-governing (Phase 23C.4, recommended)

The TI catalog endpoint (`/v2/store/products/catalog`) is officially
rate-limited to **1 call every 4 hours and 6 calls per day**. Probe
(Phase 23B), capture (Phase 23C, experimental), and the chunked
ingest workflow below all consume this same quota. Even a single
probe + capture pair can trigger HTTP 429 for hours.

**Operators do not need to remember the safe window.** Phase 23C.4
moved the quota check inside the system: every real_catalog dispatch
calls `/api/ti/universe/catalog/quota/preflight` BEFORE TI is
contacted. If the next safe run is in the future the workflow exits
success without touching TI; the quota ledger row is never created.

  | Endpoint | Auth | Behaviour |
  |---|---|---|
  | `GET  /api/ti/universe/catalog/quota/status`     | _(public, sanitized)_ | Read-only quota state: `safeToRun`, `nextSafeRunAt`, `minutesUntilSafe`, `attemptsLast24h`, `lastCatalogAttemptAt`, `lastSuccessfulFetchAt`, `last429At`, `inFlight`. Safe for the UI. |
  | `POST /api/ti/universe/catalog/quota/preflight`  | `X-Capture-Secret` | Atomic check + reserve. Never calls TI. If safe, inserts an `in_flight` ledger row and returns `runId`. If unsafe, returns `safeToRun:false` with the reason. |
  | `POST /api/ti/universe/catalog/quota/complete`   | `X-Capture-Secret` | Closes an `in_flight` row with the run outcome: `success` / `rate_limited` / `failed_before_fetch` / `failed_after_fetch` / `failed_chunk_write` / `failed_validation`. |
  | `POST /api/ti/universe/catalog/ingest-chunk`     | `X-Capture-Secret` | Upserts a chunk of pre-parsed products. **Chunk size capped at 200** unless `?allow_large_chunk=1` is passed; the workflow never sets it. Returns `paramsPerRow`, `rowsPerStatement`, `sqlStatementsExecuted`, `subBatchErrors[]`. |
  | `POST /api/ti/universe/catalog/finalize`         | `X-Capture-Secret` | Rebuilds `ti_catalog_latest_gpn` via in-SQL `GROUP BY` (never pulls 72k rows into Worker memory). Inserts one `ti_catalog_snapshot_run` summary row. |
  | `GET  /api/ti/universe/catalog/status`           | _(public, sanitized)_ | Counts for the latest catalog snapshot **plus** the embedded `quotaStatus` block, `nextSafeCatalogRunAt`, `minutesUntilSafe`, `attemptsLast24h`. Safe for the UI. |

#### Operator rules

- **Read `/quota/status` first.** It tells you whether the next real
  catalog fetch is safe and, if not, exactly when it will be.
- **The workflow is preflight-gated.** Re-dispatching during the
  cooldown window will exit success without touching TI; nothing
  breaks. Do **not** use GitHub's "Re-run jobs" after a failure
  unless preflight reports safe — re-runs share the same quota.
- **`synthetic_chunk` never consumes TI quota.** Use it whenever you
  want to sanity-check the D1 writer; it skips OAuth, the catalog
  fetch, and the quota ledger entirely.
- **Run `real_catalog` at most once per day** unless a real
  refresh need exists. The 4 hr / 6 per 24 hr TI quota is shared
  with /probe and /capture.
- **GitHub free-plan friendly.** The workflow is sequential
  (no matrix, no cache), uses chunk_size 100, sleeps 300–750 ms
  between chunks, never uploads the raw 50MB catalog body, and only
  uploads tiny (`run_meta.json`, `failed_chunks_summary.json`,
  optional `sample_error_payload.json`) artifacts on failure with
  `retention-days: 1`.
- **Cloudflare D1 free-tier safety.** Worker chunks are capped at
  200 products; D1 statements are micro-batched at 5 rows × 16
  columns = 80 binds (under the ~100-bind D1 effective cap). Larger
  chunks are rejected unless `?allow_large_chunk=1` is set.

#### Required GH Actions secrets

  - `TI_CLIENT_ID` — same value as the Cloudflare Pages env var
  - `TI_CLIENT_SECRET` — same value as the Cloudflare Pages env var
  - `SNAPSHOT_CAPTURE_SECRET` — same one [`ti-inventory-capture.yml`](../.github/workflows/ti-inventory-capture.yml) already uses

#### One-time D1 schema setup

Apply [`migrations/0003_ti_catalog.sql`](migrations/0003_ti_catalog.sql)
(catalog tables) and [`migrations/0004_ti_catalog_quota_ledger.sql`](migrations/0004_ti_catalog_quota_ledger.sql)
(Phase 23C.4 quota ledger) via the D1 console. Verify with
`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'ti_catalog%';`
→ should return four rows including `ti_catalog_quota_ledger`.

#### Manual dispatch

```bash
# Real catalog fetch — preflight decides whether TI is touched.
gh workflow run ti-catalog-universe-ingest.yml --ref main

# Synthetic writer test — never touches TI, never writes ledger.
gh workflow run ti-catalog-universe-ingest.yml --ref main \
  -f test_mode=synthetic_chunk

# Or browser: Repo → Actions → "TI Catalog Universe Ingest" → Run workflow.
```

The workflow exposes four inputs:

  - `test_mode` (default `real_catalog`) — pick `synthetic_chunk`
    to verify the D1 writer in production without touching TI.
  - `chunk_size` (default `100`, max `200`) — products per chunk.
    Phase 23C.4 lowered the default from 200 (Phase 23C.3) and 500
    (Phase 23C.1) to leave headroom for D1 free-tier per-call limits.
  - `synthetic_chunk_size` (default `25`) — only used in
    `test_mode=synthetic_chunk`.
  - `dry_run` (default `false`) — `real_catalog` only: parse +
    chunk without POSTing (no D1 write). Still calls `/quota/preflight`
    so a dry run can't bypass the quota gate.

### TI catalog rollups — resumable rebuild (Phase 24C.1)

Per-canonical-subcategory rollups power the TI badge + tooltip
evidence on the Prices tab. The Phase 24C one-shot rebuild evaluated
the full mapping CASE expression against all 72k OPNs in a single
D1 statement and hit the per-statement CPU limit. Phase 24C.1
splits the rebuild **per subcategory** so every pass is small and
the operator can drive it from Terminal until done — never via the
D1 Console directly.

**Endpoints:**

  | Endpoint | Auth | Behaviour |
  |---|---|---|
  | `GET  /api/ti/universe/catalog/rollups/rebuild/status` | _(public, sanitized)_ | Progress: `totalCanonicalSubcategories`, `completedSubcategories`, `pendingSubcategories[]`, `latestRows`, `lastUpdatedAt`, and (only when complete) `mappedOpns` / `unmappedOpns` / `mappingCoveragePct`. Cheap. |
  | `POST /api/ti/universe/catalog/rollups/rebuild?mode=reset` | `X-Capture-Secret` | Truncates `ti_catalog_rollup_latest` (single small DELETE). Returns the canonical-subcategory list. Safe — never scans the OPN table heavily. |
  | `POST /api/ti/universe/catalog/rollups/rebuild?mode=step[&subcategory=...&limit=1..5]` | `X-Capture-Secret` | Rebuilds 1..limit pending subcategories (default `limit=3`, capped at 5) using narrow per-subcategory WHERE clauses. Each pass touches at most a few thousand OPNs. Idempotent. |
  | `POST /api/ti/universe/catalog/rollups/rebuild?mode=run[&limit=1..5]` | `X-Capture-Secret` | Same as `step` but loops internally up to `limit` (default `3`, max `5`) within one HTTP request. Safe to call repeatedly until `pendingSubcategories=[]`. |

**Operator workflow** — drive from Terminal, never from the D1 Console:

```bash
BASE=https://texas-instruments-dashboard-final.pages.dev
SECRET="$SNAPSHOT_CAPTURE_SECRET"

# 1. Reset.
curl -sS -X POST -H "X-Capture-Secret: $SECRET" \
  "$BASE/api/ti/universe/catalog/rollups/rebuild?mode=reset" | jq

# 2. Loop step until pending = 0. The default limit (3) keeps each
#    request well inside D1's per-request CPU budget.
while true; do
  resp=$(curl -sS -X POST -H "X-Capture-Secret: $SECRET" \
    "$BASE/api/ti/universe/catalog/rollups/rebuild?mode=run&limit=3")
  pending=$(echo "$resp" | jq '.pendingSubcategories | length')
  echo "$resp" | jq -c '{processed: (.processed | map(.canonicalSubcategory)), pending: (.pendingSubcategories | length)}'
  [ "$pending" = "0" ] && break
done

# 3. Verify.
curl -sS "$BASE/api/ti/universe/catalog/rollups/rebuild/status" | jq
curl -sS "$BASE/api/ti/universe/catalog/rollups/latest?limit=5" | jq '.rows | map({canonicalSubcategory, opnCount, medianNormalizedUnitPrice})'
```

**Rules:**

- Never call TI from this flow — the entire pipeline reads from
  `ti_catalog_latest_opn` / `ti_catalog_latest_gpn` only.
- Never run the rebuild against the D1 Console — those queries
  bypass the per-subcategory CPU-safe shape.
- A single `mode=run` call processes at most 5 subcategories; the
  default 3 leaves comfortable headroom for D1 free-tier limits.
- A new full catalog snapshot land (via `ti-catalog-universe-ingest`
  finalize) automatically runs the same per-subcategory loop, so
  the manual rebuild is only needed for backfills or when finalize
  reported partial errors.

### TI universe catalog endpoints — experimental (Phase 23B / 23C, not for normal use)

Two earlier endpoints **are still wired** but should not be invoked in
normal operation:

  - `GET /api/ti/universe/catalog/probe` (Phase 23B) — one-shot
    diagnostic of the catalog endpoint shape. **Consumes one TI
    catalog quota call.** Documented for completeness; the Phase 23C.1
    chunked-ingest path now covers what the probe was used to plan.
  - `POST /api/ti/universe/catalog/capture` (Phase 23C) —
    single-shot fetch + parse + R2 + D1 in one Worker invocation.
    **Marked experimental.** TI rate-limits the catalog endpoint, so
    this burns quota without recovering. Memory peak (~150MB) also
    flirts with the 128MB Worker cap. **Use the chunked-ingest GH
    Action above instead.**

Both endpoints are kept in the codebase for emergency fall-back use
and so the pre-Phase-23C.1 commit history continues to make sense.

### TI universe catalog probe (Phase 23B)

`GET /api/ti/universe/catalog/probe` is an auth-gated **one-shot
diagnostic** against TI's full-catalog endpoint
(`https://transact.ti.com/v2/store/products/catalog`, overridable via
the `TI_CATALOG_URL` env var). Its purpose is purely to decide whether
full-universe scaling should use catalog snapshots or stick with the
existing OPN-level batch path.

**This endpoint:**

- is **NOT production ingestion** — daily capture continues to hit
  `/api/ti/inventory/capture` against the validated 64-part universe;
- **does NOT expand the active watched universe** — `TI_WATCHED_PARTS`
  is unchanged;
- **does NOT mutate D1, KV, or R2** — read-only;
- **must be called at most once per probe** — the operator runs it,
  inspects the response, then decides on the Phase 23C architecture.
  Daily / scheduled invocation is forbidden.
- returns sanitized shape evidence only — top-level keys, sample
  product field-presence flags, pagination probe, support
  recommendations. **Never** returns the raw response body, the OAuth
  token, the `Authorization` header, or the `TI_CLIENT_*` secrets.

**Operator usage:**

```bash
curl -sS -H "X-Capture-Secret: $SNAPSHOT_CAPTURE_SECRET" \
  "https://texas-instruments-dashboard-final.pages.dev/api/ti/universe/catalog/probe" \
  | python3 -m json.tool
```

The response `diagnosis` and `supports.{...}` flags answer the four
scaling questions:

- `supports.fullUniverseInventorySnapshot` — does the catalog include
  per-part `quantityAvailable` so a single call could replace
  per-part inventory polling?
- `supports.fullUniversePriceSnapshot` — does the catalog include the
  same nested `pricing[].priceBreaks[]` shape the OPN endpoint
  returns?
- `supports.categorySubcategoryAggregation` — does each product
  carry `category` / `subcategory` so the dashboard's heatmap can
  group at scale without per-OPN metadata?
- `supports.partDrilldown` — does each product carry an
  `orderablePartNumber` so the existing per-part pages can be wired
  to catalog-discovered SKUs?

If two or more of those flags are `true`, Phase 23C is likely a
catalog-snapshot architecture. If they're mostly `false`, the
OPN-level batch path stays the production scaling mechanism and the
catalog is only used for discovery.

## Local Development
```bash
npm install
npm run build          # esbuild compile + copy static assets to dist/
npm run dev            # wrangler pages dev on port 3000 (needs .dev.vars with MOUSER_API_KEY)
```

`.dev.vars` (never commit):
```
MOUSER_API_KEY=your-key-here
```

### UBS Evidence Lab gap-fill (Phase 29)

TI's Store API has rejected our credentials since October 2026 (OAuth 401
`invalid_client`). The last successful full-catalog capture is **2026-10-04**,
so trend rows ending after that date had no own-data source and rendered `—`
(WoW from Oct 10–16, MoM from Oct-26, and the whole QTD row).

Those blank cells are now filled from the same feed the pre-May-2026 history
was built from: UBS Evidence Lab's *Electronics Distributor Inventory Monitor*,
entity = Texas Instruments, metric = *like for like price index* (weekly,
4-week rolling average). `src/data/historicalSeries.json` matches that feed
point-for-point through 2026-04-11.

Rules (`src/sources/ubsGapFill.ts`):

- **Own data wins.** A cell that already has a value is never touched. If TI
  access returns, the catalog/panel overlays take over on their own.
- **Only rows ending after 2026-10-04** are eligible. Earlier rows are unchanged.
- **Trust-or-blank.** A closed row is filled only when a UBS week sits within
  7 days of both boundaries; the live row only when a UBS week falls inside the
  open period. UBS publishes a few weeks behind, so the newest rows stay `—`
  until UBS reports them.
- **Never frozen.** The period-close snapshot does not run this overlay; UBS
  values are recomputed from the latest series on every read.
- Subcategories UBS has no category for (Interface, Isolation, GaN,
  Instrumentation amps) stay `—`.

Filled cells carry `breakdown.latestSource = "ubs_evidence_lab"`, the click
receipt names the two UBS weeks used, and the status line above the table
shows "periods after Oct 4 filled from UBS Evidence Lab · UBS data through …".

Reading across the join: UBS measures distributor prices as a 4-week average,
so a TI list-price step that our own capture booked in one week (Oct 3–9)
reappears, spread out, in the UBS weeks that follow. Each cell is correct for
its own period and source; do not sum weekly rows across the Oct 4 join.

Data path:

- `src/data/ubsTiLflSeed.json` — bundled seed, so the fill works on a cold deploy.
- `.github/workflows/ubs-ti-series-refresh.yml` — daily. Reads the UBS rows
  through the read-only endpoint of the `google-dash` Pages project (which
  holds the UBS API key), reduces them, and POSTs to the ingest endpoint.
  Nothing is written to `google-dash`; no UBS key is stored in this repo.
- `POST /api/ubs/ti-series/ingest` (gated by `SNAPSHOT_CAPTURE_SECRET`) —
  validates and stores the series in KV. Truncated pulls, the wrong metric, a
  series that does not match what is already held, or data older than what the
  dashboard has (by last week or by UBS release date) are rejected, so a bad pull never replaces good data. An
  accepted pull is laid on top of what is already held (the new pull wins on
  shared weeks), so a partial refresh — a series UBS left out that day, or one
  that lost its newest weeks — never shrinks coverage.
- `GET /api/ubs/ti-series/status` — what the overlay is reading now.
