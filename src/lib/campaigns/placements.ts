import type { CreativeFormat, PlacementId } from './types'

/**
 * One rule per breakpoint: from `minWidth` (CSS px, same scale as Tailwind's
 * md = 768 and lg = 1024) the placement shows `format`, or nothing when
 * `format` is null. Rules are listed widest first and the last one starts at 0.
 */
export interface SlotRule {
  minWidth: number
  format: CreativeFormat | null
}

export interface Placement {
  id: PlacementId
  /** Name used in the admin and in the report sent to the advertiser. */
  label: string
  /** Where it sits, for the admin and the handoff notes. */
  where: string
  rules: readonly SlotRule[]
}

export const PLACEMENTS: Record<PlacementId, Placement> = {
  // A slide of the home hero's slider (HeroSlider), not a CampaignSlot. Shown at
  // every width, but counted only from lg: below, the search panel covers the slider.
  'home-hero': {
    id: 'home-hero',
    label: "Page d'accueil — slider (hero)",
    where: "Page d'accueil, première diapositive du slider en tête de page (comptée sur ordinateur, où le slider est visible à côté du moteur de recherche)",
    rules: [
      { minWidth: 1024, format: '1456x720' },
      { minWidth: 0, format: null },
    ],
  },
  'home-billboard': {
    id: 'home-billboard',
    label: "Page d'accueil — billboard",
    where: "Page d'accueil, sous le bandeau des rubriques et des marques",
    rules: [
      { minWidth: 1024, format: '970x250' },
      { minWidth: 768, format: '728x90' },
      { minWidth: 0, format: '300x250' },
    ],
  },
  'neuf-leaderboard': {
    id: 'neuf-leaderboard',
    label: 'Voitures neuves — leaderboard',
    where: 'Catalogue des voitures neuves (/neuf), au-dessus de la liste',
    rules: [
      { minWidth: 768, format: '728x90' },
      { minWidth: 0, format: '300x250' },
    ],
  },
  // The catalogue's filter column is 224–280 px wide from lg: the skyscraper's natural home.
  'neuf-skyscraper': {
    id: 'neuf-skyscraper',
    label: 'Voitures neuves — skyscraper (colonne des filtres)',
    where: 'Catalogue des voitures neuves (/neuf), colonne de gauche sous les filtres, accompagne la lecture de la liste (ordinateur)',
    rules: [
      { minWidth: 1024, format: '160x600' },
      { minWidth: 0, format: null },
    ],
  },
  'actu-leaderboard': {
    id: 'actu-leaderboard',
    label: 'Actualités — leaderboard',
    where: 'Liste des actualités (/actu), sous l’en-tête',
    rules: [
      { minWidth: 768, format: '728x90' },
      { minWidth: 0, format: '300x250' },
    ],
  },
  'article-sidebar': {
    id: 'article-sidebar',
    label: 'Article — grand angle (colonne)',
    where: 'Pages article, colonne de droite, accompagne la lecture',
    rules: [
      { minWidth: 1024, format: '300x600' },
      { minWidth: 0, format: null },
    ],
  },
  'article-inline': {
    id: 'article-inline',
    label: 'Article — pavé dans l’article',
    where: 'Pages article sur mobile et tablette, à la fin du texte',
    rules: [
      { minWidth: 1024, format: null },
      { minWidth: 0, format: '300x250' },
    ],
  },
  'model-sidebar': {
    id: 'model-sidebar',
    label: 'Fiche modèle — pavé',
    where: 'Fiches modèles voitures neuves, sous le bloc « Intéressé par ce modèle ? »',
    rules: [{ minWidth: 0, format: '300x250' }],
  },
}

/** The format a placement shows at a viewport, given a min-width media-query test. */
export function formatForViewport(
  rules: readonly SlotRule[],
  matchesMinWidth: (px: number) => boolean,
): CreativeFormat | null {
  for (const rule of rules) {
    if (rule.minWidth === 0 || matchesMinWidth(rule.minWidth)) return rule.format
  }
  return null
}

/** Every format a placement can show, at any width. */
export function formatsShown(rules: readonly SlotRule[]): CreativeFormat[] {
  const out: CreativeFormat[] = []
  for (const r of rules) if (r.format && !out.includes(r.format)) out.push(r.format)
  return out
}
