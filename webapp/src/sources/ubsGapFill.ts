// Phase 29 — UBS Evidence Lab gap-fill.
//
// TI's Store API stopped accepting our credentials in October 2026 (OAuth 401
// invalid_client). The last successful full-catalog capture is 2026-10-04, so
// every trend row ending after that date had no trusted own-data source and
// rendered "—" (WoW from Oct 10–16, MoM from Oct-26, the whole QTD row).
//
// This overlay fills those blanks — and ONLY blanks — from the series the
// pre-May-2026 history was built from in the first place: UBS Evidence Lab's
// "Electronics Distributor Inventory Monitor", entity = Texas Instruments,
// metric = "like for like price index" (weekly Saturday period-ends, 4-week
// rolling average). The bundled historicalSeries.json matches that feed
// point-for-point through 2026-04-11, so a UBS-filled cell is the same
// measure the historical rows already show.
//
// Rules:
//   • Own data always wins. A cell with a finite pct is never touched, so if
//     TI access comes back the catalog/panel overlays take over on their own.
//   • Only rows ending after UBS_FILL_FROM are eligible — the May–Oct rows
//     our own captures measured keep their values (and their blanks).
//   • Trust-or-blank still applies. A closed row is filled only when a UBS
//     week sits within UBS_SLACK_DAYS of BOTH boundaries; the live row only
//     when at least one UBS week falls inside the open period. UBS publishes
//     a few weeks behind, so the newest rows stay "—" until UBS reports them
//     rather than showing a made-up 0.00%.
//   • Never frozen. computeAndPersistSnapshot does not run this overlay —
//     UBS revises its rolling averages, so the value is recomputed from the
//     latest UBS series on every read.
//
// Data path: the bundled seed (src/data/ubsTiLflSeed.json) makes the fill work
// on a cold deploy; .github/workflows/ubs-ti-series-refresh.yml posts the
// latest UBS rows to /api/ubs/ti-series/ingest daily, which stores them in KV.

import seedJson from '../data/ubsTiLflSeed.json'
import { SUB_TO_BASELINE } from '../data/historicalBaseline'
import { dayNum } from './weightedSeries'

/** Last successful TI catalog capture. Rows ending on/before this date are
 *  never UBS-filled. Fixed on purpose: deriving it from "latest own data"
 *  would re-open the Oct–Dec gap the day TI access returns. */
export const UBS_FILL_FROM = '2026-10-04'
/** A UBS week must sit within this many days of a row boundary to date it.
 *  UBS points are Saturdays and our weekly closes are Fridays, so the point
 *  at-or-before a boundary is at most 6 days earlier. */
export const UBS_SLACK_DAYS = 7
export const UBS_KV_KEY = 'ubs:ti_lfl_series:v1'
/** Points older than this are dropped at ingest — the static historical file
 *  already covers everything up to this date. */
export const UBS_SERIES_FLOOR = '2026-04-11'
export const UBS_SOURCE_TAG = 'ubs_evidence_lab'

/** UBS subcategory name (the feed's `setName`) → series id. Ids match the
 *  keys of historicalSeries.json so both files describe the same series. */
export const UBS_SUBCATEGORY_TO_SERIES: Record<string, string> = {
  'Audio': 'amp_audio',
  'Comparators': 'amp_comparators',
  'Operational': 'amp_op',
  'ADC': 'adc',
  'DAC': 'dac',
  'Other Data Converters': 'conv_other',
  'Linear Voltage Regulators': 'lin_vr',
  'Switching Voltage Regulators': 'switching_vr',
  'Other Power Management Circuits': 'other_pm',
  '16 bit General Purpose': 'mcu_16bit',
  '32 bit General Purpose': 'mcu_32bit',
  '8 bit General Purpose': 'mcu_8bit',
  'Other Microcontrollers': 'mcu_other',
}
const SERIES_IDS = new Set(Object.values(UBS_SUBCATEGORY_TO_SERIES))
/** An ingest must carry at least this many of the 13 series. */
const MIN_SERIES_PER_INGEST = 10
const MIN_POINTS_PER_SERIES = 4

/** Where UBS publishes an exact subcategory for a TI sub, the gap uses it
 *  even though the pre-2026 history did not:
 *   • Comparators — anchor-kind in SUB_TO_BASELINE (no long series wired),
 *     but UBS has a "Comparators" subcategory.
 *   • Sitara — history borrowed the 32-bit series, but UBS files these MPUs
 *     under "Other Microcontrollers" (the bucket UBS Compare shows them in). */
