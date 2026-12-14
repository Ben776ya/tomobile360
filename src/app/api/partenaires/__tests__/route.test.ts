// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const record = vi.fn()
vi.mock('@/lib/campaigns/record', () => ({
  recordCampaignEvent: (...args: unknown[]) => record(...args),
}))

import { POST } from '../route'
import { campaignWindow } from '@/lib/campaigns/schedule'
import { ICAUR_LANCEMENT_DEC2026 as icaur } from '@/lib/campaigns/campaigns'
import { END_GRACE_MS, EVENTS_PER_MINUTE, isBotUserAgent } from '@/lib/campaigns/ingest'

const CHROME =
  'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const NOW = new Date('2026-12-20T10:00:00+01:00')

let ipCounter = 0
function post(body: unknown, headers: Record<string, string> = {}) {
  ipCounter += 1
  return POST(
    new Request('https://www.tomobile360.ma/api/partenaires', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: {
        'content-type': 'text/plain;charset=UTF-8',
        'sec-fetch-site': 'same-origin',
        'user-agent': CHROME,
        'x-forwarded-for': `10.0.${Math.floor(ipCounter / 250)}.${ipCounter % 250}`,
        ...headers,
      },
    }),
  )
}

const valid = { c: 'icaur-lancement-dec2026', p: 'home-billboard', v: '03T-970x250', k: 'impression' }

describe('POST /api/partenaires', () => {
  const env = process.env.VERCEL_ENV
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    process.env.VERCEL_ENV = 'production'
    record.mockReset()
    record.mockResolvedValue(undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    process.env.VERCEL_ENV = env
  })

  it('records a valid production event once, on the Casablanca day', async () => {
    const res = await post(valid)
    expect(res.status).toBe(204)
    expect(res.headers.get('x-campaign-recorded')).toBe('1')
    expect(record).toHaveBeenCalledTimes(1)
    expect(record).toHaveBeenCalledWith({
      campaign: 'icaur-lancement-dec2026',
      day: '2026-12-20',
      placement: 'home-billboard',
      creative: '03T-970x250',
      kind: 'impression',
    })

    // 23:30 UTC is the next day in Casablanca.
    vi.setSystemTime(new Date('2026-12-20T23:30:00Z'))
    await post({ ...valid, k: 'click', v: 'V27-300x250', p: 'model-sidebar' })
    expect(record).toHaveBeenLastCalledWith(
      expect.objectContaining({ day: '2026-12-21', kind: 'click', creative: 'V27-300x250', placement: 'model-sidebar' }),
    )
  })

  it('rejects an unknown creative, campaign, placement or kind', async () => {
    for (const body of [
      { ...valid, v: '03T-320x50' },
      { ...valid, c: 'autre-campagne' },
      { ...valid, p: 'footer' },
      { ...valid, k: 'hover' },
      { ...valid, v: 42 },
      ['not', 'an', 'object'],
      'not json',
    ]) {
      const res = await post(body)
      expect([JSON.stringify(body), res.status]).toEqual([JSON.stringify(body), 400])
    }
    expect(record).not.toHaveBeenCalled()
  })

  it('rejects a format the placement does not show', async () => {
    const res = await post({ ...valid, p: 'model-sidebar', v: '03T-970x250' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'format' })
    // 160x600 is delivered but no placement shows it.
    expect((await post({ ...valid, p: 'article-sidebar', v: 'V27-160x600' })).status).toBe(400)
    expect(record).not.toHaveBeenCalled()
  })

  it('refuses a cross-site post', async () => {
    expect((await post(valid, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await post(valid, { 'sec-fetch-site': 'same-site' })).status).toBe(403)
    // Without fetch metadata, the Origin must be the site itself.
    const noMeta = { 'sec-fetch-site': '', host: 'www.tomobile360.ma' }
    expect((await post(valid, { ...noMeta, origin: 'https://evil.example' })).status).toBe(403)
    expect(record).not.toHaveBeenCalled()
    expect((await post(valid, { ...noMeta, origin: 'https://www.tomobile360.ma' })).status).toBe(204)
    expect(record).toHaveBeenCalledTimes(1)
  })

  it('ignores bots', async () => {
    for (const ua of [
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
      'facebookexternalhit/1.1',
      'curl/8.4.0',
      '',
    ]) {
      const res = await post(valid, { 'user-agent': ua })
      expect([ua, res.status, res.headers.get('x-campaign-recorded')]).toEqual([ua, 204, 'bot'])
    }
    expect(record).not.toHaveBeenCalled()
    // A CUBOT phone is a person.
    expect(isBotUserAgent('Mozilla/5.0 (Linux; Android 10; CUBOT P40) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36')).toBe(false)
  })

  it('writes nothing outside production', async () => {
    for (const vercelEnv of ['preview', 'development', '']) {
      process.env.VERCEL_ENV = vercelEnv
      const res = await post(valid)
      expect([vercelEnv, res.status, res.headers.get('x-campaign-recorded')]).toEqual([vercelEnv, 204, '0'])
    }
    delete process.env.VERCEL_ENV
    expect((await post(valid)).headers.get('x-campaign-recorded')).toBe('0')
    expect(record).not.toHaveBeenCalled()
  })

  it('swallows a database failure', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    record.mockRejectedValue(new Error('PGRST205: table not found'))
    const res = await post(valid)
    expect(res.status).toBe(204)
    expect(res.headers.get('x-campaign-recorded')).toBe('0')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it('only accepts events while the campaign runs, plus a short grace period', async () => {
    const { start, end } = campaignWindow(icaur)
    vi.setSystemTime(start - 1)
    expect((await post(valid)).status).toBe(400)
    vi.setSystemTime(end + END_GRACE_MS - 1)
    expect((await post(valid)).status).toBe(204)
    vi.setSystemTime(end + END_GRACE_MS)
    expect((await post(valid)).status).toBe(400)
    expect(record).toHaveBeenCalledTimes(1)
  })

  it('refuses oversized bodies', async () => {
    const res = await post({ ...valid, pad: 'x'.repeat(600) })
    expect(res.status).toBe(413)
    expect(record).not.toHaveBeenCalled()
  })

  it('rate-limits one address', async () => {
    const ip = { 'x-forwarded-for': '203.0.113.9' }
    for (let i = 0; i < EVENTS_PER_MINUTE; i++) expect((await post(valid, ip)).status).toBe(204)
    expect((await post(valid, ip)).status).toBe(429)
    expect(record).toHaveBeenCalledTimes(EVENTS_PER_MINUTE)
  })
})
