import { describe, expect, it } from 'vitest'
import { ICAUR_LANCEMENT_DEC2026 as icaur } from '../campaigns'
import { CSV_HEADER, addUp, buildCsv, ctr, formatPercent, groupRows, viewRate, type StatRow } from '../report'

const row = (day: string, placement: string, creative: string, impressions: number, viewable: number, clicks: number): StatRow => ({
  campaign_id: 'icaur-lancement-dec2026',
  day,
  placement,
  creative_id: creative,
  impressions,
  viewable,
  clicks,
})

const ROWS: StatRow[] = [
  row('2026-12-13', 'model-sidebar', 'V27-300x250', 400, 260, 2),
  row('2026-12-12', 'home-billboard', '03T-970x250', 1000, 700, 5),
  row('2026-12-12', 'home-billboard', 'V27-970x250', 900, 610, 3),
  row('2026-12-12', 'article-sidebar', '03T-300x600', 300, 240, 1),
  row('2026-12-13', 'home-billboard', '03T-300x250', 500, 330, 0),
]

describe('campaign report', () => {
  it('sums impressions, viewable and clicks, overall and per group', () => {
    expect(addUp(ROWS)).toEqual({ impressions: 3100, viewable: 2140, clicks: 11 })

    const byPlacement = groupRows(icaur, ROWS, 'placement')
    // In the site's placement order, not alphabetical.
    expect(byPlacement.map((g) => [g.key, g.impressions, g.viewable, g.clicks])).toEqual([
      ['home-billboard', 2400, 1640, 8],
      ['article-sidebar', 300, 240, 1],
      ['model-sidebar', 400, 260, 2],
    ])
    expect(byPlacement[0].label).toBe("Page d'accueil — billboard")

    expect(groupRows(icaur, ROWS, 'version').map((g) => [g.key, g.impressions, g.clicks])).toEqual([
      ['03T', 1800, 6],
      ['V27', 1300, 5],
    ])
    expect(groupRows(icaur, ROWS, 'format').map((g) => [g.key, g.impressions])).toEqual([
      ['300x250', 900],
      ['300x600', 300],
      ['970x250', 1900],
    ])
    expect(groupRows(icaur, ROWS, 'day').map((g) => [g.label, g.impressions])).toEqual([
      ['12/12/2026', 2200],
      ['13/12/2026', 900],
    ])
    // Grouping never loses a count.
    for (const by of ['day', 'placement', 'version', 'format', 'creative'] as const) {
      expect(addUp(groupRows(icaur, ROWS, by))).toEqual(addUp(ROWS))
    }
  })

  it('computes CTR from clicks over impressions', () => {
    expect(ctr({ impressions: 2000, viewable: 0, clicks: 7 })).toBeCloseTo(0.0035, 10)
    expect(formatPercent(ctr({ impressions: 2000, viewable: 0, clicks: 7 }))).toBe('0,35 %')
    expect(ctr({ impressions: 0, viewable: 0, clicks: 0 })).toBeNull()
    expect(formatPercent(null)).toBe('—')
    expect(viewRate({ impressions: 1000, viewable: 700, clicks: 0 })).toBe(0.7)
  })

  it('writes a French CSV with a totals line', () => {
    const csv = buildCsv(icaur, [...ROWS, { ...ROWS[0], campaign_id: 'autre' }])
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe(CSV_HEADER.join(';'))
    expect(lines.at(-1)).toBe('') // CRLF-terminated
    const body = lines.slice(1, -1)
    expect(body).toEqual([
      "12/12/2026;Page d'accueil — billboard;03T;970x250;1000;700;70,00;5;0,50",
      "12/12/2026;Page d'accueil — billboard;V27;970x250;900;610;67,78;3;0,33",
      '12/12/2026;Article — grand angle (colonne);03T;300x600;300;240;80,00;1;0,33',
      "13/12/2026;Page d'accueil — billboard;03T;300x250;500;330;66,00;0;0,00",
      '13/12/2026;Fiche modèle — pavé;V27;300x250;400;260;65,00;2;0,50',
      'Total;;;;3100;2140;69,03;11;0,35',
    ])
  })

  it('tells the two V27 hero slides apart, while still adding them up as V27 and 1456x720', () => {
    const hero = [
      row('2026-12-16', 'home-hero', 'V27-desert-1456x720', 800, 500, 4),
      row('2026-12-16', 'home-hero', 'V27-1456x720', 700, 450, 3),
    ]
    expect(buildCsv(icaur, hero).split('\r\n').slice(1, 3)).toEqual([
      "16/12/2026;Page d'accueil — slider (hero);V27;1456x720;700;450;64,29;3;0,43",
      "16/12/2026;Page d'accueil — slider (hero);V27;1456x720 (désert);800;500;62,50;4;0,50",
    ])
    expect(groupRows(icaur, hero, 'creative').map((g) => [g.label, g.impressions])).toEqual([
      ['V27 · 1456x720', 700],
      ['V27 · 1456x720 (désert)', 800],
    ])
    expect(groupRows(icaur, hero, 'version').map((g) => [g.key, g.impressions])).toEqual([['V27', 1500]])
    expect(groupRows(icaur, hero, 'format').map((g) => [g.key, g.impressions])).toEqual([['1456x720', 1500]])
  })

  it('quotes fields that contain the separator', () => {
    const csv = buildCsv(icaur, [row('2026-12-12', 'emplacement;inconnu', 'X-1x1', 1, 0, 0)])
    expect(csv.split('\r\n')[1]).toBe('12/12/2026;"emplacement;inconnu";X;1x1;1;0;0,00;0;0,00')
  })
})
