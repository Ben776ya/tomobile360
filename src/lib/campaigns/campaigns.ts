import type { Campaign, Creative, CreativeFormat } from './types'

/**
 * File code per format. Banners live under /public/partenaires/<advertiser>/
 * as "<version>-<code>.jpg": no "ads", "banner" or "728x90" in the path, which
 * the common filter lists hide on sight even for a publisher's own, labelled
 * banners.
 */
const FILE_CODES: Record<CreativeFormat, string> = {
  '970x250': 'bb', // billboard
  '728x90': 'lb', // leaderboard
  '300x600': 'hp', // half page
  '300x250': 'mr', // medium rectangle
  '160x600': 'sk', // skyscraper
  '1456x720': 'hs', // hero slide
}

function creativesFor(
  folder: string,
  versions: readonly string[],
  formats: readonly CreativeFormat[],
  ext = 'jpg',
): Creative[] {
  return versions.flatMap((version) =>
    formats.map((format) => {
      const [width, height] = format.split('x').map(Number)
      return {
        id: `${version}-${format}`,
        version,
        format,
        src: `/partenaires/${folder}/${version.toLowerCase()}-${FILE_CODES[format]}.${ext}`,
        width,
        height,
      }
    }),
  )
}

/**
 * iCAUR launch, booked by Mediamatic (purchase order PO05832, email of
 * 2026-12-11). 30 days, two visuals (03T and V27) shown in equal rotation,
 * every banner opening the agency's tracking URL unchanged.
 *
 * To move the launch, change `startsAt` only: the end follows from
 * `durationDays`. Africa/Casablanca is UTC+1 for the whole run.
 */
export const ICAUR_LANCEMENT_DEC2026: Campaign = {
  id: 'icaur-lancement-dec2026',
  name: 'Lancement iCAUR',
  advertiser: 'iCAUR',
  agency: 'Mediamatic',
  orderRef: 'PO05832',
  enabled: true,
  startsAt: '2026-12-14T00:00:00+01:00',
  durationDays: 30,
  clickUrl:
    'https://icaur.ma/?utm_source=tomobile360&utm_medium=display&utm_campaign=icaur_lancement_dec2026',
  altText: 'iCAUR — Classic never fades. Découvrez la gamme iCAUR sur icaur.ma',
  versions: ['03T', 'V27'],
  creatives: [
    ...creativesFor('icaur', ['03T', 'V27'], ['970x250', '728x90', '300x600', '300x250', '160x600']),
    // Hero slides, V27 only (WebP, as the slider's photos), in slider order: the
    // desert visual (16/12) first, then the one delivered on 14/12.
    {
      id: 'V27-desert-1456x720',
      version: 'V27',
      variant: 'désert',
      format: '1456x720',
      src: '/partenaires/icaur/v27-desert-hs.webp',
      width: 1456,
      height: 720,
    },
    ...creativesFor('icaur', ['V27'], ['1456x720'], 'webp'),
  ],
  placements: [
    'home-hero',
    'home-billboard',
    'neuf-leaderboard',
    'neuf-skyscraper',
    'actu-leaderboard',
    'article-sidebar',
    'article-inline',
    'model-sidebar',
  ],
}

/** Every campaign the site knows, live or not. The first live one wins a placement. */
export const CAMPAIGNS: readonly Campaign[] = [ICAUR_LANCEMENT_DEC2026]
