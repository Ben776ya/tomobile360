'use client'

import ReactMarkdown from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import Image from 'next/image'
import type { Components } from 'react-markdown'
import type { ComponentType } from 'react'
import { parseImageMeta, type ImageMeta } from '@/lib/blog/image-meta'
import { highlightStyle } from '@/lib/blog/highlight'
import { normalizeGalleryLayout, type GalleryImage } from '@/lib/blog/article-blocks'
import { articleRemarkPlugins } from '@/lib/blog/markdown-pipeline'
import { ArticleGallery } from './ArticleGallery'
import { ArticleEmbed } from './ArticleEmbed'

// Defense-in-depth XSS sanitization. defaultSchema mirrors GitHub's sanitizer:
// keeps the markdown-equivalent HTML tags (headings, lists, tables, code,
// img/a/blockquote, plus title attrs we use for image meta), drops <script>,
// <iframe>, inline event handlers, and javascript: URLs. The additions are
// the two article block elements produced by remarkArticleBlocks (their
// attributes are plain strings, and ArticleEmbed only ever frames URLs that
// parseEmbedUrl rebuilt for an allowlisted provider) and the editor's text
// highlight, <mark data-color="#rrggbb">, whose only kept attribute is the
// colour; the `mark` component below applies it after validating it.
const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'tm-gallery', 'tm-embed', 'mark'],
  attributes: {
    ...defaultSchema.attributes,
    'tm-gallery': ['layout', 'caption'],
    'tm-embed': ['url', 'caption'],
    mark: ['dataColor'],
  },
}

interface MarkdownRendererProps {
  content: string
}

function isExternalUrl(href: string): boolean {
  return href.startsWith('http://') || href.startsWith('https://')
}

const SIZE_CLASSES: Record<ImageMeta['size'], string> = {
  small: 'max-w-[200px]',
  medium: 'max-w-[340px]',
  large: 'max-w-[500px]',
  full: 'w-full',
}

const SIZE_ATTR: Record<ImageMeta['size'], string> = {
  small: '200px',
  medium: '340px',
  large: '500px',
  full: '(max-width: 768px) 100vw, 720px',
}

