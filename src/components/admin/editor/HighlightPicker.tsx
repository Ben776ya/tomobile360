'use client'

import { useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { ChevronDown, Eraser, Highlighter, Pipette } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DEFAULT_HIGHLIGHT_COLOR, HIGHLIGHT_PALETTE, normalizeHighlightColor } from '@/lib/blog/highlight'

/**
 * Toolbar control for the text highlight: a palette of colours readable under
 * dark text, a custom colour, and removal. Picking a colour applies it to the
 * selection (or to the next characters typed when nothing is selected).
 */
export function HighlightPicker({
  editor,
  active,
  activeColor,
}: {
  editor: Editor
  /** The selection carries a highlight. */
  active: boolean
  /** Its colour, when it has one. */
  activeColor: string | null
}) {
  const [open, setOpen] = useState(false)
  const [lastColor, setLastColor] = useState(DEFAULT_HIGHLIGHT_COLOR)
  const rootRef = useRef<HTMLDivElement>(null)
  const shownColor = (active && activeColor) || lastColor

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        editor.commands.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, editor])

  const apply = (color: string, { keepOpen = false } = {}) => {
    const c = normalizeHighlightColor(color)
    if (!c) return
    setLastColor(c)
    // The custom colour input holds focus while its picker is open: apply without stealing it.
    if (keepOpen) editor.chain().setHighlight({ color: c }).run()
    else {
      editor.chain().focus().setHighlight({ color: c }).run()
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()} // keep the editor selection
        onClick={() => setOpen((o) => !o)}
        aria-label="Surligner"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={active}
        title="Surligner le texte (Ctrl+Maj+H)"
        className={cn(
          'flex h-8 items-center gap-0.5 rounded-md px-1.5 text-dark-200 transition hover:bg-white/10 hover:text-white',
          (active || open) && 'bg-secondary/25 text-white',
        )}
      >
        <span className="relative flex h-5 w-5 items-center justify-center">
          <Highlighter className="h-4 w-4" />
          <span
            className="absolute -bottom-0.5 left-0.5 right-0.5 h-1 rounded-full ring-1 ring-black/20"
            style={{ backgroundColor: shownColor }}
            data-testid="highlight-current-color"
          />
        </span>
        <ChevronDown className="h-3 w-3 opacity-70" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Couleur de surlignage"
          className="absolute left-0 top-full z-30 mt-1 w-60 rounded-lg border border-white/10 bg-dark-800 p-2.5 shadow-xl"
        >
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-dark-300">Surligner</p>
          <div className="grid grid-cols-6 gap-1.5">
            {HIGHLIGHT_PALETTE.map(({ color, label }) => {
              const current = active && activeColor === color
              return (
                <button
                  key={color}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => apply(color)}
                  aria-label={`Surligner en ${label.toLowerCase()}`}
                  aria-pressed={current}
                  title={label}
                  className={cn(
                    'h-7 w-7 rounded-md ring-1 ring-black/10 transition hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary',
                    current && 'ring-2 ring-white',
                  )}
                  style={{ backgroundColor: color }}
                />
              )
            })}
          </div>

          <label className="mt-2.5 flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-xs text-dark-100 hover:bg-white/5">
            <Pipette className="h-3.5 w-3.5 text-dark-300" />
            <span className="flex-1">Autre couleur…</span>
            <input
              type="color"
              value={shownColor}
              onChange={(e) => apply(e.target.value, { keepOpen: true })}
              aria-label="Couleur de surlignage personnalisée"
              className="h-6 w-8 cursor-pointer rounded border border-white/10 bg-transparent p-0"
            />
          </label>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              editor.chain().focus().unsetHighlight().run()
              setOpen(false)
            }}
            disabled={!active}
            className="mt-1 flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-xs text-dark-100 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Eraser className="h-3.5 w-3.5 text-dark-300" />
            Retirer le surlignage
          </button>
        </div>
      )}
    </div>
  )
}
