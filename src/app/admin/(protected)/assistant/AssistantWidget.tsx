'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Maximize2, Minus, Sparkles } from 'lucide-react'
import AssistantChat from './AssistantChat'

/**
 * Floating AI assistant: a round button at the bottom-right of every admin page.
 * The panel stays mounted while closed, so the conversation survives closing it
 * and moving between admin pages.
 */
export default function AssistantWidget({ configured }: { configured: boolean }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [everOpened, setEverOpened] = useState(false)

  // Esc closes the panel.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // The full-page assistant already has its own chat.
  if (pathname?.startsWith('/admin/assistant')) return null

  return (
    <>
      {everOpened && (
        <div
          role="dialog"
          aria-label="AI Assistant"
          className={`fixed z-50 bottom-20 right-5 w-[22rem] max-w-[calc(100vw-2.5rem)] h-[30rem] max-h-[calc(100vh-7rem)] flex flex-col bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl overflow-hidden origin-bottom-right transition-all duration-150 ${
            open ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
          }`}
        >
          <div className="flex items-center justify-between px-3 py-2 bg-[var(--color-kslu-maroon)] text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span className="text-sm font-semibold truncate">Sports Desk Assistant</span>
            </div>
            <div className="flex items-center gap-0.5">
              <Link
                href="/admin/assistant"
                onClick={() => setOpen(false)}
                title="Open full page"
                className="p-1 rounded hover:bg-white/15 text-white"
              >
                <Maximize2 className="w-4 h-4" />
              </Link>
              <button type="button" onClick={() => setOpen(false)} title="Minimise (Esc)" className="p-1 rounded hover:bg-white/15">
                <Minus className="w-4 h-4" />
              </button>
            </div>
          </div>
          <AssistantChat configured={configured} compact />
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setEverOpened(true)
          setOpen((o) => !o)
        }}
        aria-label={open ? 'Close AI assistant' : 'Open AI assistant'}
        title="AI Assistant"
        className={`fixed z-50 bottom-5 right-5 w-12 h-12 rounded-full shadow-lg flex items-center justify-center text-white transition-all hover:scale-105 focus:outline-none focus:ring-4 focus:ring-[var(--color-kslu-saffron)]/40 ${
          open ? 'bg-[var(--color-kslu-maroon-dark)] rotate-12' : 'bg-[var(--color-kslu-maroon)]'
        }`}
      >
        <Sparkles className="w-5 h-5" />
      </button>
    </>
  )
}
