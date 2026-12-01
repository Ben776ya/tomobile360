/**
 * Text highlight colours, stored in article Markdown as
 *
 *   <mark data-color="#fef08a">texte surligné</mark>
 *
 * Shared by the admin editor and the public renderer so both accept exactly
 * the same colours. Only `#rrggbb` is ever stored or rendered: the colour is
 * applied through a React style from this validated value, never from raw
 * HTML, so a stored attribute cannot inject CSS. Pure — no I/O.
 */

export type HighlightSwatch = { color: string; label: string }

/** Light tones that keep dark body text readable. The first is the default. */
export const HIGHLIGHT_PALETTE: readonly HighlightSwatch[] = [
  { color: '#fef08a', label: 'Jaune' },
  { color: '#bbf7d0', label: 'Vert' },
  { color: '#bfdbfe', label: 'Bleu' },
  { color: '#fbcfe8', label: 'Rose' },
  { color: '#fed7aa', label: 'Orange' },
  { color: '#ddd6fe', label: 'Violet' },
]

export const DEFAULT_HIGHLIGHT_COLOR = HIGHLIGHT_PALETTE[0].color

/**
 * A colour as lowercase `#rrggbb`, or null when it is not one. Accepts the
 * forms a browser or a paste may give: `#rgb`, `#rrggbb`, `rgb(r, g, b)`.
 */
export function normalizeHighlightColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`
  // rgb(r, g, b) or an opaque rgba(r, g, b, 1)
  const fn = v.match(/^rgba?\(([^()]*)\)$/)
  if (fn) {
    const parts = fn[1].split(',').map((p) => p.trim())
    const opaque = parts.length === 3 || (parts.length === 4 && Number(parts[3]) === 1)
    const rgb = parts.slice(0, 3)
    if (opaque && rgb.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) {
      return `#${rgb.map((p) => Number(p).toString(16).padStart(2, '0')).join('')}`
    }
  }
  return null
}

/** Relative luminance (WCAG) of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Text colour over a highlight: white on a dark colour, the surrounding text
 * colour otherwise. Picks whichever of white or near-black contrasts more.
 */
export function highlightTextColor(hex: string): string {
  const l = luminance(hex)
  const onWhite = 1.05 / (l + 0.05)
  const onDark = (l + 0.05) / 0.05 // body text is near-black (gray-900 ≈ luminance 0)
  return onWhite > onDark ? '#ffffff' : 'inherit'
}

/** Inline style for a stored highlight colour (null → the default colour). */
export function highlightStyle(value: unknown): { backgroundColor: string; color: string } {
  const color = normalizeHighlightColor(value) ?? DEFAULT_HIGHLIGHT_COLOR
  return { backgroundColor: color, color: highlightTextColor(color) }
}
