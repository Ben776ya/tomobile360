import { PLACEMENTS } from './placements'
import { PLACEMENT_IDS, type Campaign } from './types'

/** A row of public.campaign_stats_daily. */
export interface StatRow {
  campaign_id: string
  day: string
  placement: string
  creative_id: string
  impressions: number
  viewable: number
  clicks: number
}

export interface Totals {
  impressions: number
  viewable: number
  clicks: number
}

export type GroupKey = 'day' | 'placement' | 'version' | 'format' | 'creative'

export interface Group extends Totals {
  key: string
  label: string
}

export function addUp(rows: readonly Totals[]): Totals {
  const t: Totals = { impressions: 0, viewable: 0, clicks: 0 }
  for (const r of rows) {
    t.impressions += Number(r.impressions) || 0
    t.viewable += Number(r.viewable) || 0
    t.clicks += Number(r.clicks) || 0
  }
  return t
}

/** Click-through rate: clicks / impressions. Null when nothing was shown. */
export function ctr(t: Totals): number | null {
  return t.impressions > 0 ? t.clicks / t.impressions : null
}

/** Share of impressions that became viewable. */
export function viewRate(t: Totals): number | null {
  return t.impressions > 0 ? t.viewable / t.impressions : null
}

export function placementLabel(id: string): string {
  return (PLACEMENTS as Record<string, { label: string } | undefined>)[id]?.label ?? id
}

/** `formatLabel` also names the variant, e.g. "1456x720 (désert)", so no two creatives read alike. */
function creativeParts(campaign: Campaign, creativeId: string): { version: string; format: string; formatLabel: string } {
  const c = campaign.creatives.find((x) => x.id === creativeId)
  if (c) return { version: c.version, format: c.format, formatLabel: c.variant ? `${c.format} (${c.variant})` : c.format }
  const dash = creativeId.lastIndexOf('-')
  return dash > 0
    ? { version: creativeId.slice(0, dash), format: creativeId.slice(dash + 1), formatLabel: creativeId.slice(dash + 1) }
    : { version: creativeId, format: '', formatLabel: '' }
}

function placementRank(id: string): number {
  const i = (PLACEMENT_IDS as readonly string[]).indexOf(id)
  return i === -1 ? PLACEMENT_IDS.length : i
}

export function formatFrDate(day: string): string {
  const [y, m, d] = day.split('-')
  return d && m && y ? `${d}/${m}/${y}` : day
}

/** Totals per day, placement, version, format or creative, in a stable display order. */
export function groupRows(campaign: Campaign, rows: readonly StatRow[], by: GroupKey): Group[] {
  const map = new Map<string, Group>()
  for (const r of rows) {
    const parts = creativeParts(campaign, r.creative_id)
    const key =
      by === 'day' ? r.day
      : by === 'placement' ? r.placement
      : by === 'version' ? parts.version
      : by === 'format' ? parts.format
      : r.creative_id
    const label =
      by === 'day' ? formatFrDate(r.day)
      : by === 'placement' ? placementLabel(r.placement)
      : by === 'creative' ? `${parts.version} · ${parts.formatLabel}`
      : key
    const g = map.get(key) ?? { key, label, impressions: 0, viewable: 0, clicks: 0 }
    g.impressions += Number(r.impressions) || 0
    g.viewable += Number(r.viewable) || 0
    g.clicks += Number(r.clicks) || 0
    map.set(key, g)
  }
  const groups = Array.from(map.values())
  if (by === 'placement') return groups.sort((a, b) => placementRank(a.key) - placementRank(b.key))
  return groups.sort((a, b) => a.key.localeCompare(b.key))
}

/** "1,23" — French decimal comma, for the CSV and the admin. */
export function frDecimal(x: number, digits = 2): string {
  return x.toFixed(digits).replace('.', ',')
}

/** "1,23 %" or "—". */
export function formatPercent(x: number | null, digits = 2): string {
  return x === null ? '—' : `${frDecimal(x * 100, digits)} %`
}

function csvField(value: string | number): string {
  const s = String(value)
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export const CSV_HEADER = [
  'Date',
  'Emplacement',
  'Version',
  'Format',
  'Impressions',
  'Impressions visibles',
  'Taux de visibilité (%)',
  'Clics',
  'CTR (%)',
] as const

/**
 * The end-of-campaign delivery report: one line per day × placement ×
 * creative, then a "Total" line. Semicolons and decimal commas, so Excel set
 * to French opens it as columns. The caller adds the UTF-8 BOM.
 */
export function buildCsv(campaign: Campaign, rows: readonly StatRow[]): string {
  const sorted = rows
    .filter((r) => r.campaign_id === campaign.id)
    .slice()
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        placementRank(a.placement) - placementRank(b.placement) ||
        a.creative_id.localeCompare(b.creative_id),
    )
  const pct = (x: number | null) => (x === null ? '' : frDecimal(x * 100))
  const lines: string[] = [CSV_HEADER.join(';')]
  for (const r of sorted) {
    const parts = creativeParts(campaign, r.creative_id)
    lines.push(
      [
        formatFrDate(r.day),
        placementLabel(r.placement),
        parts.version,
        parts.formatLabel,
        r.impressions,
        r.viewable,
        pct(viewRate(r)),
        r.clicks,
        pct(ctr(r)),
      ]
        .map(csvField)
        .join(';'),
    )
  }
  const t = addUp(sorted)
  lines.push(['Total', '', '', '', t.impressions, t.viewable, pct(viewRate(t)), t.clicks, pct(ctr(t))].map(csvField).join(';'))
  return lines.join('\r\n') + '\r\n'
}

export function csvFileName(campaign: Campaign): string {
  return `bilan-${campaign.id}.csv`
}