const EXTRA_SUB_TO_SERIES: Record<string, string> = {
  amp_comparators: 'amp_comparators',
  mcu_sitara: 'mcu_other',
}

export type UbsPoint = [date: string, index: number]
export type UbsSeriesDoc = {
  /** UBS release date of the newest data in the doc (YYYY-MM-DD), if known. */
  releaseDate: string | null
  /** When the KV copy was last written; null when only the seed is in play. */
  updatedAt: string | null
  origin: 'seed' | 'kv+seed'
  series: Record<string, UbsPoint[]>
}

type KvLike = {
  get: (key: string) => Promise<string | null>
  put: (key: string, value: string) => Promise<unknown>
}

/** The UBS series a TI subcategory reads, or null when UBS has no matching
 *  category (Interface, Isolation, GaN, Instrumentation amps). Otherwise the
 *  same mapping the historical rows use, so a filled cell continues the same
 *  series, except for the exact-match overrides above. */
export function ubsSeriesIdForSub(canonicalId: string): string | null {
  const extra = EXTRA_SUB_TO_SERIES[canonicalId]
  if (extra) return extra
  const m = SUB_TO_BASELINE[canonicalId]
  return m && m.kind === 'series' ? m.seriesId : null
}

function isISODate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(dayNum(s))
}

function cleanSeries(raw: unknown): Record<string, UbsPoint[]> {
  const out: Record<string, UbsPoint[]> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [sid, pts] of Object.entries(raw as Record<string, unknown>)) {
    if (!SERIES_IDS.has(sid) || !Array.isArray(pts)) continue
    const byDate = new Map<string, number>()
    for (const p of pts) {
      if (!Array.isArray(p)) continue
      const v = Number(p[1])
      if (isISODate(p[0]) && Number.isFinite(v) && v > 0) byDate.set(p[0], v)
    }
    if (byDate.size) out[sid] = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  }
  return out
}

const SEED: { releaseDate: string | null; series: Record<string, UbsPoint[]> } = {
  releaseDate: isISODate((seedJson as any).releaseDate) ? (seedJson as any).releaseDate : null,
  series: cleanSeries((seedJson as any).series),
}

/** Newest UBS week across every series in a doc ('' when empty). */
export function ubsLastDate(series: Record<string, UbsPoint[]>): string {
  let last = ''
  for (const pts of Object.values(series)) {
    const d = pts.length ? pts[pts.length - 1][0] : ''
    if (d > last) last = d
  }
  return last
}

/** Union two series maps by date; `newer` wins where both have a date (UBS
 *  restates its rolling averages, so the later release is the better value). */
function mergeSeries(
  older: Record<string, UbsPoint[]>, newer: Record<string, UbsPoint[]>,
): Record<string, UbsPoint[]> {
  const out: Record<string, UbsPoint[]> = {}
  for (const sid of new Set([...Object.keys(older), ...Object.keys(newer)])) {
    const byDate = new Map<string, number>()
    for (const [d, v] of older[sid] ?? []) byDate.set(d, v)
    for (const [d, v] of newer[sid] ?? []) byDate.set(d, v)
    out[sid] = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  }
  return out
}

// Per-isolate cache — the KV copy changes at most daily.
const CACHE_TTL_MS = 300_000
let _docCache: { at: number; doc: UbsSeriesDoc } | null = null

/** Test hook / post-ingest invalidation. */
export function resetUbsSeriesCache(): void {
  _docCache = null
}

/** The UBS series the overlay reads: the KV copy merged with the bundled
 *  seed. Never throws — a missing or corrupt KV value degrades to the seed. */
