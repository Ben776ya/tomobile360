import { EVENTS_PER_MINUTE, ingestCampaignEvent } from '@/lib/campaigns/ingest'
import { recordCampaignEvent } from '@/lib/campaigns/record'
import { rateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

// A missing table or key would otherwise log once per banner view.
let lastErrorLogAt = 0

/** Impression / viewable / click counter for the display campaigns (see src/lib/campaigns). */
export async function POST(req: Request) {
  return ingestCampaignEvent(req, {
    record: recordCampaignEvent,
    now: Date.now,
    isProduction: () => process.env.VERCEL_ENV === 'production',
    allow: (key) => rateLimit(key, { maxRequests: EVENTS_PER_MINUTE, windowMs: 60_000 }),
    logError: (message, error) => {
      const t = Date.now()
      if (t - lastErrorLogAt < 60_000) return
      lastErrorLogAt = t
      console.error(message, error)
    },
  })
}
