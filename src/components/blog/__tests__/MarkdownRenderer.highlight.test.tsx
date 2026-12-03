import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { MarkdownRenderer } from '../MarkdownRenderer'

const IMG = 'https://abc.supabase.co/storage/v1/object/public/blog-images/blog'

/** Computed inline colour in #rrggbb (happy-dom may report rgb()). */
function bg(el: HTMLElement): string {
  const v = el.style.backgroundColor
  const m = v.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)
  return m ? `#${m.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : v
}

describe('MarkdownRenderer — text highlight', () => {
  it('renders a highlight with its colour', () => {
    const { container } = render(
      <MarkdownRenderer content={'Le prix est <mark data-color="#bbf7d0">en **baisse**</mark> ce mois-ci.'} />,
    )
    const mark = container.querySelector('mark') as HTMLElement
    expect(mark).not.toBeNull()
    expect(mark.textContent).toBe('en baisse')
    expect(mark.querySelector('strong')?.textContent).toBe('baisse')
    expect(bg(mark)).toBe('#bbf7d0')
    expect(mark.closest('p')?.textContent).toBe('Le prix est en baisse ce mois-ci.')
  })

  it('strips unsafe attributes', () => {
    const { container } = render(
      <MarkdownRenderer
        content={'A <mark data-color="#fef08a" style="background:url(https://evil.example/x)" onclick="alert(1)" class="x" id="y">b</mark> c'}
      />,
    )
    const mark = container.querySelector('mark') as HTMLElement
    expect(mark).not.toBeNull()
    expect(mark.getAttribute('onclick')).toBeNull()
    expect(mark.getAttribute('class')).not.toBe('x')
    expect(mark.getAttribute('style') ?? '').not.toContain('url(')
    expect(container.innerHTML).not.toContain('evil.example')
    expect(bg(mark)).toBe('#fef08a')
  })

  it('falls back to the default colour', () => {
    const { container } = render(
      <MarkdownRenderer content={'<mark>a</mark> <mark data-color="red;background:url(x)">b</mark> <mark data-color="#12">c</mark>'} />,
    )
    const marks = Array.from(container.querySelectorAll('mark')) as HTMLElement[]
    expect(marks).toHaveLength(3)
    marks.forEach((m) => expect(bg(m), m.textContent ?? '').toBe('#fef08a'))
    expect(container.innerHTML).not.toContain('url(x)')
  })

  it('light text on a dark highlight', () => {
    const { container } = render(<MarkdownRenderer content={'<mark data-color="#1e3a8a">sombre</mark> <mark data-color="#fef08a">clair</mark>'} />)
    const [dark, light] = Array.from(container.querySelectorAll('mark')) as HTMLElement[]
    expect(['#ffffff', 'rgb(255, 255, 255)', 'white']).toContain(dark.style.color)
    expect(light.style.color).toBe('inherit')
  })
})

describe('MarkdownRenderer — resized image', () => {
  it('caps a resized image at its width', () => {
    const { container } = render(
      <MarkdownRenderer content={`![Borne](${IMG}/borne.webp "width:260")\n\n![Flottante](${IMG}/b.webp "width:300|float:left")`} />,
    )
    const [centred, floated] = Array.from(container.querySelectorAll('img')).map(
      (img) => img.closest('[style*="max-width"]') as HTMLElement | null,
    )
    expect(centred?.style.maxWidth).toBe('260px')
    expect(centred?.className).toContain('mx-auto')
    expect(floated?.style.maxWidth).toBe('300px')
    expect(floated?.className).toContain('sm:float-left')
    expect(floated?.className).toContain('w-full')
    // sizes hint follows the width so the CDN serves a small file
    expect(container.querySelectorAll('img')[0].getAttribute('sizes')).toBe('260px')
  })

  it('keeps presets and full-width images as before', () => {
    const { container } = render(<MarkdownRenderer content={`![A](${IMG}/a.webp "size:medium")\n\n![B](${IMG}/b.webp)`} />)
    const [medium, full] = Array.from(container.querySelectorAll('img')).map((img) => img.parentElement as HTMLElement)
    expect(medium.className).toContain('max-w-[340px]')
    expect(medium.style.maxWidth).toBe('')
    expect(full.className).toContain('w-full')
    expect(full.className).not.toContain('mx-auto')
  })
})
