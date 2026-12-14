import { CAMPAIGNS } from './campaigns'
import { PLACEMENTS, formatsShown, type SlotRule } from './placements'
import { campaignWindow, isCampaignLive } from './schedule'
import type { Campaign, Creative, CreativeFormat, PlacementId } from './types'

/** Everything the browser needs to fill one placement. Plain data: crosses the RSC boundary. */
export interface LiveSlot {
  campaignId: string
  placement: PlacementId
  clickUrl: string
  altText: string
  /** Epoch ms; the browser hides the slot from then on (a page cached across the end). */
  endsAt: number
  /** Rules with every format lacking a creative turned into "show nothing". */
  rules: SlotRule[]
  /** Only the creatives this placement can show. */
  creatives: Creative[]
}

/**
 * The live campaign's slot for a placement at `now`, or null when no live
 * campaign runs there (or none has a creative in a format the placement shows).
 */
export function getLiveSlot(
  placement: PlacementId,
  now: Date | number = Date.now(),
  campaigns: readonly Campaign[] = CAMPAIGNS,
): LiveSlot | null {
  const def = PLACEMENTS[placement]
  for (const campaign of campaigns) {
    if (!campaign.placements.includes(placement)) continue
    if (!isCampaignLive(campaign, now)) continue

    const available = new Set<CreativeFormat>(campaign.creatives.map((c) => c.format))
    const rules = def.rules.map((r) => ({
      minWidth: r.minWidth,
      format: r.format && available.has(r.format) ? r.format : null,
    }))
    const shown = formatsShown(rules)
    if (shown.length === 0) continue

    return {
      campaignId: campaign.id,
      placement,
      clickUrl: campaign.clickUrl,
      altText: campaign.altText,
      endsAt: campaignWindow(campaign).end,
      rules,
      creatives: campaign.creatives.filter((c) => shown.includes(c.format)),
    }
  }
  return null
}

export function isPlacementLive(placement: PlacementId, now: Date | number = Date.now()): boolean {
  return getLiveSlot(placement, now) !== null
}
