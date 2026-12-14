import { NextResponse } from 'next/server'
import { checkAdminApi } from '@/lib/auth/check-admin'
import { CAMPAIGNS } from '@/lib/campaigns/campaigns'
import { readCampaignStats } from '@/lib/campaigns/record'
import { buildCsv, csvFileName, type StatRow } from '@/lib/campaigns/report'

export const dynamic = 'force-dynamic'

/** End-of-campaign delivery report (impressions, viewable, clicks, CTR) as CSV. Admins only. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await checkAdminApi()
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const campaign = CAMPAIGNS.find((c) => c.id === params.id)
  if (!campaign) return NextResponse.json({ error: 'Campagne inconnue' }, { status: 404 })

  const { data, error } = await readCampaignStats(campaign.id)
  if (error) {
    console.error('[campaigns] export failed', error)
    return NextResponse.json({ error: 'Statistiques indisponibles' }, { status: 500 })
  }

  const csv = buildCsv(campaign, (data ?? []) as StatRow[])
  return new Response('﻿' + csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${csvFileName(campaign)}"`,
      'cache-control': 'no-store',
    },
  })
}