export async function loadUbsSeries(kv?: KvLike | null): Promise<UbsSeriesDoc> {
  if (_docCache && Date.now() - _docCache.at < CACHE_TTL_MS) return _docCache.doc
  let doc: UbsSeriesDoc = {
    releaseDate: SEED.releaseDate, updatedAt: null, origin: 'seed', series: SEED.series,
  }
  if (kv) {
    try {
      const raw = await kv.get(UBS_KV_KEY)
      const parsed = raw ? JSON.parse(raw) : null
      const kvSeries = cleanSeries(parsed?.series)
      if (Object.keys(kvSeries).length) {
        const kvRelease = isISODate(parsed?.releaseDate) ? parsed.releaseDate : null
        // Whichever copy carries the later UBS release wins on shared dates
        // (a redeploy can ship a seed newer than a stale KV value).
        const kvIsNewer = (kvRelease ?? '') >= (SEED.releaseDate ?? '')
        doc = {
          releaseDate: kvIsNewer ? (kvRelease ?? SEED.releaseDate) : SEED.releaseDate,
          updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : null,
          origin: 'kv+seed',
          series: kvIsNewer ? mergeSeries(SEED.series, kvSeries) : mergeSeries(kvSeries, SEED.series),
        }
      }
    } catch { /* corrupt/unreadable KV → seed only */ }
  }
  _docCache = { at: Date.now(), doc }
  return doc
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export type UbsIngestResult =
  | { ok: true; doc: { releaseDate: string | null; updatedAt: string; series: Record<string, UbsPoint[]> }; seriesCount: number; pointCount: number; firstDate: string; lastDate: string; ignoredRows: number; storedSeriesCount: number; storedPointCount: number; retainedPoints: number }
  | { ok: false; error: string; detail?: string }

/** Validate + reduce a refresh payload into the KV doc. Strict on purpose: a
 *  bad payload (wrong metric, truncated pull, older data) is rejected so it
 *  can never replace good data. `current` is what the dashboard reads now.
 *
 *  The stored doc is `current` with the payload laid on top, never the
 *  payload alone: an accepted refresh may still be partial (a series UBS left
 *  out that day, a pull that lost a series' newest weeks), and the KV value
 *  is replaced wholesale — so anything the payload does not carry is kept.
 *
 *  Body: { releaseDate?: 'YYYY-MM-DD', rows: [{ setName, periodEndDate,
 *  metricValue }] } — rows straight from the UBS feed, pre-filtered by the
 *  workflow to Texas Instruments / like for like price index / subcategory. */
export function buildUbsIngestDoc(
  body: unknown,
  current: Record<string, UbsPoint[]>,
  nowISO: string,
  currentReleaseDate: string | null = null,
): UbsIngestResult {
  const rows = (body as any)?.rows
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: 'rows_missing' }
  if (rows.length > 50_000) return { ok: false, error: 'too_many_rows' }

  const byseries: Record<string, Map<string, number>> = {}
  let ignoredRows = 0
  for (const r of rows) {
    const sid = UBS_SUBCATEGORY_TO_SERIES[String(r?.setName ?? '')]
    const date = String(r?.periodEndDate ?? '').slice(0, 10)
    const v = Number(r?.metricValue)
    if (!sid || !isISODate(date) || date < UBS_SERIES_FLOOR) { ignoredRows++; continue }
    // A like-for-like price index sits near 100; anything far outside is a
    // different metric (ASP in dollars, unit inventory) or a corrupt row.
    if (!Number.isFinite(v) || v < 20 || v > 1000) return { ok: false, error: 'value_out_of_range', detail: `${sid} ${date} ${r?.metricValue}` }
    ;(byseries[sid] ||= new Map()).set(date, v)
  }

  const series: Record<string, UbsPoint[]> = {}
  for (const [sid, m] of Object.entries(byseries)) {
    if (m.size >= MIN_POINTS_PER_SERIES) series[sid] = [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  }
  const seriesCount = Object.keys(series).length
  if (seriesCount < MIN_SERIES_PER_INGEST) {
    return { ok: false, error: 'too_few_series', detail: `${seriesCount} of ${SERIES_IDS.size}` }
  }

  const lastDate = ubsLastDate(series)
  const currentLast = ubsLastDate(current)
  if (currentLast && lastDate < currentLast) {
    return { ok: false, error: 'older_than_current', detail: `payload ends ${lastDate}, dashboard already has ${currentLast}` }
  }

  // Same-date values must look like the series we already hold. Restatements
  // move a point by a few percent; a wrong entity or metric moves it by much
  // more. Compared per shared date across all series.
  const rel: number[] = []
  for (const [sid, pts] of Object.entries(series)) {
    const cur = new Map(current[sid] ?? [])
    for (const [d, v] of pts) {
      const c = cur.get(d)
      if (c && c > 0) rel.push(Math.abs(v / c - 1))
    }
  }
  if (rel.length >= 20 && median(rel) > 0.15) {
    return { ok: false, error: 'does_not_match_current_series', detail: `median same-date difference ${(median(rel) * 100).toFixed(1)}%` }
  }

  let firstDate = lastDate
  let pointCount = 0
  for (const pts of Object.values(series)) {
    pointCount += pts.length
    if (pts[0][0] < firstDate) firstDate = pts[0][0]
  }
  const releaseDate = isISODate((body as any)?.releaseDate) ? (body as any).releaseDate : null

  // The payload wins on shared weeks, so it must not be an earlier UBS
  // release than the one already held: a replay with the same last week
  // passes the freshness check above yet would roll restated values back.
  if (releaseDate && isISODate(currentReleaseDate) && releaseDate < currentReleaseDate) {
    return { ok: false, error: 'older_release_than_current', detail: `payload is UBS release ${releaseDate}, dashboard already has ${currentReleaseDate}` }
  }

  // Coverage only ever grows: keep every point the dashboard already holds
  // that this payload does not carry (the payload wins on shared dates).
  const stored = mergeSeries(current, series)
  let storedPointCount = 0
  for (const pts of Object.values(stored)) storedPointCount += pts.length
  return {
    ok: true,
    doc: { releaseDate, updatedAt: nowISO, series: stored },
    seriesCount, pointCount, firstDate, lastDate, ignoredRows,
    storedSeriesCount: Object.keys(stored).length,
    storedPointCount,
    retainedPoints: storedPointCount - pointCount,
  }
}

/** Point at-or-before `date` (points ascending). */
function pointAt(pts: UbsPoint[], date: string): UbsPoint | null {
  let lo = 0, hi = pts.length - 1
  let ans: UbsPoint | null = null
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    if (pts[mid][0] <= date) { ans = pts[mid]; lo = mid + 1 } else hi = mid - 1
  }
  return ans
}

