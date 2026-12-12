import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const checkAdmin = vi.fn()
vi.mock('@/lib/auth/check-admin', () => ({ checkAdmin: () => checkAdmin() }))
const readCampaignStats = vi.fn()
vi.mock('@/lib/campaigns/record', () => ({ readCampaignStats: (id: string) => readCampaignStats(id) }))
const redirect = vi.fn((to: string): never => {
  throw new Error(`NEXT_REDIRECT ${to}`)
})
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) }))

import AdminCampaignsPage from '../page'

async function html() {
  return renderToStaticMarkup(await AdminCampaignsPage())
}

describe('/admin/campagnes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-20T10:00:00+01:00'))
    checkAdmin.mockResolvedValue({ error: null, user: { id: 'a' } })
    readCampaignStats.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('shows the campaign, its status, totals and the export link', async () => {
    readCampaignStats.mockResolvedValue({
      data: [
        { campaign_id: 'icaur-lancement-dec2026', day: '2026-12-12', placement: 'home-billboard', creative_id: '03T-970x250', impressions: 12000, viewable: 8000, clicks: 36 },
        { campaign_id: 'icaur-lancement-dec2026', day: '2026-12-13', placement: 'model-sidebar', creative_id: 'V27-300x250', impressions: 3000, viewable: 2100, clicks: 9 },
      ],
      error: null,
    })
    const out = await html()
    expect(out).toContain('Lancement iCAUR')
    expect(out).toContain('En cours · jour 9/30')
    expect(out).toContain('PO05832')
    expect(out).toContain('Du 12/12/2026 au 10/01/2027 inclus (30 jours)')
    expect(out).toContain('/api/admin/campagnes/icaur-lancement-dec2026/export')
    expect(out).toContain('15 000') // impressions, fr-FR grouping
    expect(out).toContain('0,30 %') // CTR 45 / 15 000
    expect(out).toContain("Page d&#x27;accueil — billboard")
    expect(out).not.toContain('migrations/campaign-stats.sql')
  })

  it('says the migration is missing instead of failing', async () => {
    readCampaignStats.mockResolvedValue({ data: null, error: { code: 'PGRST205', message: 'not found' } })
    const out = await html()
    expect(out).toContain('migrations/campaign-stats.sql')
    expect(out).toContain('Aucune donnée')
  })

  it('sends a non-admin back to the dashboard', async () => {
    checkAdmin.mockResolvedValue({ error: 'Accès non autorisé', user: null })
    await expect(AdminCampaignsPage()).rejects.toThrow('NEXT_REDIRECT')
    expect(redirect).toHaveBeenCalledWith('/admin')
    expect(readCampaignStats).not.toHaveBeenCalled()
  })
})
