'use client'

import { useState, useEffect, useRef, useCallback, type MouseEvent } from 'react'
import Image from 'next/image'
import { sendCampaignEvent } from '@/lib/campaigns/beacon'
import { trackEvent } from '@/lib/analytics/gtag'
import type { LiveSlot } from '@/lib/campaigns/select'
import type { CampaignEventKind, Creative } from '@/lib/campaigns/types'

export interface HeroSlide {
  src: string
  alt: string
}

interface HeroSliderProps {
  images: HeroSlide[]
  /** Autoplay interval in milliseconds. */
  intervalMs?: number
  /**
   * The live campaign on the `home-hero` placement, if any: its hero visuals
   * are the first slides, linked to the advertiser.
   */
  campaign?: LiveSlot | null
}

type Slide = HeroSlide & { creative?: Creative }

const FADE_MS = 700
const VIEWABLE_MS = 1000
// setTimeout fires immediately beyond ~24.8 days, so long waits are not scheduled.
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * Full-bleed crossfade slideshow for the homepage hero background. Images are
 * stacked (absolute inset-0) and toggle opacity, so the search panel layered on
 * top stays rock-steady while the photo behind it changes. Autoplays (paused on
 * hover and for users who prefer reduced motion) with clickable dots.
 *
 * With a campaign, its hero visuals are the first slides, in the campaign's
 * order and in the server render like the photos. While one shows, the area
 * right of the search panel links to the advertiser (labelled "Publicité").
 * Counted only where the placement shows a format (from lg; below, the panel
 * covers the slider), once each per visual and page view: an impression when
 * the slide shows with its image loaded, a viewable impression after one second
 * half on screen in a visible tab, and one click.
 */
