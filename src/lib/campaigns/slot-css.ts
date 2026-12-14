import type { SlotRule } from './placements'
import type { CreativeFormat, PlacementId } from './types'

function dims(format: CreativeFormat): [number, number] {
  const [w, h] = format.split('x').map(Number)
  return [w, h]
}

/**
 * CSS that reserves the banner's exact box at every breakpoint before the
 * image arrives (no layout shift), and hides the whole slot, label included,
 * where the placement shows nothing.
 */
export function slotCss(slot: { placement: PlacementId; rules: readonly SlotRule[] }): string {
  const sel = `[data-campaign-slot="${slot.placement}"]`
  const ascending = [...slot.rules].sort((a, b) => a.minWidth - b.minWidth)
  return ascending
    .map((rule) => {
      const body = rule.format
        ? (() => {
            const [w, h] = dims(rule.format)
            return `${sel}{display:block}${sel} [data-slot-frame]{width:${w}px}${sel} [data-slot-box]{aspect-ratio:${w}/${h}}`
          })()
        : `${sel}{display:none}`
      return rule.minWidth === 0 ? body : `@media (min-width:${rule.minWidth}px){${body}}`
    })
    .join('')
}
