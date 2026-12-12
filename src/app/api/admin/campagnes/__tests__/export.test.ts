// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const checkAdminApi = vi.fn()
vi.mock('@/lib/auth/check-admin', () => ({ checkAdminApi: () => checkAdminApi() }))
const readCampaignStats = vi.fn()
vi.mock('@/lib/campaigns/record', () => ({ readCampaignStats: (id: string) => readCampaignStats(id) }))

import { GET } from '../[id]/export/route'

const req = new Request('https://www.tomobile360.ma/api/admin/campagnes/icaur-lancement-dec2026/export')
const params = (id: string) => ({ params: { id } })

describe('GET /api/admin/campagnes/[id]/export', () => {
  beforeEach(() => {
    checkAdminApi.mockReset()
    readCampaignStats.mockReset()
  })

  it('refuses a non-admin', async () => {
    checkAdminApi.mockResolvedValue({ error: 'Accès non autorisé', status: 403 })
    const res = await GET(req, params('icaur-lancement-dec2026'))
    expect(res.status).toBe(403)
    checkAdminApi.mockResolvedValue({ error: 'Non authentifié', status: 401 })
    expect((await GET(req, params('icaur-lancement-dec2026'))).status).toBe(401)
    expect(readCampaignStats).not.toHaveBeenCalled()
  })

  it('exports the campaign for an admin', async () => {
    checkAdminApi.mockResolvedValue({ error: null, status: 200 })
    readCampaignStats.mockResolvedValue({
      data: [
        { campaign_id: 'icaur-lancement-dec2026', day: '2026-12-12', placement: 'model-sidebar', creative_id: '03T-300x250', impressions: 200, viewable: 150, clicks: 1 },
      ],
      error: null,
    })
    const res = await GET(req, params('icaur-lancement-dec2026'))
    expect(res.status).toBe(200)
    expect(readCampaignStats).toHaveBeenCalledWith('icaur-lancement-dec2026')
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="bilan-icaur-lancement-dec2026.csv"')
    const bytes = new Uint8Array(await res.arrayBuffer())
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]) // UTF-8 BOM for Excel
    const text = new TextDecoder().decode(bytes.slice(3))
    expect(text).toContain('12/12/2026;Fiche modèle — pavé;03T;300x250;200;150;75,00;1;0,50')
    expect(text.trim().split('\r\n').at(-1)).toBe('Total;;;;200;150;75,00;1;0,50')
  })

  it('answers 404 for an unknown campaign and 500 when the stats cannot be read', async () => {
    checkAdminApi.mockResolvedValue({ error: null, status: 200 })
    expect((await GET(req, params('inconnue'))).status).toBe(404)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    readCampaignStats.mockResolvedValue({ data: null, error: { code: 'PGRST205', message: 'missing' } })
    expect((await GET(req, params('icaur-lancement-dec2026'))).status).toBe(500)
    error.mockRestore()
  })
})
