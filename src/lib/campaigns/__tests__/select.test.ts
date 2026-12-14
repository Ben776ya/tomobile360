import { describe, expect, it } from 'vitest'
import { ICAUR_LANCEMENT_DEC2026 as icaur } from '../campaigns'
import { PLACEMENTS, formatForViewport } from '../placements'
import { campaignWindow } from '../schedule'
import { getLiveSlot } from '../select'
import { slotCss } from '../slot-css'
import type { PlacementId } from '../types'

const { start, end } = campaignWindow(icaur)
const DURING = start + 5 * 86_400_000
const atWidth = (w: number) => (px: number) => w >= px

describe('slot selection', () => {
  it('picks the format for each breakpoint', () => {
    const expected: Record<PlacementId, [string | null, string | null, string | null]> = {
      //                  desktop 1440   tablet 820   mobile 390
      'home-hero': ['1456x720', null, null],
      'home-billboard': ['970x250', '728x90', '300x250'],
      'neuf-leaderboard': ['728x90', '728x90', '300x250'],
      'neuf-skyscraper': ['160x600', null, null],
      'actu-leaderboard': ['728x90', '728x90', '300x250'],
      'article-sidebar': ['300x600', null, null],
      'article-inline': [null, '300x250', '300x250'],
      'model-sidebar': ['300x250', '300x250', '300x250'],
    }
    for (const [id, [desktop, tablet, mobile]] of Object.entries(expected)) {
      const rules = PLACEMENTS[id as PlacementId].rules
      expect([id, formatForViewport(rules, atWidth(1440))]).toEqual([id, desktop])
      expect([id, formatForViewport(rules, atWidth(820))]).toEqual([id, tablet])
      expect([id, formatForViewport(rules, atWidth(390))]).toEqual([id, mobile])
    }
    // Exactly at the breakpoints (Tailwind md/lg).
    expect(formatForViewport(PLACEMENTS['home-billboard'].rules, atWidth(1024))).toBe('970x250')
    expect(formatForViewport(PLACEMENTS['home-billboard'].rules, atWidth(1023))).toBe('728x90')
    expect(formatForViewport(PLACEMENTS['home-billboard'].rules, atWidth(767))).toBe('300x250')
  })

  it('gives each placement only the creatives it can show, both versions', () => {
    const model = getLiveSlot('model-sidebar', DURING)!
    expect(model.creatives.map((c) => c.id).sort()).toEqual(['03T-300x250', 'V27-300x250'])
    const home = getLiveSlot('home-billboard', DURING)!
    expect(home.creatives).toHaveLength(6)
    expect(home.clickUrl).toBe(icaur.clickUrl)
    expect(home.endsAt).toBe(end)
  })

  it('no slot for a disabled campaign', () => {
    expect(getLiveSlot('home-billboard', DURING, [{ ...icaur, enabled: false }])).toBeNull()
  })

  it('no slot after the end, nor before the start', () => {
    expect(getLiveSlot('home-billboard', end - 1)).not.toBeNull()
    expect(getLiveSlot('home-billboard', end)).toBeNull()
    expect(getLiveSlot('home-billboard', start - 1)).toBeNull()
  })

  it('no slot on a placement the campaign did not book', () => {
    expect(getLiveSlot('model-sidebar', DURING, [{ ...icaur, placements: ['home-billboard'] }])).toBeNull()
  })

  it('hides a breakpoint whose format the campaign lacks', () => {
    const only300 = { ...icaur, creatives: icaur.creatives.filter((c) => c.format === '300x250') }
    const slot = getLiveSlot('home-billboard', DURING, [only300])!
    expect(slot.rules.map((r) => r.format)).toEqual([null, null, '300x250'])
    expect(getLiveSlot('article-sidebar', DURING, [only300])).toBeNull()
  })

  it('reserves the exact box per breakpoint and hides the slot where it shows nothing', () => {
    const css = slotCss(getLiveSlot('home-billboard', DURING)!)
    expect(css).toContain('[data-campaign-slot="home-billboard"] [data-slot-box]{aspect-ratio:300/250}')
    expect(css).toContain('@media (min-width:768px){[data-campaign-slot="home-billboard"]{display:block}')
    expect(css).toContain('[data-slot-frame]{width:970px}')
    const inline = slotCss(getLiveSlot('article-inline', DURING)!)
    expect(inline).toContain('@media (min-width:1024px){[data-campaign-slot="article-inline"]{display:none}}')
    // Base rule first so the media queries override it.
    expect(inline.indexOf('aspect-ratio:300/250')).toBeLessThan(inline.indexOf('@media'))
  })
})
