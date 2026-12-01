import { describe, expect, it } from 'vitest'
import { buildImageMarkdown, buildImageTitle, normalizeImageWidth, parseImageMeta } from '../image-meta'
import {
  DEFAULT_HIGHLIGHT_COLOR,
  HIGHLIGHT_PALETTE,
  highlightStyle,
  highlightTextColor,
  normalizeHighlightColor,
} from '../highlight'

describe('image width in the title', () => {
  it('parses and rebuilds a pixel width', () => {
    const meta = parseImageMeta('width:320|float:left|caption:Recharge | 7 kW')
    expect(meta).toEqual({ size: 'full', float: 'left', caption: 'Recharge | 7 kW', width: 320 })
    expect(buildImageTitle(meta)).toBe('width:320|float:left|caption:Recharge | 7 kW')
    expect(buildImageMarkdown({ src: 'https://x.y/a.webp', alt: 'A', width: 260 })).toBe('![A](https://x.y/a.webp "width:260")')
  })

  it('rejects an out-of-range width', () => {
    expect(parseImageMeta('width:5000')).toEqual({ size: 'full', float: 'none', caption: '' })
    expect(parseImageMeta('width:12')).toEqual({ size: 'full', float: 'none', caption: '' })
    expect(parseImageMeta('width:abc|size:small')).toEqual({ size: 'small', float: 'none', caption: '' })
    expect(normalizeImageWidth(79)).toBeNull()
    expect(normalizeImageWidth(1201)).toBeNull()
    expect(normalizeImageWidth('340')).toBe(340)
    expect(normalizeImageWidth(339.6)).toBe(340)
    expect(buildImageTitle({ size: 'full', width: 9999 })).toBe('')
  })

  it('leaves titles without a width exactly as before', () => {
    expect(parseImageMeta('size:medium|float:right|caption:Crédit')).toEqual({ size: 'medium', float: 'right', caption: 'Crédit' })
    expect(buildImageTitle({ size: 'medium', float: 'right', caption: 'Crédit' })).toBe('size:medium|float:right|caption:Crédit')
    expect(parseImageMeta(null)).toEqual({ size: 'full', float: 'none', caption: '' })
  })
})

describe('highlight colours', () => {
  it('normalises the colour forms a browser or paste may give', () => {
    expect(normalizeHighlightColor('#FEF08A')).toBe('#fef08a')
    expect(normalizeHighlightColor('#abc')).toBe('#aabbcc')
    expect(normalizeHighlightColor('rgb(254, 240, 138)')).toBe('#fef08a')
    expect(normalizeHighlightColor('rgba(254, 240, 138, 1)')).toBe('#fef08a')
  })

  it('refuses anything that is not a plain colour', () => {
    for (const bad of ['red', 'rgba(0,0,0,0.5)', '#fef08a;background:url(x)', 'javascript:alert(1)', '#12345g', 'rgb(300,0,0)', '', null, 12]) {
      expect(normalizeHighlightColor(bad), String(bad)).toBeNull()
    }
  })

  it('keeps dark text on the light palette and switches to white on a dark colour', () => {
    HIGHLIGHT_PALETTE.forEach(({ color }) => expect(highlightTextColor(color), color).toBe('inherit'))
    expect(highlightTextColor('#1e3a8a')).toBe('#ffffff')
    expect(highlightTextColor('#000000')).toBe('#ffffff')
  })

  it('styles an unknown colour with the default', () => {
    expect(highlightStyle(undefined)).toEqual({ backgroundColor: DEFAULT_HIGHLIGHT_COLOR, color: 'inherit' })
    expect(highlightStyle('url(x)')).toEqual({ backgroundColor: DEFAULT_HIGHLIGHT_COLOR, color: 'inherit' })
  })
})
