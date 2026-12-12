import { redirect } from 'next/navigation'
import { Download, ExternalLink, Info } from 'lucide-react'
import { checkAdmin } from '@/lib/auth/check-admin'
import { CAMPAIGNS } from '@/lib/campaigns/campaigns'
import { PLACEMENTS } from '@/lib/campaigns/placements'
import { readCampaignStats } from '@/lib/campaigns/record'
import {
  addUp,
  ctr,
  formatFrDate,
  formatPercent,
  groupRows,
  viewRate,
  type Group,
  type GroupKey,
  type StatRow,
} from '@/lib/campaigns/report'
import {
  campaignDayNumber,
  campaignDays,
  campaignStatus,
  type CampaignStatus,
} from '@/lib/campaigns/schedule'
import type { Campaign } from '@/lib/campaigns/types'

export const dynamic = 'force-dynamic'

const STATUS: Record<CampaignStatus, { label: string; className: string }> = {
  upcoming: { label: 'À venir', className: 'bg-sky-500/15 text-sky-300 border-sky-400/30' },
  live: { label: 'En cours', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' },
  ended: { label: 'Terminée', className: 'bg-white/10 text-dark-200 border-white/20' },
  disabled: { label: 'Désactivée', className: 'bg-amber-500/15 text-amber-300 border-amber-400/30' },
}

const BREAKDOWNS: { by: GroupKey; title: string }[] = [
  { by: 'placement', title: 'Par emplacement' },
  { by: 'version', title: 'Par version' },
  { by: 'format', title: 'Par format' },
  { by: 'day', title: 'Par jour' },
]

const nf = new Intl.NumberFormat('fr-FR')

type StatsResult = { rows: StatRow[]; problem: null } | { rows: []; problem: 'migration' | 'error' }

async function loadStats(campaign: Campaign): Promise<StatsResult> {
  try {
    const { data, error } = await readCampaignStats(campaign.id)
    if (error) {
      // PGRST205 / 42P01: the table is not there yet.
      if (error.code === 'PGRST205' || error.code === '42P01') return { rows: [], problem: 'migration' }
      console.error('[campaigns] stats', error)
      return { rows: [], problem: 'error' }
    }
    return { rows: (data ?? []) as StatRow[], problem: null }
  } catch (e) {
    console.error('[campaigns] stats', e)
    return { rows: [], problem: 'error' }
  }
}

export default async function AdminCampaignsPage() {
  const { error } = await checkAdmin()
  if (error) redirect('/admin')

  const now = Date.now()
  const results = await Promise.all(CAMPAIGNS.map(async (c) => ({ campaign: c, stats: await loadStats(c) })))

  return (
    <>
      <div className="mb-8">
        <h1 className="text-3xl md:text-4xl font-bold text-white mb-2">Campagnes</h1>
        <p className="text-dark-200">
          Bannières des annonceurs : diffusion, impressions, clics et bilan à transmettre en fin de campagne.
        </p>
      </div>

      <div className="space-y-8">
        {results.map(({ campaign, stats }) => (
          <CampaignCard key={campaign.id} campaign={campaign} stats={stats} now={now} />
        ))}
      </div>

      <section className="mt-8 bg-dark-700 rounded-lg border border-white/10 p-6 text-sm text-dark-200 space-y-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <Info className="h-4 w-4 text-secondary" aria-hidden="true" />
          Mode de calcul
        </h2>
        <p>
          <strong className="text-white">Impression</strong> : la bannière s&apos;est affichée (image chargée) dans un
          emplacement visible à la taille de l&apos;écran. Comptée une fois par emplacement et par page vue.
        </p>
        <p>
          <strong className="text-white">Impression visible</strong> : norme IAB/MRC, au moins 50 % de la bannière à
          l&apos;écran (30 % pour le 970x250) pendant une seconde continue, onglet au premier plan.
        </p>
        <p>
          <strong className="text-white">Clic</strong> : un clic par emplacement et par page vue. Robots, aperçus de
          liens et navigateurs automatisés sont exclus. Journées en heure du Maroc.
        </p>
      </section>
    </>
  )
}

function CampaignCard({ campaign, stats, now }: { campaign: Campaign; stats: StatsResult; now: number }) {
  const status = campaignStatus(campaign, now)
  const days = campaignDays(campaign)
  const day = campaignDayNumber(campaign, now)
  const total = addUp(stats.rows)

  return (
    <article className="bg-dark-700 rounded-lg shadow-dark-card border border-white/10 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3 mb-1">
            <h2 className="text-xl font-bold text-white">{campaign.name}</h2>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS[status].className}`}>
              {STATUS[status].label}
              {status === 'live' ? ` · jour ${day}/${campaign.durationDays}` : ''}
            </span>
          </div>
          <p className="text-sm text-dark-200">
            {campaign.advertiser} · agence {campaign.agency} · bon de commande {campaign.orderRef}
          </p>
          <p className="text-sm text-dark-200">
            Du {formatFrDate(days.first)} au {formatFrDate(days.last)} inclus ({campaign.durationDays} jours) ·
            versions {campaign.versions.join(' et ')} en alternance
          </p>
          <a
            href={campaign.clickUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex max-w-full items-center gap-1 break-all text-xs text-secondary hover:underline"
          >
            {campaign.clickUrl}
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        </div>
        <a
          href={`/api/admin/campagnes/${encodeURIComponent(campaign.id)}/export`}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Exporter le bilan (CSV)
        </a>
      </header>

      {stats.problem === 'migration' && (
        <p className="mb-6 rounded-lg border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          Les compteurs ne sont pas encore en place : exécutez <code>migrations/campaign-stats.sql</code> dans
          l&apos;éditeur SQL de Supabase. Les bannières s&apos;affichent, mais rien n&apos;est compté tant que la table
          n&apos;existe pas.
        </p>
      )}
      {stats.problem === 'error' && (
        <p className="mb-6 rounded-lg border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
          Statistiques indisponibles pour le moment (voir les logs du serveur).
        </p>
      )}

      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Kpi label="Impressions" value={nf.format(total.impressions)} />
        <Kpi label="Impressions visibles" value={nf.format(total.viewable)} hint={formatPercent(viewRate(total), 1)} />
        <Kpi label="Clics" value={nf.format(total.clicks)} />
        <Kpi label="CTR" value={formatPercent(ctr(total))} />
      </dl>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {BREAKDOWNS.map(({ by, title }) => (
          <Breakdown key={by} title={title} groups={groupRows(campaign, stats.rows, by)} />
        ))}
      </div>

      <details className="mt-6 text-sm text-dark-200">
        <summary className="cursor-pointer font-medium text-white">Emplacements ({campaign.placements.length})</summary>
        <ul className="mt-2 space-y-1">
          {campaign.placements.map((p) => (
            <li key={p}>
              <span className="text-white">{PLACEMENTS[p].label}</span> — {PLACEMENTS[p].where} ·{' '}
              {PLACEMENTS[p].rules
                .filter((r) => r.format)
                .map((r) => (r.minWidth ? `${r.format} dès ${r.minWidth} px` : `${r.format}`))
                .join(', ')}
            </li>
          ))}
        </ul>
      </details>
    </article>
  )
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-dark-800/60 p-4">
      <dt className="text-xs text-dark-200">{label}</dt>
      <dd className="mt-1 text-2xl font-bold text-white tabular-nums">
        {value}
        {hint && hint !== '—' && <span className="ml-2 text-sm font-medium text-dark-200">{hint}</span>}
      </dd>
    </div>
  )
}

function Breakdown({ title, groups }: { title: string; groups: Group[] }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-white">{title}</h3>
      {groups.length === 0 ? (
        <p className="text-sm text-dark-300">Aucune donnée pour l&apos;instant.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-xs text-dark-200">
              <tr>
                <th className="px-3 py-2 font-medium" scope="col">&nbsp;</th>
                <th className="px-3 py-2 text-right font-medium" scope="col">Impr.</th>
                <th className="px-3 py-2 text-right font-medium" scope="col">Visibles</th>
                <th className="px-3 py-2 text-right font-medium" scope="col">Clics</th>
                <th className="px-3 py-2 text-right font-medium" scope="col">CTR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-white tabular-nums">
              {groups.map((g) => (
                <tr key={g.key}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">{g.label}</th>
                  <td className="px-3 py-2 text-right">{nf.format(g.impressions)}</td>
                  <td className="px-3 py-2 text-right">{nf.format(g.viewable)}</td>
                  <td className="px-3 py-2 text-right">{nf.format(g.clicks)}</td>
                  <td className="px-3 py-2 text-right">{formatPercent(ctr(g))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
