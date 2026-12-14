'use client'

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { formatForViewport } from '@/lib/campaigns/placements'
import { slotCss } from '@/lib/campaigns/slot-css'
import { sendCampaignEvent } from '@/lib/campaigns/beacon'
import { trackEvent } from '@/lib/analytics/gtag'
import type { LiveSlot } from '@/lib/campaigns/select'
import type { CampaignEventKind, Creative } from '@/lib/campaigns/types'

/**
 * IAB/MRC display viewability: at least 50 % of the banner's pixels on
 * screen for one continuous second, or 30 % for banners of 242 500 px and
 * more (970x250 is exactly that size).
 */
const LARGE_BANNER_PIXELS = 242_500
export const VIEWABLE_MS = 1000

export function viewabilityThreshold(width: number, height: number): number {
  return width * height >= LARGE_BANNER_PIXELS ? 0.3 : 0.5
}

function minWidthQuery(px: number) {
  return `(min-width: ${px}px)`
}

function onMediaChange(query: MediaQueryList, listener: () => void): () => void {
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', listener)
    return () => query.removeEventListener('change', listener)
  }
  // Safari < 14
  query.addListener(listener)
  return () => query.removeListener(listener)
}

// setTimeout fires immediately beyond ~24.8 days, so long waits are not scheduled.
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * Fills a placement in the browser: picks the format for the viewport and one
 * of the campaign's versions at random (an even rotation across page views;
 * done here because pages are cached for every visitor), then counts, at most
 * once each per page view: an impression when the banner has loaded, a
 * viewable impression (see above) while the tab is visible, and one click.
 *
 * The server render already holds the label and the banner's reserved box,
 * so nothing moves when the image arrives.
 */
export function CampaignSlotClient({ slot, className }: { slot: LiveSlot; className?: string }) {
  const [ended, setEnded] = useState(false)
  const [creative, setCreative] = useState<Creative | null>(null)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const versionRef = useRef<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const counted = useRef({ impression: new Set<string>(), viewable: new Set<string>(), click: false })

  const send = useCallback(
    (kind: CampaignEventKind, creativeId: string) => {
      sendCampaignEvent({ c: slot.campaignId, p: slot.placement, v: creativeId, k: kind })
    },
    [slot.campaignId, slot.placement],
  )

  // Choose the creative, follow breakpoint changes, hide at the end.
  useEffect(() => {
    if (Date.now() >= slot.endsAt) {
      setEnded(true)
      return
    }
    const choose = () => {
      const format = formatForViewport(slot.rules, (px) => window.matchMedia(minWidthQuery(px)).matches)
      const candidates = format ? slot.creatives.filter((c) => c.format === format) : []
      if (candidates.length === 0) {
        setCreative(null)
        return
      }
      // Keep the visitor's version when only the format changes (rotation, resize).
      const next =
        candidates.find((c) => c.version === versionRef.current) ??
        candidates[Math.floor(Math.random() * candidates.length)]
      versionRef.current = next.version
      setCreative(next)
    }
    choose()
    const unsubscribe = slot.rules
      .filter((r) => r.minWidth > 0)
      .map((r) => onMediaChange(window.matchMedia(minWidthQuery(r.minWidth)), choose))
    const msLeft = slot.endsAt - Date.now()
    const endTimer = msLeft <= MAX_TIMEOUT_MS ? window.setTimeout(() => setEnded(true), msLeft) : undefined
    return () => {
      unsubscribe.forEach((off) => off())
      if (endTimer !== undefined) window.clearTimeout(endTimer)
    }
  }, [slot])

  // Viewable impression, once the banner has rendered.
  useEffect(() => {
    const box = boxRef.current
    if (!creative || loadedId !== creative.id || !box) return
    if (counted.current.viewable.has(creative.id)) return
    if (typeof IntersectionObserver === 'undefined') return

    const id = creative.id
    const threshold = viewabilityThreshold(creative.width, creative.height)
    let inView = false
    let timer: number | undefined
    const stopTimer = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer)
        timer = undefined
      }
    }
    const evaluate = () => {
      if (inView && document.visibilityState === 'visible') {
        if (timer === undefined) {
          timer = window.setTimeout(() => {
            timer = undefined
            if (counted.current.viewable.has(id)) return
            counted.current.viewable.add(id)
            send('viewable', id)
            cleanup()
          }, VIEWABLE_MS)
        }
      } else {
        stopTimer()
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1]
        // Small tolerance: browsers report 0.4999… for exactly half.
        inView = entry.isIntersecting && entry.intersectionRatio >= threshold - 0.005
        evaluate()
      },
      { threshold: [0, threshold] },
    )
    function cleanup() {
      stopTimer()
      observer.disconnect()
      document.removeEventListener('visibilitychange', evaluate)
    }
    observer.observe(box)
    document.addEventListener('visibilitychange', evaluate)
    return cleanup
  }, [creative, loadedId, send])

  const onLoad = useCallback(() => {
    if (!creative) return
    setLoadedId(creative.id)
    if (counted.current.impression.has(creative.id)) return
    counted.current.impression.add(creative.id)
    send('impression', creative.id)
  }, [creative, send])

  const onClick = useCallback(
    (e: MouseEvent<HTMLAnchorElement>) => {
      // auxclick also fires for the right button; only the middle one opens the link.
      if (e.type === 'auxclick' && e.button !== 1) return
      if (!creative || counted.current.click) return
      counted.current.click = true
      send('click', creative.id)
      trackEvent('campaign_click', {
        campaign: slot.campaignId,
        placement: slot.placement,
        creative: creative.id,
      })
    },
    [creative, send, slot.campaignId, slot.placement],
  )

  if (ended) return null

  return (
    <div data-campaign-slot={slot.placement} className={className}>
      <style dangerouslySetInnerHTML={{ __html: slotCss(slot) }} />
      <div data-slot-frame className="mx-auto max-w-full">
        <p className="mb-1 text-[11px] leading-4 text-gray-500">Publicité</p>
        <div ref={boxRef} data-slot-box className="relative w-full overflow-hidden bg-gray-100">
          {creative && (
            <a
              href={slot.clickUrl}
              target="_blank"
              rel="sponsored noopener"
              onClick={onClick}
              onAuxClick={onClick}
              data-creative={creative.id}
              className="block h-full w-full"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- the agency's file, served as delivered (no resizing or re-encoding) */}
              <img
                key={creative.id}
                src={creative.src}
                width={creative.width}
                height={creative.height}
                alt={slot.altText}
                loading="lazy"
                decoding="async"
                onLoad={onLoad}
                className="block h-full w-full"
              />
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
          )}
        </div>
      </div>
    </div>
  )
}
