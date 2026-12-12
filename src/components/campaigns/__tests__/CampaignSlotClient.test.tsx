import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sent: Array<{ c: string; p: string; v: string; k: string }> = []
vi.mock('@/lib/campaigns/beacon', () => ({
  sendCampaignEvent: (e: { c: string; p: string; v: string; k: string }) => sent.push(e),
}))
const gtag = vi.fn()
vi.mock('@/lib/analytics/gtag', () => ({ trackEvent: (...a: unknown[]) => gtag(...a) }))

import { CampaignSlotClient, viewabilityThreshold } from '../CampaignSlotClient'
import { getLiveSlot, type LiveSlot } from '@/lib/campaigns/select'
import type { PlacementId } from '@/lib/campaigns/types'

const CLIENT_URL =
  'https://icaur.ma/?utm_source=tomobile360&utm_medium=display&utm_campaign=icaur_lancement_dec2026'
const NOW = new Date('2026-12-20T10:00:00+01:00').getTime()

// ---- viewport ---------------------------------------------------------------
let viewportWidth = 1440
const mediaListeners = new Set<() => void>()
function installMatchMedia() {
  window.matchMedia = ((query: string) => {
    const px = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0)
    return {
      get matches() {
        return viewportWidth >= px
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, fn: () => void) => mediaListeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => mediaListeners.delete(fn),
      addListener: (fn: () => void) => mediaListeners.add(fn),
      removeListener: (fn: () => void) => mediaListeners.delete(fn),
      dispatchEvent: () => true,
    } as unknown as MediaQueryList
  }) as typeof window.matchMedia
}
function resizeTo(width: number) {
  viewportWidth = width
  act(() => mediaListeners.forEach((fn) => fn()))
}

