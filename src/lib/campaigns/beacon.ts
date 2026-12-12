import type { CampaignEvent } from './types'

/** Same-origin endpoint. Named without "ad"/"track"/"pixel", which filter lists block. */
export const CAMPAIGN_EVENT_ENDPOINT = '/api/partenaires'

/**
 * Fire-and-forget event to the site's own counter. sendBeacon survives the
 * page unloading (a click that opens the advertiser in the same tab); the
 * body goes as text/plain so no preflight is ever needed.
 */
export function sendCampaignEvent(event: CampaignEvent): void {
  if (typeof window === 'undefined') return
  const body = JSON.stringify(event)
  try {
    if (typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' })
      if (navigator.sendBeacon(CAMPAIGN_EVENT_ENDPOINT, blob)) return
    }
  } catch {
    /* fall through to fetch */
  }
  try {
    void fetch(CAMPAIGN_EVENT_ENDPOINT, {
      method: 'POST',
      body,
      keepalive: true,
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
    }).catch(() => {})
  } catch {
    /* counting must never break the page */
  }
}
