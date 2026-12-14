import { describe, expect, it } from 'vitest'
import { ICAUR_LANCEMENT_DEC2026 as icaur } from '../campaigns'
import {
  campaignDayNumber,
  campaignDays,
  campaignStatus,
  campaignWindow,
  casablancaDay,
  isCampaignLive,
} from '../schedule'

const DAY = 86_400_000
// 2026-12-12 00:00 in Casablanca (UTC+1 all December and January).
const START = Date.UTC(2026, 11, 13, 23, 0, 0)

describe('campaign schedule', () => {
  it('runs exactly 30 days from its Casablanca start', () => {
    const { start, end } = campaignWindow(icaur)
    expect(start).toBe(START)
    expect(end - start).toBe(30 * DAY)
    expect(campaignDays(icaur)).toEqual({ first: '2026-12-14', last: '2027-01-12' })
  })

  it('is off one millisecond before the start, on at the start, off at the end', () => {
    const { start, end } = campaignWindow(icaur)
    expect(isCampaignLive(icaur, start - 1)).toBe(false)
    expect(isCampaignLive(icaur, start)).toBe(true)
    expect(isCampaignLive(icaur, end - 1)).toBe(true)
    expect(isCampaignLive(icaur, end)).toBe(false)
    expect(isCampaignLive({ ...icaur, enabled: false }, start + DAY)).toBe(false)
  })

  it('buckets days in Casablanca time', () => {
    // 23:30 UTC is already 00:30 the next day in Casablanca.
    expect(casablancaDay(Date.UTC(2026, 11, 12, 23, 30))).toBe('2026-12-13')
    expect(casablancaDay(Date.UTC(2026, 11, 12, 22, 59))).toBe('2026-12-12')
    expect(casablancaDay(new Date('2027-01-10T23:59:59+01:00'))).toBe('2027-01-10')
  })

  it('reports status and day number', () => {
    const { start, end } = campaignWindow(icaur)
    expect(campaignStatus(icaur, start - 1)).toBe('upcoming')
    expect(campaignStatus(icaur, start)).toBe('live')
    expect(campaignStatus(icaur, end)).toBe('ended')
    expect(campaignStatus({ ...icaur, enabled: false }, start)).toBe('disabled')
    expect(campaignDayNumber(icaur, start - 1)).toBe(0)
    expect(campaignDayNumber(icaur, start)).toBe(1)
    expect(campaignDayNumber(icaur, start + DAY)).toBe(2)
    expect(campaignDayNumber(icaur, end - 1)).toBe(30)
    expect(campaignDayNumber(icaur, end + 10 * DAY)).toBe(30)
  })

  it('rejects an unreadable start date', () => {
    expect(() => campaignWindow({ ...icaur, startsAt: 'bientôt' })).toThrow(/invalid startsAt/)
  })
})
