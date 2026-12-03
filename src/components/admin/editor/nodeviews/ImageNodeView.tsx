'use client'

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import Image from 'next/image'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { IMAGE_WIDTH_MAX, normalizeImageWidth, type ImageFloat, type ImageSize } from '@/lib/blog/image-meta'
import { BlockToolbarButton, moveBlock } from './BlockFrame'

const SIZES: Array<{ value: ImageSize; label: string; title: string }> = [
  { value: 'small', label: 'S', title: 'Petite (200 px)' },
  { value: 'medium', label: 'M', title: 'Moyenne (340 px)' },
  { value: 'large', label: 'L', title: 'Grande (500 px)' },
  { value: 'full', label: '100%', title: 'Pleine largeur' },
]

const FLOATS: Array<{ value: ImageFloat; label: string; icon: typeof AlignLeft }> = [
  { value: 'left', label: 'Aligner à gauche (texte autour)', icon: AlignLeft },
  { value: 'none', label: 'Centrer', icon: AlignCenter },
  { value: 'right', label: 'Aligner à droite (texte autour)', icon: AlignRight },
]

// Mirrors the public renderer (src/components/blog/MarkdownRenderer.tsx).
const SIZE_CLASSES: Record<ImageSize, string> = {
  small: 'max-w-[200px]',
  medium: 'max-w-[340px]',
  large: 'max-w-[500px]',
  full: 'w-full',
}
const PRESET_PX: Record<Exclude<ImageSize, 'full'>, number> = { small: 200, medium: 340, large: 500 }

/** Smallest width a writer can drag an image to, and the snapping step (px). */
export const IMAGE_RESIZE_MIN = 120
export const IMAGE_RESIZE_STEP = 10
/** Fallback column width when layout is unavailable (the article column is max 65ch ≈ 680 px). */
const COLUMN_FALLBACK = 680

const inputClass =
  'w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-center text-xs text-gray-500 placeholder:text-gray-300 hover:border-gray-200 focus:border-secondary focus:bg-white focus:outline-none'