export function HeroSlider({ images, intervalMs = 5000, campaign = null }: HeroSliderProps) {
  const [adEnded, setAdEnded] = useState(false)
  const ads = campaign && !adEnded ? campaign.creatives : []
  const showAd = campaign !== null && ads.length > 0
  const slides: Slide[] = [
    ...ads.map((creative) => ({ src: creative.src, alt: campaign?.altText ?? '', creative })),
    ...images,
  ]

  const [current, setCurrent] = useState(0)
  const [isHovered, setIsHovered] = useState(false)
  const [loaded, setLoaded] = useState<Record<string, boolean>>({})
  const [settledId, setSettledId] = useState<string | null>(null)
  const linkRef = useRef<HTMLAnchorElement>(null)
  const counted = useRef<Record<string, { impression?: boolean; viewable?: boolean; click?: boolean }>>({})
  const currentAd = slides[current]?.creative ?? null
  const currentAdId = currentAd?.id ?? null
  const adLoaded = currentAdId !== null && !!loaded[currentAdId]

  useEffect(() => {
    if (slides.length <= 1 || isHovered) return

    // Respect users who opt out of motion — no autoplay for them.
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReducedMotion) return

    const timer = setInterval(() => {
      setCurrent((prev) => (prev + 1) % slides.length)
    }, intervalMs)
    return () => clearInterval(timer)
  }, [slides.length, isHovered, intervalMs])

  // A page cached across the campaign's end drops the slides.
  useEffect(() => {
    if (!campaign) return
    const msLeft = campaign.endsAt - Date.now()
    if (msLeft <= 0) {
      setAdEnded(true)
      setCurrent(0)
      return
    }
    if (msLeft > MAX_TIMEOUT_MS) return
    const timer = window.setTimeout(() => {
      setAdEnded(true)
      setCurrent(0)
    }, msLeft)
    return () => window.clearTimeout(timer)
  }, [campaign])

  const countedFor = (id: string) => (counted.current[id] ??= {})
  const send = useCallback(
    (creative: Creative, kind: CampaignEventKind) => {
      if (campaign) sendCampaignEvent({ c: campaign.campaignId, p: campaign.placement, v: creative.id, k: kind })
    },
    [campaign],
  )
  // Counted where the placement shows its format (from lg), not where the panel hides the slider.
  const counts = useCallback(
    (creative: Creative) => {
      const rule = campaign?.rules.find((r) => r.format === creative.format)
      return !!rule && window.matchMedia(`(min-width: ${rule.minWidth}px)`).matches
    },
    [campaign],
  )

  useEffect(() => {
    if (!currentAd || !adLoaded || countedFor(currentAd.id).impression || !counts(currentAd)) return
    countedFor(currentAd.id).impression = true
    send(currentAd, 'impression')
    // currentAd follows currentAdId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentAdId, adLoaded, counts, send])

  // Viewability is measured once the slide has fully faded in.
  useEffect(() => {
    setSettledId(null)
    if (!currentAdId) return
    const timer = setTimeout(() => setSettledId(currentAdId), FADE_MS)
    return () => clearTimeout(timer)
  }, [currentAdId])

  useEffect(() => {
    const el = linkRef.current
    const ad = currentAd
    if (!ad || settledId !== ad.id || !adLoaded || !el || countedFor(ad.id).viewable || !counts(ad)) return
    if (typeof IntersectionObserver === 'undefined') return
    let inView = false
    let timer: number | undefined
    const stop = () => {
      if (timer !== undefined) window.clearTimeout(timer)
      timer = undefined
    }
    const evaluate = () => {
      if (inView && document.visibilityState === 'visible') {
        if (timer === undefined) {
          timer = window.setTimeout(() => {
            timer = undefined
            if (countedFor(ad.id).viewable) return
            countedFor(ad.id).viewable = true
            send(ad, 'viewable')
            cleanup()
          }, VIEWABLE_MS)
        }
      } else {
        stop()
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1]
        inView = entry.isIntersecting && entry.intersectionRatio >= 0.495
        evaluate()
      },
      { threshold: [0, 0.5] },
    )
    function cleanup() {
      stop()
      observer.disconnect()
      document.removeEventListener('visibilitychange', evaluate)
    }
    observer.observe(el)
    document.addEventListener('visibilitychange', evaluate)
    return cleanup
    // currentAd follows currentAdId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentAdId, settledId, adLoaded, counts, send])

  const onAdClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // auxclick also fires for the right button; only the middle one opens the link.
    if (e.type === 'auxclick' && e.button !== 1) return
    if (!campaign || !currentAd || countedFor(currentAd.id).click || !counts(currentAd)) return
    countedFor(currentAd.id).click = true
    send(currentAd, 'click')
    trackEvent('campaign_click', { campaign: campaign.campaignId, placement: campaign.placement, creative: currentAd.id })
  }

  if (slides.length === 0) return null

  const dotLabel = (slide: Slide, i: number) => {
    if (slide.creative) return ads.length > 1 ? `Voir la publicité ${i + 1}` : 'Voir la publicité'
    return `Voir l'image ${i - ads.length + 1}`
  }

  return (
    <div
      // No z-index here so the wrapper doesn't create a stacking context: the
      // images paint at the bottom (below the z-[1] gradient / z-10 panel) while
      // the z-20 dots can still rise above the panel.
      className="absolute inset-0"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {slides.map((image, i) => {
        const id = image.creative?.id
        return (
          <Image
            key={image.src}
            src={image.src}
            alt={image.alt}
            fill
            // Bias the crop right-of-center so narrow screens still favour the car.
            className={`object-cover object-[70%_center] transition-opacity duration-700 ease-in-out ${
              i === current ? 'opacity-100' : 'opacity-0'
            }`}
            priority={i === 0}
            sizes="100vw"
            onLoad={id ? () => setLoaded((prev) => (prev[id] ? prev : { ...prev, [id]: true })) : undefined}
          />
        )
      })}

      {showAd && (
        // The advertiser's link: the slide's visible area right of the search panel
        // (z-[15]: above the full-width content row at z-10, below the dots at z-20).
        // The spacer mirrors the panel's box so the link never covers it.
        <div
          data-campaign-slot={campaign.placement}
          className={`pointer-events-none absolute inset-0 z-[15] hidden transition-opacity duration-700 ease-in-out lg:block ${
            currentAd ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="container mx-auto flex h-full px-4 lg:px-8">
            <div className="w-full max-w-xl shrink-0 lg:-ml-12" />
            <a
              ref={linkRef}
              href={campaign.clickUrl}
              target="_blank"
              rel="sponsored noopener"
              tabIndex={currentAd ? undefined : -1}
              aria-hidden={!currentAd}
              onClick={onAdClick}
              onAuxClick={onAdClick}
              data-creative={currentAd?.id ?? ads[0].id}
              className={`relative ml-8 block min-w-0 flex-1 ${currentAd ? 'pointer-events-auto' : ''}`}
            >
              <span className="absolute right-0 top-4 rounded bg-black/45 px-1.5 py-0.5 text-[11px] leading-4 text-white/90">
                Publicité
              </span>
              <span className="sr-only">{campaign.altText} (nouvel onglet)</span>
            </a>
          </div>
        </div>
      )}

      {slides.length > 1 && (
        <div className="absolute bottom-4 right-1/4 z-20 flex items-center gap-2">
          {slides.map((slide, i) => (
            <button
              key={slide.src}
              type="button"
              onClick={() => setCurrent(i)}
              aria-label={dotLabel(slide, i)}
              aria-current={i === current}
              className={`h-2 rounded-full transition-all duration-300 ${
                i === current ? 'w-6 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
