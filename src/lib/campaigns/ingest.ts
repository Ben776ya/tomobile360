import { CAMPAIGNS } from './campaigns'
import { PLACEMENTS, formatsShown } from './placements'
import { campaignWindow, casablancaDay } from './schedule'
import {
  EVENT_KINDS,
  PLACEMENT_IDS,
  type Campaign,
  type CampaignEventKind,
  type PlacementId,
} from './types'

/** A real event is ~100 bytes. */
export const MAX_BODY_BYTES = 512
/** Events still in flight from a page opened just before the end. */
export const END_GRACE_MS = 15 * 60_000
/**
 * Per IP and server instance. A visitor emits ~3 events per slot per page; Moroccan mobile carriers put many
 * visitors behind one address (CGNAT), so the cap only stops floods.
 */
export const EVENTS_PER_MINUTE = 300

/**
 * Crawlers, link previewers, monitors and automation. Most never run the
 * slot's script; the ones that do (rendering crawlers, Lighthouse, headless
 * browsers) must not count as an audience.
 */
export const BOT_USER_AGENT =
  /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|preview|facebookexternalhit|embedly|whatsapp|curl|wget|python|httpclient|axios|node-fetch|undici|go-http|java\/|okhttp|libwww|scrapy|phantomjs|selenium|puppeteer|playwright/i

/** CUBOT is a phone brand, not a robot. */
export function isBotUserAgent(ua: string): boolean {
  return !ua || BOT_USER_AGENT.test(ua.replace(/cubot/gi, ''))
}

export interface CampaignEventRow {
  campaign: string
  /** Casablanca calendar day, "YYYY-MM-DD". */
  day: string
  placement: PlacementId
  creative: string
  kind: CampaignEventKind
}

export interface IngestDeps {
  record: (row: CampaignEventRow) => Promise<void>
  now: () => number
  /** Only production traffic is counted; previews and local runs are not. */
  isProduction: () => boolean
  /** Rate limiter: false once the key has spent its budget. */
  allow: (key: string) => boolean
  campaigns?: readonly Campaign[]
  logError?: (message: string, error: unknown) => void
}

function reply(status: number, recorded?: '1' | '0' | 'bot'): Response {
  const headers = new Headers({ 'cache-control': 'no-store' })
  if (recorded) headers.set('x-campaign-recorded', recorded)
  return new Response(null, { status, headers })
}

function refuse(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

/** Browsers mark their own requests; anything another site sends is refused. */
function isSameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site')
  if (site) return site === 'same-origin'
  const origin = req.headers.get('origin')
  if (!origin) return true // very old browsers send neither header
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return req.headers.get('x-real-ip') ?? 'unknown'
}

type Validated = { ok: true; row: Omit<CampaignEventRow, 'day'> } | { ok: false; error: string }

/** The event must name a live campaign, one of its placements, and a creative that placement shows. */
export function validateCampaignEvent(
  body: unknown,
  now: number,
  campaigns: readonly Campaign[] = CAMPAIGNS,
): Validated {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'body' }
  const { c, p, v, k } = body as Record<string, unknown>
  if (typeof c !== 'string' || typeof p !== 'string' || typeof v !== 'string' || typeof k !== 'string') {
    return { ok: false, error: 'fields' }
  }
  if (!(EVENT_KINDS as readonly string[]).includes(k)) return { ok: false, error: 'kind' }
  const campaign = campaigns.find((x) => x.id === c)
  if (!campaign || !campaign.enabled) return { ok: false, error: 'campaign' }
  const { start, end } = campaignWindow(campaign)
  if (now < start || now >= end + END_GRACE_MS) return { ok: false, error: 'campaign_window' }
  if (!(PLACEMENT_IDS as readonly string[]).includes(p) || !campaign.placements.includes(p as PlacementId)) {
    return { ok: false, error: 'placement' }
  }
  const creative = campaign.creatives.find((x) => x.id === v)
  if (!creative) return { ok: false, error: 'creative' }
  if (!formatsShown(PLACEMENTS[p as PlacementId].rules).includes(creative.format)) {
    return { ok: false, error: 'format' }
  }
  return {
    ok: true,
    row: { campaign: campaign.id, placement: p as PlacementId, creative: creative.id, kind: k as CampaignEventKind },
  }
}

/**
 * POST /api/partenaires. Answers 204 whether or not the event was written
 * (x-campaign-recorded says which) so a visitor never sees an error; a
 * storage failure is logged, not surfaced.
 */
export async function ingestCampaignEvent(req: Request, deps: IngestDeps): Promise<Response> {
  if (!isSameOrigin(req)) return refuse(403, 'origin')

  const declared = Number(req.headers.get('content-length') ?? '0')
  if (declared > MAX_BODY_BYTES) return refuse(413, 'size')
  const text = await req.text()
  if (text.length > MAX_BODY_BYTES) return refuse(413, 'size')

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return refuse(400, 'json')
  }

  const now = deps.now()
  const checked = validateCampaignEvent(body, now, deps.campaigns ?? CAMPAIGNS)
  if (!checked.ok) return refuse(400, checked.error)

  const ua = req.headers.get('user-agent') ?? ''
  if (isBotUserAgent(ua)) return reply(204, 'bot')

  if (!deps.allow(`campaign-event:${clientIp(req)}`)) return refuse(429, 'rate')

  if (!deps.isProduction()) return reply(204, '0')

  try {
    await deps.record({ ...checked.row, day: casablancaDay(now) })
  } catch (error) {
    deps.logError?.('[campaigns] event not recorded', error)
    return reply(204, '0')
  }
  return reply(204, '1')
}
