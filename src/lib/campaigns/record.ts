import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import type { CampaignEventRow } from './ingest'

let client: SupabaseClient<Database> | null = null

function serviceClient(): SupabaseClient<Database> {
  if (client) return client
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set')
  client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return client
}

/**
 * Adds one event to the day's counters (migrations/campaign-stats.sql). The
 * function is executable by the service role only, so the counters can only
 * move through /api/partenaires and its checks.
 */
export async function recordCampaignEvent(row: CampaignEventRow): Promise<void> {
  const { error } = await serviceClient().rpc('record_campaign_event', {
    p_campaign: row.campaign,
    p_day: row.day,
    p_placement: row.placement,
    p_creative: row.creative,
    p_kind: row.kind,
  })
  if (error) throw new Error(`${error.code ?? 'rpc'}: ${error.message}`)
}

/** Reads every counter row of a campaign (admin report). */
export async function readCampaignStats(campaignId: string) {
  return serviceClient()
    .from('campaign_stats_daily')
    .select('campaign_id, day, placement, creative_id, impressions, viewable, clicks')
    .eq('campaign_id', campaignId)
    .order('day', { ascending: true })
}
