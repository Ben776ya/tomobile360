import { afterEach, describe, expect, it, vi } from 'vitest'
import { CAMPAIGN_EVENT_ENDPOINT, sendCampaignEvent } from '../beacon'

const event = { c: 'icaur-lancement-dec2026', p: 'home-billboard', v: '03T-970x250', k: 'click' as const }

describe('sendCampaignEvent', () => {
  const original = navigator.sendBeacon
  afterEach(() => {
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: original })
    vi.unstubAllGlobals()
  })

  it('sends a text/plain beacon to the site endpoint', async () => {
    const beacon = vi.fn().mockReturnValue(true)
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon })
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    sendCampaignEvent(event)
    expect(beacon).toHaveBeenCalledTimes(1)
    const [url, blob] = beacon.mock.calls[0] as [string, Blob]
    expect(url).toBe('/api/partenaires')
    expect(CAMPAIGN_EVENT_ENDPOINT).toBe('/api/partenaires')
    expect(blob.type).toBe('text/plain;charset=utf-8')
    expect(JSON.parse(await blob.text())).toEqual(event)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('falls back to a keepalive fetch when the beacon is refused', () => {
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: vi.fn().mockReturnValue(false) })
    const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchSpy)
    sendCampaignEvent(event)
    expect(fetchSpy).toHaveBeenCalledWith('/api/partenaires', expect.objectContaining({ method: 'POST', keepalive: true, body: JSON.stringify(event) }))
  })
})
