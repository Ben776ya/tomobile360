// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { CAMPAIGNS } from '../campaigns'
import { CREATIVE_FORMATS, PLACEMENT_IDS } from '../types'

const PUBLIC = path.resolve(__dirname, '../../../../public')

describe.each(CAMPAIGNS.map((c) => [c.id, c] as const))('campaign %s', (_id, campaign) => {
  it('serves every creative from /public at its declared size', async () => {
    for (const c of campaign.creatives) {
      const file = path.join(PUBLIC, c.src)
      expect(fs.existsSync(file), c.src).toBe(true)
      const meta = await sharp(file).metadata()
      expect([c.id, meta.width, meta.height]).toEqual([c.id, c.width, c.height])
      expect(`${meta.width}x${meta.height}`).toBe(c.format)
    }
  })

  it('has unique creative ids, known formats, and every version in every format', () => {
    const ids = campaign.creatives.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const c of campaign.creatives) expect(CREATIVE_FORMATS).toContain(c.format)
    // The hero slide visuals were delivered for the V27 only, the desert one first in
    // the slider; every IAB format exists in both versions.
    expect(campaign.creatives.filter((c) => c.format === '1456x720').map((c) => c.id)).toEqual([
      'V27-desert-1456x720',
      'V27-1456x720',
    ])
    const formats = new Set(campaign.creatives.map((c) => c.format).filter((f) => f !== '1456x720'))
    for (const v of campaign.versions) {
      for (const f of Array.from(formats)) {
        expect(campaign.creatives.some((c) => c.version === v && c.format === f), `${v} ${f}`).toBe(true)
      }
    }
  })

  it('books known placements and links to an https landing page', () => {
    for (const p of campaign.placements) expect(PLACEMENT_IDS).toContain(p)
    const url = new URL(campaign.clickUrl)
    expect(url.protocol).toBe('https:')
    expect(campaign.clickUrl).not.toMatch(/[.\s]$/)
  })
})

describe('iCAUR launch', () => {
  it('keeps the agency tracking URL exactly as sent', () => {
    const icaur = CAMPAIGNS.find((c) => c.id === 'icaur-lancement-dec2026')!
    expect(icaur.clickUrl).toBe(
      'https://icaur.ma/?utm_source=tomobile360&utm_medium=display&utm_campaign=icaur_lancement_dec2026',
    )
    const params = new URL(icaur.clickUrl).searchParams
    expect(Object.fromEntries(Array.from(params.entries()))).toEqual({
      utm_source: 'tomobile360',
      utm_medium: 'display',
      utm_campaign: 'icaur_lancement_dec2026',
    })
  })
})
