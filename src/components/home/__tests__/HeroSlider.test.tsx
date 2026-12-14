import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  default: ({ fill: _fill, priority: _priority, ...props }: Record<string, unknown>) => <img {...props} />,
}))
const sent: Array<{ c: string; p: string; v: string; k: string }> = []
vi.mock('@/lib/campaigns/beacon', () => ({
  sendCampaignEvent: (e: { c: string; p: string; v: string; k: string }) => sent.push(e),
}))
const gtag = vi.fn()
vi.mock('@/lib/analytics/gtag', () => ({ trackEvent: (...a: unknown[]) => gtag(...a) }))

import { HeroSlider, type HeroSlide } from '../HeroSlider'
import { getLiveSlot, type LiveSlot } from '@/lib/campaigns/select'

const CLIENT_URL =
  'https://icaur.ma/?utm_source=tomobile360&utm_medium=display&utm_campaign=icaur_lancement_dec2026'
const NOW = new Date('2026-12-20T10:00:00+01:00').getTime()
const AD_SRC = '/partenaires/icaur/v27-hs.webp'
const IMAGES: HeroSlide[] = [
  { src: '/hero/a.webp', alt: 'A' },
  { src: '/hero/b.webp', alt: 'B' },
]

let viewportWidth = 1440
function installMatchMedia() {
  window.matchMedia = ((query: string) => {
    const px = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0)
    return {
      matches: query.includes('prefers-reduced-motion') ? false : viewportWidth >= px,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    } as unknown as MediaQueryList
  }) as typeof window.matchMedia
}
let observerCallback: ((entries: Array<{ isIntersecting: boolean; intersectionRatio: number }>) => void) | null = null
class FakeIntersectionObserver {
  constructor(cb: typeof observerCallback) {
    observerCallback = cb
  }
  observe() {}
  unobserve() {}
  disconnect() {
    observerCallback = null
  }
}
const showRatio = (ratio: number) =>
  act(() => observerCallback?.([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]))
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))

function heroSlot(overrides: Partial<LiveSlot> = {}): LiveSlot {
  const slot = getLiveSlot('home-hero', NOW)
  if (!slot) throw new Error('no live slot for home-hero')
  return { ...slot, ...overrides }
}

function mount(campaign: LiveSlot | null = heroSlot()) {
  const view = render(<HeroSlider images={IMAGES} campaign={campaign} />)
  const q = (sel: string) => view.container.querySelector(sel) as HTMLElement | null
  const slide = (src: string) => q(`img[src="${src}"]`)
  const link = () => q('[data-campaign-slot] a')
  const shown = (src: string) => !!slide(src)?.className.includes('opacity-100')
  const loadAd = () => act(() => fireEvent.load(slide(AD_SRC)!))
  return { ...view, slide, link, shown, loadAd }
}
const kinds = () => sent.map((e) => `${e.k}:${e.v}`)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  sent.length = 0
  gtag.mockReset()
  viewportWidth = 1440
  installMatchMedia()
  observerCallback = null
  ;(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeIntersectionObserver
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('HeroSlider with the iCAUR hero visual', () => {
  it('serves the delivered visual as the first slide, linked to the exact client URL, labelled', () => {
    const html = renderToString(<HeroSlider images={IMAGES} campaign={heroSlot()} />)
    expect(html.indexOf(AD_SRC)).toBeGreaterThan(-1)
    expect(html.indexOf(AD_SRC)).toBeLessThan(html.indexOf('/hero/a.webp'))
    const { link, shown, getByText } = mount()
    expect(shown(AD_SRC)).toBe(true)
    expect(link()!.getAttribute('href')).toBe(CLIENT_URL)
    expect(link()!.getAttribute('target')).toBe('_blank')
    expect(link()!.getAttribute('rel')!.split(' ').sort()).toEqual(['noopener', 'sponsored'])
    expect(getByText('Publicité')).toBeInTheDocument()
  })

  it('rotates with the photos, the link only active while the slide shows', () => {
    const { link, shown } = mount()
    expect(link()!.className).toContain('pointer-events-auto')
    advance(5000)
    expect(shown('/hero/a.webp')).toBe(true)
    expect(link()!.className).not.toContain('pointer-events-auto')
    expect(link()!.getAttribute('tabindex')).toBe('-1')
    advance(5000)
    advance(5000)
    expect(shown(AD_SRC)).toBe(true)
  })

  it('counts one impression once the visual has loaded, one viewable after the fade and a second on screen, one click', () => {
    const { link, loadAd } = mount()
    expect(sent).toEqual([])
    loadAd()
    expect(kinds()).toEqual(['impression:V27-1456x720'])
    advance(700)
    showRatio(0.6)
    advance(999)
    expect(kinds()).toHaveLength(1)
    advance(1)
    expect(kinds()).toEqual(['impression:V27-1456x720', 'viewable:V27-1456x720'])
    fireEvent.click(link()!)
    fireEvent.click(link()!)
    expect(kinds()).toEqual(['impression:V27-1456x720', 'viewable:V27-1456x720', 'click:V27-1456x720'])
    expect(gtag).toHaveBeenCalledWith('campaign_click', { campaign: 'icaur-lancement-dec2026', placement: 'home-hero', creative: 'V27-1456x720' })
    for (let i = 0; i < 3; i++) advance(5000) // a second pass: nothing counted twice
    loadAd()
    expect(kinds()).toHaveLength(3)
  })

  it('does not count a viewable impression below half on screen or once the slide has gone', () => {
    const { loadAd } = mount()
    loadAd()
    advance(700)
    showRatio(0.4)
    advance(3600) // 4.3 s: still under half
    showRatio(1)
    advance(700) // 5 s: the slide leaves before its second is up
    advance(1000)
    expect(kinds()).toEqual(['impression:V27-1456x720'])
  })

  it('counts nothing below 1024 px, where the search panel covers the slider', () => {
    viewportWidth = 820
    const { loadAd, shown } = mount()
    expect(shown(AD_SRC)).toBe(true)
    loadAd()
    advance(3000)
    expect(sent).toEqual([])
  })

  it('drops the slide once the campaign has ended', () => {
    const { slide, link, shown } = mount(heroSlot({ endsAt: NOW - 1 }))
    expect(slide(AD_SRC)).toBeNull()
    expect(link()).toBeNull()
    expect(shown('/hero/a.webp')).toBe(true)
  })

  it('without a campaign, is the photo slideshow as before', () => {
    const { slide, shown, getByLabelText } = mount(null)
    expect(slide(AD_SRC)).toBeNull()
    expect(shown('/hero/a.webp')).toBe(true)
    expect(getByLabelText("Voir l'image 2")).toBeInTheDocument()
  })
})
