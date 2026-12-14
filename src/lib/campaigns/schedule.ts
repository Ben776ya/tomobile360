import type { Campaign } from './types'

const DAY_MS = 86_400_000

/** The site's market: stats are bucketed into Moroccan calendar days. */
export const CAMPAIGN_TIME_ZONE = 'Africa/Casablanca'

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAMPAIGN_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export interface CampaignWindow {
  /** Inclusive, epoch ms. */
  start: number
  /** Exclusive, epoch ms. */
  end: number
}

export function campaignWindow(campaign: Campaign): CampaignWindow {
  const start = Date.parse(campaign.startsAt)
  if (Number.isNaN(start)) throw new Error(`Campaign ${campaign.id}: invalid startsAt "${campaign.startsAt}"`)
  return { start, end: start + campaign.durationDays * DAY_MS }
}

/** True while the campaign is switched on and `now` falls inside its window. */
export function isCampaignLive(campaign: Campaign, now: Date | number = Date.now()): boolean {
  if (!campaign.enabled) return false
  const t = typeof now === 'number' ? now : now.getTime()
  const { start, end } = campaignWindow(campaign)
  return t >= start && t < end
}

/** Calendar day in Casablanca, "YYYY-MM-DD". */
export function casablancaDay(at: Date | number): string {
  return dayFormatter.format(typeof at === 'number' ? new Date(at) : at)
}

/** First and last calendar days of the campaign, in Casablanca. */
export function campaignDays(campaign: Campaign): { first: string; last: string } {
  const { start, end } = campaignWindow(campaign)
  return { first: casablancaDay(start), last: casablancaDay(end - 1) }
}

export type CampaignStatus = 'upcoming' | 'live' | 'ended' | 'disabled'

export function campaignStatus(campaign: Campaign, now: Date | number = Date.now()): CampaignStatus {
  if (!campaign.enabled) return 'disabled'
  const t = typeof now === 'number' ? now : now.getTime()
  const { start, end } = campaignWindow(campaign)
  if (t < start) return 'upcoming'
  if (t >= end) return 'ended'
  return 'live'
}

/** 1-based day of the campaign at `now`, clamped to [0, durationDays]. */
export function campaignDayNumber(campaign: Campaign, now: Date | number = Date.now()): number {
  const t = typeof now === 'number' ? now : now.getTime()
  const { start } = campaignWindow(campaign)
  if (t < start) return 0
  return Math.min(campaign.durationDays, Math.floor((t - start) / DAY_MS) + 1)
}