// ---- intersection & visibility ---------------------------------------------
let observerCallback: ((entries: Array<{ isIntersecting: boolean; intersectionRatio: number }>) => void) | null = null
let observerOptions: { threshold?: number[] } | undefined
class FakeIntersectionObserver {
  constructor(cb: typeof observerCallback, options?: { threshold?: number[] }) {
    observerCallback = cb
    observerOptions = options
  }
  observe() {}
  unobserve() {}
  disconnect() {
    observerCallback = null
  }
}
function showRatio(ratio: number) {
  act(() => observerCallback?.([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]))
}
let visibility: 'visible' | 'hidden' = 'visible'
function setVisibility(v: 'visible' | 'hidden') {
  visibility = v
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

function slotFor(placement: PlacementId, overrides: Partial<LiveSlot> = {}): LiveSlot {
  const slot = getLiveSlot(placement, NOW)
  if (!slot) throw new Error(`no live slot for ${placement}`)
  return { ...slot, ...overrides }
}

function mount(placement: PlacementId, overrides: Partial<LiveSlot> = {}) {
  const view = render(<CampaignSlotClient slot={slotFor(placement, overrides)} />)
  const img = () => view.container.querySelector('img')
  const link = () => view.container.querySelector('a')
  return { ...view, img, link }
}

const kinds = () => sent.map((e) => `${e.k}:${e.v}`)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  sent.length = 0
  gtag.mockReset()
  viewportWidth = 1440
  mediaListeners.clear()
  installMatchMedia()
  observerCallback = null
  ;(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeIntersectionObserver
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  vi.spyOn(Math, 'random').mockReturnValue(0)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('CampaignSlotClient', () => {
  it('links to the exact client URL in a new tab, labelled as advertising', () => {
    const { link, img, getByText } = mount('home-billboard')
    expect(getByText('Publicité')).toBeInTheDocument()
    expect(link()!.getAttribute('href')).toBe(CLIENT_URL)
    expect(link()!.getAttribute('target')).toBe('_blank')
    expect(link()!.getAttribute('rel')!.split(' ').sort()).toEqual(['noopener', 'sponsored'])
    expect(img()!.getAttribute('src')).toBe('/partenaires/icaur/03t-bb.jpg')
    expect(img()!.getAttribute('width')).toBe('970')
    expect(img()!.getAttribute('height')).toBe('250')
    expect(img()!.getAttribute('alt')).toMatch(/iCAUR/)
  })

  it('reserves the banner box in the server render, before any image', () => {
    const html = renderToString(<CampaignSlotClient slot={slotFor('home-billboard')} />)
    expect(html).toContain('data-slot-box')
    expect(html).toContain('aspect-ratio:970/250')
    expect(html).toContain('Publicité')
    expect(html).not.toContain('<img')
  })

  it('shows the format of the viewport and keeps the version when it changes', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.75) // second version
    const { img } = mount('home-billboard')
    expect(img()!.getAttribute('src')).toBe('/partenaires/icaur/v27-bb.jpg')
    resizeTo(820)
    expect(img()!.getAttribute('src')).toBe('/partenaires/icaur/v27-lb.jpg')
    resizeTo(390)
    expect(img()!.getAttribute('src')).toBe('/partenaires/icaur/v27-mr.jpg')
  })

  it('shows nothing and counts nothing where the placement is hidden', () => {
    viewportWidth = 390
    const { img } = mount('neuf-leaderboard')
    expect(img()).toBeNull()
    expect(sent).toEqual([])
  })

  it('counts one impression on load', () => {
    const { img } = mount('model-sidebar')
    expect(sent).toEqual([]) // nothing before the image has loaded
    fireEvent.load(img()!)
    fireEvent.load(img()!)
    expect(kinds()).toEqual(['impression:03T-300x250'])
    expect(sent[0]).toEqual({ c: 'icaur-lancement-dec2026', p: 'model-sidebar', v: '03T-300x250', k: 'impression' })
  })

  it('counts a viewable impression after one second at half the banner', () => {
    const { img } = mount('model-sidebar')
    showRatio(0.9) // in view before load: not yet observed
    expect(observerCallback).toBeNull()
    fireEvent.load(img()!)
    expect(observerOptions?.threshold).toEqual([0, 0.5])
    showRatio(0.4)
    act(() => vi.advanceTimersByTime(5000))
    expect(kinds()).toEqual(['impression:03T-300x250'])
    showRatio(0.6)
    act(() => vi.advanceTimersByTime(999))
    expect(kinds()).toEqual(['impression:03T-300x250'])
    act(() => vi.advanceTimersByTime(1))
    expect(kinds()).toEqual(['impression:03T-300x250', 'viewable:03T-300x250'])
    // Once per page view.
    showRatio(0)
    showRatio(1)
    act(() => vi.advanceTimersByTime(5000))
    expect(kinds()).toHaveLength(2)
  })

  it('restarts the second when the banner leaves the screen', () => {
    const { img } = mount('model-sidebar')
    fireEvent.load(img()!)
    showRatio(0.7)
    act(() => vi.advanceTimersByTime(800))
    showRatio(0.2)
    act(() => vi.advanceTimersByTime(300))
    showRatio(0.7)
    act(() => vi.advanceTimersByTime(999))
    expect(kinds()).toEqual(['impression:03T-300x250'])
    act(() => vi.advanceTimersByTime(1))
    expect(kinds()).toContain('viewable:03T-300x250')
  })

  it('uses the 30% threshold for large banners', () => {
    expect(viewabilityThreshold(970, 250)).toBe(0.3)
    expect(viewabilityThreshold(728, 90)).toBe(0.5)
    expect(viewabilityThreshold(300, 600)).toBe(0.5)
    expect(viewabilityThreshold(300, 250)).toBe(0.5)
    const { img } = mount('home-billboard')
    fireEvent.load(img()!)
    expect(observerOptions?.threshold).toEqual([0, 0.3])
    showRatio(0.35)
    act(() => vi.advanceTimersByTime(1000))
    expect(kinds()).toEqual(['impression:03T-970x250', 'viewable:03T-970x250'])
  })

  it('pauses viewability while the tab is hidden', () => {
    const { img } = mount('model-sidebar')
    fireEvent.load(img()!)
    showRatio(0.8)
    act(() => vi.advanceTimersByTime(500))
    setVisibility('hidden')
    act(() => vi.advanceTimersByTime(3000))
    expect(kinds()).toEqual(['impression:03T-300x250'])
    setVisibility('visible')
    act(() => vi.advanceTimersByTime(999))
    expect(kinds()).toEqual(['impression:03T-300x250'])
    act(() => vi.advanceTimersByTime(1))
    expect(kinds()).toEqual(['impression:03T-300x250', 'viewable:03T-300x250'])
  })

  it('counts one click per page view (left or middle button)', () => {
    const stop = (e: Event) => e.preventDefault()
    document.addEventListener('click', stop)
    document.addEventListener('auxclick', stop)
    try {
      const { link, img } = mount('model-sidebar')
      fireEvent.load(img()!)
      fireEvent(link()!, new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 2 }))
      expect(kinds()).toEqual(['impression:03T-300x250'])
      fireEvent(link()!, new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }))
      fireEvent.click(link()!)
      fireEvent.click(link()!)
      expect(kinds()).toEqual(['impression:03T-300x250', 'click:03T-300x250'])
      expect(gtag).toHaveBeenCalledTimes(1)
      expect(gtag).toHaveBeenCalledWith('campaign_click', {
        campaign: 'icaur-lancement-dec2026',
        placement: 'model-sidebar',
        creative: '03T-300x250',
      })
    } finally {
      document.removeEventListener('click', stop)
      document.removeEventListener('auxclick', stop)
    }
  })

  it('renders nothing after the end', () => {
    const { container } = mount('home-billboard', { endsAt: NOW - 1 })
    expect(container.innerHTML).toBe('')
    expect(sent).toEqual([])
  })

  it('removes itself when the campaign ends while the page is open', () => {
    const { container, img } = mount('home-billboard', { endsAt: NOW + 60_000 })
    expect(img()).not.toBeNull()
    act(() => vi.advanceTimersByTime(60_000))
    expect(container.innerHTML).toBe('')
  })
})
