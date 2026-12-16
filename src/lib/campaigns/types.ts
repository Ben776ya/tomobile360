/**
 * Display campaigns sold to advertisers (IAB banners served from /public).
 *
 * A campaign is a plain object in this folder (see ./campaigns.ts): its
 * creatives, its click URL, its dates and the placements it runs on. The site
 * renders a placement with <CampaignSlot placement="…" />, which shows the
 * live campaign's banner for that placement or nothing at all.
 */

/**
 * Formats, named "<width>x<height>" as agencies deliver them: the IAB banners,
 * plus 1456x720, a slide of the home page's hero slider (same size as its photos).
 */
export const CREATIVE_FORMATS = ['970x250', '728x90', '300x600', '300x250', '160x600', '1456x720'] as const
export type CreativeFormat = (typeof CREATIVE_FORMATS)[number]

export interface Creative {
  /** Stable id used in the stats and the report, e.g. "03T-970x250". */
  id: string
  /** Advertiser's version of the visual (iCAUR: "03T" or "V27"). */
  version: string
  /**
   * Names a second visual of the same version and format (iCAUR: the V27 hero
   * slide in the desert), so the report can tell the two apart.
   */
  variant?: string
  format: CreativeFormat
  /** Public path of the file, served byte-for-byte as delivered. */
  src: string
  width: number
  height: number
}

export const PLACEMENT_IDS = [
  'home-hero',
  'home-billboard',
  'neuf-leaderboard',
  'neuf-skyscraper',
  'actu-leaderboard',
  'article-sidebar',
  'article-inline',
  'model-sidebar',
] as const
export type PlacementId = (typeof PLACEMENT_IDS)[number]

export interface Campaign {
  /** Stable id stored with every stat row. Never rename a running campaign. */
  id: string
  name: string
  advertiser: string
  /** Agency that booked the campaign. */
  agency: string
  /** Purchase order reference, quoted in the report. */
  orderRef: string
  /** Kill switch: false hides every banner of the campaign at once. */
  enabled: boolean
  /** First moment of the campaign, ISO 8601 with its UTC offset. */
  startsAt: string
  durationDays: number
  /** Landing page. Used verbatim as the href: agencies track with its UTM tags. */
  clickUrl: string
  /** Alternative text of every banner. */
  altText: string
  versions: readonly string[]
  creatives: readonly Creative[]
  placements: readonly PlacementId[]
}

export const EVENT_KINDS = ['impression', 'viewable', 'click'] as const
export type CampaignEventKind = (typeof EVENT_KINDS)[number]

/** Body the slot posts to /api/partenaires. */
export interface CampaignEvent {
  /** campaign id */
  c: string
  /** placement id */
  p: string
  /** creative id */
  v: string
  k: CampaignEventKind
}
