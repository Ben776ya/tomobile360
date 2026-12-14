import { getLiveSlot } from '@/lib/campaigns/select'
import type { PlacementId } from '@/lib/campaigns/types'
import { CampaignSlotClient } from './CampaignSlotClient'

/**
 * A banner placement. Renders nothing unless a live campaign runs on it, so
 * pages can keep their slots between campaigns. `className` is for spacing
 * only: the slot's display is driven per breakpoint by the placement.
 *
 * Decided at render time; pages are regenerated every 30–60 s (ISR), and the
 * browser also hides the slot past the campaign's end.
 */
export function CampaignSlot({ placement, className }: { placement: PlacementId; className?: string }) {
  const slot = getLiveSlot(placement)
  if (!slot) return null
  return <CampaignSlotClient slot={slot} className={className} />
}