function daysBefore(point: string, boundary: string): number {
  return Math.round((dayNum(boundary) - dayNum(point)) / 86400000)
}

/** The UBS move across one row, or null when UBS cannot honestly measure it.
 *  Closed rows need a UBS week near BOTH boundaries. The live row runs from
 *  the last close to the newest UBS week, provided that week is inside the
 *  open period. */
export function ubsMove(
  pts: UbsPoint[] | undefined, startDate: string, endDate: string, live: boolean,
): { pct: number; s: UbsPoint; e: UbsPoint } | null {
  if (!pts || pts.length < 2) return null
  const s = pointAt(pts, startDate)
  const e = pointAt(pts, endDate)
  if (!s || !e || s[1] <= 0) return null
  if (daysBefore(s[0], startDate) > UBS_SLACK_DAYS) return null
  if (live) {
    if (e[0] <= startDate) return null // no UBS week inside the open period yet
  } else {
    if (daysBefore(e[0], endDate) > UBS_SLACK_DAYS) return null
    if (e[0] <= s[0]) return null
  }
  return { pct: (e[1] / s[1] - 1) * 100, s, e }
}

export type UbsFillSummary = {
  filledCells: number
  fillFrom: string
  /** Newest UBS week available to the overlay. */
  lastUbsWeek: string | null
  releaseDate: string | null
}

/** Fill blank post-UBS_FILL_FROM cells from the UBS like-for-like index.
 *  Runs LAST in the overlay stack and never overwrites a finite pct. */
export function applyUbsGapFill(
  result: { columns: { canonicalId: string }[]; rows: any[] },
  doc: UbsSeriesDoc,
  liveAsOf: string,
): UbsFillSummary {
  let filledCells = 0
  for (const col of result.columns) {
    const sub = col.canonicalId
    const sid = ubsSeriesIdForSub(sub)
    const pts = sid ? doc.series[sid] : undefined
    if (!pts || pts.length < 2) continue
    for (let i = result.rows.length - 1; i >= 1; i--) {
      const row = result.rows[i]
      const endDate = row.liveToDate ? liveAsOf : row.periodEnd
      if (!endDate || endDate <= UBS_FILL_FROM) break // rows are chronological — nothing older qualifies
      const startDate = result.rows[i - 1].periodEnd
      if (!startDate) continue
      const cell = row.cells[sub]
      if (cell?.pct != null && Number.isFinite(cell.pct)) continue // own data wins
      const mv = ubsMove(pts, startDate, endDate, !!row.liveToDate)
      if (!mv) continue
      row.cells[sub] = {
        ...cell,
        index: mv.e[1],
        pct: mv.pct,
        breakdown: {
          // Index-based: no dollar levels, so the receipt renders percent-first.
          todayUSD: null, todayDate: mv.e[0], todayLabel: 'UBS week ending',
          anchorUSD: null, anchorDate: mv.s[0], anchorLabel: 'UBS week ending',
          latestSource: UBS_SOURCE_TAG,
          representativePartUsed:
            `UBS Evidence Lab · TI like-for-like price index ${mv.s[1].toFixed(2)} → ${mv.e[1].toFixed(2)} (distributor prices, 4-week average)`,
        },
      }
      filledCells += 1
    }
  }
  return {
    filledCells,
    fillFrom: UBS_FILL_FROM,
    lastUbsWeek: ubsLastDate(doc.series) || null,
    releaseDate: doc.releaseDate,
  }
}