const components: Components = {
  h1: ({ children }) => (
    <h1 className="clear-both relative pl-5 text-2xl md:text-3xl font-bold text-primary font-display mt-10 mb-5 before:absolute before:left-0 before:top-0 before:bottom-0 before:w-1 before:rounded-full before:bg-secondary">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="clear-both relative pl-5 text-xl md:text-2xl font-bold text-primary font-display mt-10 mb-4 before:absolute before:left-0 before:top-0 before:bottom-0 before:w-1 before:rounded-full before:bg-secondary">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="clear-both relative pl-4 text-lg md:text-xl font-bold text-primary font-display mt-8 mb-3 before:absolute before:left-0 before:top-1 before:bottom-1 before:w-0.5 before:rounded-full before:bg-secondary/50">
      {children}
    </h3>
  ),
  p: ({ children, node }: any) => {
    // Unwrap paragraphs containing only an image so float works with sibling text
    if (
      node &&
      node.children &&
      node.children.length === 1 &&
      node.children[0].type === 'element' &&
      (node.children[0] as { tagName?: string }).tagName === 'img'
    ) {
      return <>{children}</>
    }
    return (
      <p className="text-gray-600 leading-relaxed mb-5 text-[15px] md:text-base">
        {children}
      </p>
    )
  },
  a: ({ href, children }) => {
    if (!href) return <>{children}</>
    const external = isExternalUrl(href)
    return (
      <a
        href={href}
        className="text-secondary hover:text-secondary-600 underline underline-offset-2 decoration-secondary/30 hover:decoration-secondary transition-colors"
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        {children}
      </a>
    )
  },
  blockquote: ({ children }) => (
    <blockquote className="my-6 rounded-lg border-l-4 border-secondary bg-secondary/5 px-5 py-4 text-gray-600 italic [&>p]:mb-0">
      {children}
    </blockquote>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-6 mb-5 space-y-1.5 text-gray-600 text-[15px] md:text-base marker:text-secondary">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-6 mb-5 space-y-1.5 text-gray-600 text-[15px] md:text-base marker:text-secondary">
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="leading-relaxed">{children}</li>
  ),
  mark: ({ children, node }: any) => (
    <mark
      className="rounded-[3px] px-0.5 [box-decoration-break:clone]"
      style={highlightStyle(node?.properties?.dataColor)}
    >
      {children}
    </mark>
  ),
  img: ({ src, alt, title }: any) => {
    if (!src) return null
    const meta = parseImageMeta(title)
    const caption = meta.caption || alt || ''
    // A width set by resizing caps the image at that many pixels (never wider than the column).
    const sizeClass = meta.width ? 'w-full' : SIZE_CLASSES[meta.size]
    const widthStyle = meta.width ? { maxWidth: `${meta.width}px` } : undefined
    const sizes = meta.width ? `${meta.width}px` : SIZE_ATTR[meta.size]

    if (meta.float !== 'none') {
      const floatClass = meta.float === 'left'
        ? 'sm:float-left sm:mr-5 mb-4'
        : 'sm:float-right sm:ml-5 mb-4'
      // w-full + a max width: a float has no width of its own (its image is absolutely positioned).
      return (
        <span
          className={`${floatClass} w-full ${meta.width ? '' : SIZE_CLASSES[meta.size]} block sm:inline-block`}
          style={widthStyle}
        >
          <span className="relative block w-full aspect-[4/3] rounded-xl overflow-hidden bg-gray-100">
            <Image
              src={src}
              alt={alt || ''}
              fill
              className="object-cover"
              sizes={sizes}
            />
          </span>
          {caption && (
            <span className="block text-center text-xs text-gray-400 mt-2 italic">
              {caption}
            </span>
          )}
        </span>
      )
    }

    return (
      <span className="block my-6">
        <span
          className={`relative block ${sizeClass} ${meta.width || meta.size !== 'full' ? 'mx-auto' : ''} aspect-[4/3] rounded-xl overflow-hidden bg-gray-100`}
          style={widthStyle}
        >
          <Image
            src={src}
            alt={alt || ''}
            fill
            className="object-cover"
            sizes={sizes}
          />
        </span>
        {caption && (
          <span className="block text-center text-xs text-gray-400 mt-2 italic">
            {caption}
          </span>
        )}
      </span>
    )
  },
  table: ({ children }) => (
    <div className="my-6 overflow-x-auto rounded-lg border border-gray-200">
      <table className="w-full text-sm text-left">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-gray-50 text-xs uppercase tracking-wider text-gray-500 border-b border-gray-200">
      {children}
    </thead>
  ),
  tbody: ({ children }) => (
    <tbody className="divide-y divide-gray-100">{children}</tbody>
  ),
  tr: ({ children }) => (
    <tr className="hover:bg-gray-50/50 transition-colors">{children}</tr>
  ),
  th: ({ children }) => (
    <th className="px-4 py-3 font-semibold text-primary whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-4 py-3 text-gray-600">{children}</td>
  ),
  code: ({ className, children }) => {
    const isBlock = className?.includes('language-')
    if (isBlock) {
      return (
        <code className="block overflow-x-auto rounded-lg bg-primary/5 border border-primary/10 px-5 py-4 text-sm font-mono text-primary leading-relaxed">
          {children}
        </code>
      )
    }
    return (
      <code className="rounded bg-gray-100 px-1.5 py-0.5 text-sm font-mono text-primary">
        {children}
      </code>
    )
  },
  pre: ({ children }) => (
    <pre className="my-6 [&>code]:block">{children}</pre>
  ),
  hr: () => (
    <hr className="clear-both my-8 border-t border-gray-200" />
  ),
}


interface HastElement {
  type: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: HastElement[]
}

/** Images inside a <tm-gallery>, in document order. */
function galleryImagesFrom(node: HastElement | undefined): GalleryImage[] {
  const out: GalleryImage[] = []
  const walk = (n: HastElement) => {
    if (n.type === 'element' && n.tagName === 'img') {
      const src = typeof n.properties?.src === 'string' ? n.properties.src : ''
      if (src) {
        out.push({
          src,
          alt: typeof n.properties?.alt === 'string' ? n.properties.alt : '',
          caption: parseImageMeta(typeof n.properties?.title === 'string' ? n.properties.title : '').caption,
        })
      }
    }
    n.children?.forEach(walk)
  }
  if (node) walk(node)
  return out
}

type BlockProps = { node?: HastElement; layout?: string; caption?: string; url?: string }

// Custom elements emitted by remarkArticleBlocks (not part of the JSX
// intrinsic-element map that `Components` is typed against).
const blockComponents: Record<string, ComponentType<BlockProps>> = {
  'tm-gallery': ({ node, layout, caption }) => (
    <ArticleGallery
      images={galleryImagesFrom(node)}
      layout={normalizeGalleryLayout(layout)}
      caption={caption || undefined}
    />
  ),
  'tm-embed': ({ url, caption }) => <ArticleEmbed url={url ?? ''} caption={caption || undefined} />,
}

const allComponents = { ...components, ...blockComponents } as Components

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  // remark: GFM, then directives → article blocks (gallery / embed).
  // Plugin order matters: rehypeRaw parses raw HTML into HAST first,
  // rehypeSanitize then walks the tree and removes anything not in the schema,
  // rehypeSlug adds IDs to surviving headings for anchor linking.
  return (
    <div className="mx-auto max-w-[65ch] px-1 sm:px-0 after:content-[''] after:block after:clear-both">
      <ReactMarkdown
        remarkPlugins={articleRemarkPlugins}
        rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema], rehypeSlug]}
        components={allComponents}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