/** Width of the text column the image sits in. */
function columnWidth(editor: Editor): number {
  const w = editor.view.dom.clientWidth
  return w > 0 ? w : COLUMN_FALLBACK
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const snap = (n: number) => Math.round(n / IMAGE_RESIZE_STEP) * IMAGE_RESIZE_STEP

type Drag = { side: 'left' | 'right'; startX: number; startWidth: number; column: number; factor: number }

export function ImageNodeView({ node, updateAttributes, deleteNode, editor, getPos, selected }: NodeViewProps) {
  const size: ImageSize = node.attrs.size || 'full'
  const float: ImageFloat = node.attrs.float || 'none'
  const width = normalizeImageWidth(node.attrs.width)
  const src: string = node.attrs.src
  const alt: string = node.attrs.alt || ''
  const caption: string = node.attrs.caption || ''

  const frameRef = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  /** Width shown while dragging, before it is committed in one undoable step. */
  const [draft, setDraft] = useState<number | null>(null)
  const [handleFocused, setHandleFocused] = useState(false)

  /** The image's current rendered width in px. */
  const currentWidth = (column: number): number => {
    const measured = frameRef.current?.getBoundingClientRect().width ?? 0
    if (measured > 0) return Math.round(measured)
    if (width != null) return Math.min(width, column)
    return size === 'full' ? column : Math.min(PRESET_PX[size], column)
  }

  /** Store a width; reaching the column edge means full width again. */
  const commit = (next: number) => {
    const column = columnWidth(editor)
    const w = clamp(snap(next), IMAGE_RESIZE_MIN, Math.min(column, IMAGE_WIDTH_MAX))
    if (w >= column - IMAGE_RESIZE_STEP / 2) updateAttributes({ width: null, size: 'full' })
    else updateAttributes({ width: w, size: 'full' })
  }

  const onPointerDown = (side: Drag['side']) => (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const column = columnWidth(editor)
    // A centred image grows on both sides, so the pointer moves half as far as the width changes.
    const factor = (side === 'right' ? 1 : -1) * (float === 'none' ? 2 : 1)
    drag.current = { side, startX: e.clientX, startWidth: currentWidth(column), column, factor }
    setDraft(drag.current.startWidth)
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    e.preventDefault()
    setDraft(clamp(Math.round(d.startWidth + (e.clientX - d.startX) * d.factor), IMAGE_RESIZE_MIN, d.column))
  }

  const endDrag = (e: PointerEvent<HTMLDivElement>, keep: boolean) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    const final = draft ?? d.startWidth
    setDraft(null)
    // A click with a little jitter is not a resize.
    if (keep && Math.abs(final - d.startWidth) >= IMAGE_RESIZE_STEP) commit(final)
  }

  const onHandleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const column = columnWidth(editor)
    const now = currentWidth(column)
    const step = e.shiftKey ? 50 : IMAGE_RESIZE_STEP
    let next: number | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = now + step
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = now - step
    else if (e.key === 'Home') next = IMAGE_RESIZE_MIN
    else if (e.key === 'End') next = column
    if (next == null) return
    e.preventDefault()
    e.stopPropagation()
    commit(next)
  }

  const shownWidth = draft ?? width
  const columnNow = typeof window === 'undefined' ? COLUMN_FALLBACK : columnWidth(editor)
  const badge =
    draft != null
      ? draft >= columnNow - IMAGE_RESIZE_STEP / 2
        ? 'Pleine largeur'
        : `${snap(draft)} px`
      : width != null
        ? `${width} px`
        : null
  const dragging = draft != null
  const showControls = dragging || selected

  const handle = (side: Drag['side']) => (
    <div
      role="slider"
      tabIndex={0}
      aria-label={`Redimensionner l’image (bord ${side === 'left' ? 'gauche' : 'droit'})`}
      aria-orientation="horizontal"
      aria-valuemin={IMAGE_RESIZE_MIN}
      aria-valuemax={columnNow}
      aria-valuenow={shownWidth ?? (size === 'full' ? columnNow : PRESET_PX[size])}
      aria-valuetext={badge ?? (size === 'full' ? 'Pleine largeur' : SIZES.find((s) => s.value === size)?.title)}
      data-resize-handle={side}
      onPointerDown={onPointerDown(side)}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, true)}
      onPointerCancel={(e) => endDrag(e, false)}
      onKeyDown={onHandleKey}
      onFocus={() => setHandleFocused(true)}
      onBlur={() => setHandleFocused(false)}
      title="Glisser pour redimensionner (flèches du clavier : ±10 px)"
      className={cn(
        'absolute top-1/2 z-10 flex h-14 w-3 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-full bg-white/95 shadow-md ring-1 ring-black/15 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary',
        side === 'left' ? 'left-1.5' : 'right-1.5',
        showControls ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
      )}
    >
      <span className="h-6 w-0.5 rounded-full bg-gray-400" aria-hidden="true" />
    </div>
  )

  return (
    <NodeViewWrapper
      data-type="image"
      data-width={width ?? undefined}
      className={cn(
        'group relative my-6 block',
        shownWidth != null ? 'w-full' : SIZE_CLASSES[size],
        float === 'left' && 'clear-both sm:float-left sm:mr-5 sm:mb-4 sm:mt-1',
        float === 'right' && 'clear-both sm:float-right sm:ml-5 sm:mb-4 sm:mt-1',
        float === 'none' && (shownWidth != null || size !== 'full') && 'mx-auto',
      )}
      style={shownWidth != null ? { maxWidth: `${shownWidth}px` } : undefined}
    >
      <div contentEditable={false}>
        <div
          ref={frameRef}
          tabIndex={-1} // a click focuses the frame, so its tools stay visible
          className={cn(
            'relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-gray-100 outline-none ring-secondary/60 transition group-focus-within:ring-2 group-hover:ring-2',
            (selected || dragging) && 'ring-2',
            dragging && 'select-none',
          )}
        >
          {src && <Image src={src} alt={alt} fill sizes="(max-width: 768px) 100vw, 680px" className="object-cover" draggable={false} />}

          {handle('left')}
          {handle('right')}

          {badge && (dragging || handleFocused || selected) && (
            <span
              className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md bg-gray-900/80 px-2 py-0.5 text-[11px] font-semibold text-white"
              role="status"
              aria-live="polite"
            >
              {badge}
            </span>
          )}

          <div
            className={cn(
              'absolute inset-x-2 top-2 flex flex-wrap items-center gap-1 rounded-lg bg-white/95 p-1 shadow-md transition',
              dragging ? 'opacity-0' : selected ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
            )}
          >
            <div className="flex items-center rounded-md border border-gray-200" role="radiogroup" aria-label="Taille">
              {SIZES.map((s) => {
                const checked = width == null && size === s.value
                return (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => updateAttributes({ size: s.value, width: null })}
                    title={s.title}
                    className={cn(
                      'px-1.5 py-0.5 text-[11px] font-semibold transition',
                      checked ? 'bg-secondary text-white' : 'text-gray-500 hover:text-primary',
                    )}
                  >
                    {s.label}
                  </button>
                )
              })}
            </div>
            <div className="flex items-center rounded-md border border-gray-200" role="radiogroup" aria-label="Position">
              {FLOATS.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={float === value}
                  aria-label={label}
                  title={label}
                  onClick={() => updateAttributes({ float: value })}
                  className={cn(
                    'px-1.5 py-1 transition',
                    float === value ? 'bg-secondary text-white' : 'text-gray-500 hover:text-primary',
                  )}
                >
                  <Icon className="h-3 w-3" />
                </button>
              ))}
            </div>
            <div className="ml-auto flex items-center">
              <BlockToolbarButton onClick={() => moveBlock(editor, getPos(), -1)} label="Monter l’image">
                <ArrowUp className="h-3.5 w-3.5" />
              </BlockToolbarButton>
              <BlockToolbarButton onClick={() => moveBlock(editor, getPos(), 1)} label="Descendre l’image">
                <ArrowDown className="h-3.5 w-3.5" />
              </BlockToolbarButton>
              <BlockToolbarButton onClick={deleteNode} label="Supprimer l’image" danger>
                <Trash2 className="h-3.5 w-3.5" />
              </BlockToolbarButton>
            </div>
            <input
              value={alt}
              onChange={(e) => updateAttributes({ alt: e.target.value })}
              placeholder="Texte alternatif (description pour Google et l’accessibilité)"
              aria-label="Texte alternatif"
              className="mt-1 w-full rounded border border-gray-200 px-1.5 py-0.5 text-[11px] text-primary placeholder:text-gray-400 focus:border-secondary focus:outline-none"
            />
          </div>
        </div>
        <input
          value={caption}
          onChange={(e) => updateAttributes({ caption: e.target.value })}
          placeholder="Ajouter une légende…"
          aria-label="Légende de l’image"
          className={cn(inputClass, 'mt-1.5 italic')}
        />
      </div>
    </NodeViewWrapper>
  )
}
