'use client'

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Bot, Check, LoaderCircle, Mic, RotateCcw, Send, Sparkles, Square, TriangleAlert, X } from 'lucide-react'
import type { ProposalCard } from '@/lib/agent/proposals'

type Message = {
  id: string
  role: 'user' | 'model'
  text: string
  proposals?: ProposalCard[]
  error?: boolean
  note?: boolean
}

type CardState = { state: 'pending' | 'working' | 'done' | 'cancelled' | 'failed'; message?: string }

const STARTERS = [
  "Give me today's summary",
  'Which events are still not scheduled?',
  "Which colleges haven't submitted the initial form?",
  'Is the detailed window open?',
  'Schedule Chess Men at SDM Law College Mangaluru from 5 to 7 January',
]

// Minimal typing for the browser Speech Recognition API (Chrome / Edge).
type SpeechRecognitionLike = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult:
    | ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void)
    | null
  onend: (() => void) | null
  onerror: ((e: { error?: string }) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike
  webkitSpeechRecognition?: new () => SpeechRecognitionLike
}

let idCounter = 0
const newId = () => `m${Date.now()}-${idCounter++}`

/** Renders plain text with **bold** and "- " bullet lines, without injecting HTML. */
function RichText({ text }: { text: string }) {
  const bold = (line: string): ReactNode[] =>
    line.split(/(\*\*[^*]+\*\*)/g).map((seg, i) =>
      seg.startsWith('**') && seg.endsWith('**') ? <strong key={i}>{seg.slice(2, -2)}</strong> : <Fragment key={i}>{seg}</Fragment>,
    )

  const blocks: ReactNode[] = []
  let bullets: string[] = []
  const flush = () => {
    if (bullets.length) {
      blocks.push(
        <ul key={`ul${blocks.length}`} className="list-disc pl-5 space-y-0.5 my-1">
          {bullets.map((b, i) => (
            <li key={i}>{bold(b)}</li>
          ))}
        </ul>,
      )
      bullets = []
    }
  }
  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd()
    const m = line.match(/^\s*[-*•]\s+(.*)$/)
    if (m) {
      bullets.push(m[1])
      return
    }
    flush()
    blocks.push(line ? <p key={`p${i}`}>{bold(line)}</p> : <div key={`s${i}`} className="h-1.5" />)
  })
  flush()
  return <div className="space-y-1 leading-relaxed">{blocks}</div>
}

export default function AssistantChat({
  configured,
  compact = false,
}: {
  configured: boolean
  /** Small layout for the floating pop-up panel. */
  compact?: boolean
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [cards, setCards] = useState<Record<string, CardState>>({})
  const [listening, setListening] = useState(false)
  const [micError, setMicError] = useState<string | null>(null)
  const [speechSupported, setSpeechSupported] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // Always points at the latest send(), so speech callbacks never use stale state.
  const sendRef = useRef<(text: string) => void>(() => {})

  useEffect(() => {
    const w = window as SpeechWindow
    setSpeechSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition))
    return () => recognitionRef.current?.abort()
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, loading])

  async function send(text: string) {
    const trimmed = text.trim()
    if (!trimmed || loading) return
    const userMsg: Message = { id: newId(), role: 'user', text: trimmed }
    const history = [...messages, userMsg]
    setMessages(history)
    setInput('')
    setLoading(true)

    try {
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: history.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`)

      const proposals: ProposalCard[] = data.proposals ?? []
      setCards((prev) => {
        const next = { ...prev }
        proposals.forEach((p) => (next[p.id] = { state: 'pending' }))
        return next
      })
      setMessages((prev) => [...prev, { id: newId(), role: 'model', text: data.reply ?? '', proposals }])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { id: newId(), role: 'model', text: err instanceof Error ? err.message : 'Something went wrong.', error: true },
      ])
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }
  sendRef.current = send

  async function confirmCard(card: ProposalCard) {
    setCards((prev) => ({ ...prev, [card.id]: { state: 'working' } }))
    try {
      const res = await fetch('/api/agent/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: card.token }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`)
      setCards((prev) => ({ ...prev, [card.id]: { state: 'done', message: data.message } }))
      // Let the model know in later turns what was actually saved.
      setMessages((prev) => [...prev, { id: newId(), role: 'model', text: `Confirmed and saved: ${card.title}.`, note: true }])
    } catch (err) {
      setCards((prev) => ({
        ...prev,
        [card.id]: { state: 'failed', message: err instanceof Error ? err.message : 'Failed.' },
      }))
    }
  }

  function cancelCard(card: ProposalCard) {
    setCards((prev) => ({ ...prev, [card.id]: { state: 'cancelled' } }))
    setMessages((prev) => [...prev, { id: newId(), role: 'model', text: `Cancelled (not saved): ${card.title}.`, note: true }])
  }

  /**
   * Voice input: speak, and when you stop talking the browser ends recognition and
   * the transcript is sent automatically. Tapping the button while listening stops
   * early and also sends what was heard so far.
   */
  function toggleMic() {
    if (listening) {
      recognitionRef.current?.stop()
      return
    }
    const w = window as SpeechWindow
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!Ctor) return

    const rec = new Ctor()
    rec.lang = 'en-IN'
    rec.interimResults = true
    rec.continuous = false // ends by itself after a short pause
    const base = input.trim() ? `${input.trimEnd()} ` : ''
    let finalText = ''
    let interimText = ''
    let failed = false

    rec.onresult = (e) => {
      interimText = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) finalText += r[0].transcript
        else interimText += r[0].transcript
      }
      setInput(base + finalText + interimText)
    }
    rec.onerror = (e) => {
      failed = e?.error !== 'no-speech' && e?.error !== 'aborted'
      if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
        setMicError('Microphone access is blocked. Allow it in the browser address bar.')
      } else if (failed) {
        setMicError('Could not hear that. Please try again or type.')
      }
    }
    rec.onend = () => {
      setListening(false)
      recognitionRef.current = null
      const spoken = (base + finalText + interimText).trim()
      if (!failed && (finalText + interimText).trim()) sendRef.current(spoken)
    }

    recognitionRef.current = rec
    setMicError(null)
    setListening(true)
    try {
      rec.start()
    } catch {
      setListening(false)
      setMicError('Could not start the microphone.')
    }
  }

  function resetChat() {
    recognitionRef.current?.abort()
    setMessages([])
    setCards({})
    setInput('')
  }

  const pad = compact ? 'p-3' : 'p-4'
  const bubble = compact ? 'px-3 py-1.5 text-[13px]' : 'px-4 py-2 text-sm'
  const starters = compact ? STARTERS.slice(0, 4) : STARTERS

  return (
    <div
      className={`flex-1 min-h-0 flex flex-col bg-[var(--color-surface)] ${
        compact ? '' : 'border border-[var(--color-border)] rounded-lg shadow-sm'
      }`}
    >
      {!configured && (
        <div className="m-3 mb-0 p-2.5 rounded border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 text-xs text-[var(--color-warning)] flex gap-2">
          <TriangleAlert className="w-4 h-4 shrink-0" />
          <span>
            Not set up yet. Add <code>GEMINI_API_KEY</code> to <code>.env.local</code> and restart the server.
          </span>
        </div>
      )}

      {/* Conversation */}
      <div ref={scrollRef} className={`flex-1 overflow-y-auto ${pad} space-y-3`}>
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-2">
            <div
              className={`${compact ? 'w-9 h-9' : 'w-12 h-12'} rounded-full bg-[var(--color-kslu-maroon)]/10 flex items-center justify-center mb-2`}
            >
              <Sparkles className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} text-[var(--color-kslu-maroon)]`} />
            </div>
            {!compact && <h2 className="font-semibold text-[var(--color-text)]">KSLU Sports Desk</h2>}
            <p className={`${compact ? 'text-xs' : 'text-sm mt-1'} text-[var(--color-muted)] max-w-md`}>
              Type or tap the mic and speak, e.g. &quot;kabaddi girls at SDM Mangaluru 12 to 14 Dec&quot;. Changes always wait for
              your Confirm.
            </p>
            <div className={`flex flex-wrap justify-center gap-1.5 ${compact ? 'mt-3' : 'mt-5'}`}>
              {starters.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!configured || loading}
                  onClick={() => send(s)}
                  className="text-[11px] px-2.5 py-1 rounded-full border border-[var(--color-border)] text-[var(--color-text)] hover:border-[var(--color-kslu-saffron)] hover:text-[var(--color-kslu-saffron)] disabled:opacity-50 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) =>
          m.note ? (
            <div key={m.id} className="text-center text-[11px] text-[var(--color-muted)]">
              {m.text}
            </div>
          ) : m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div
                className={`max-w-[85%] rounded-2xl rounded-br-sm ${bubble} bg-[var(--color-kslu-maroon)] text-white whitespace-pre-wrap`}
              >
                {m.text}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex gap-2 items-start">
              {!compact && (
                <div className="w-7 h-7 rounded-full bg-[var(--color-kslu-maroon)]/10 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4 text-[var(--color-kslu-maroon)]" />
                </div>
              )}
              <div className={`${compact ? 'w-full' : 'max-w-[85%]'} space-y-2`}>
                <div
                  className={`rounded-2xl rounded-tl-sm ${bubble} ${
                    m.error
                      ? 'bg-[var(--color-danger)]/10 text-[var(--color-danger)] border border-[var(--color-danger)]/30'
                      : 'bg-gray-100 text-[var(--color-text)]'
                  }`}
                >
                  <RichText text={m.text} />
                </div>
                {m.proposals?.map((card) => (
                  <ProposalView
                    key={card.id}
                    card={card}
                    compact={compact}
                    state={cards[card.id] ?? { state: 'pending' }}
                    onConfirm={() => confirmCard(card)}
                    onCancel={() => cancelCard(card)}
                  />
                ))}
              </div>
            </div>
          ),
        )}

        {loading && (
          <div className="flex gap-2 items-center text-xs text-[var(--color-muted)]">
            <LoaderCircle className="w-4 h-4 animate-spin" /> Working on it…
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
        className="border-t border-[var(--color-border)] p-2.5"
      >
        {(listening || micError) && (
          <div
            className={`mb-2 text-[11px] flex items-center gap-1.5 ${
              micError ? 'text-[var(--color-danger)]' : 'text-[var(--color-kslu-maroon)]'
            }`}
          >
            {listening ? (
              <>
                <span className="w-2 h-2 rounded-full bg-[var(--color-danger)] animate-pulse" />
                Listening… stop talking to send automatically
              </>
            ) : (
              micError
            )}
          </div>
        )}
        <div className="flex gap-1.5 items-end">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={resetChat}
              title="New conversation"
              className="p-2 rounded text-[var(--color-muted)] hover:bg-gray-100"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send(input)
              }
            }}
            rows={1}
            maxLength={2000}
            disabled={!configured || listening}
            placeholder={!configured ? 'Assistant not configured' : listening ? 'Listening…' : 'Ask or instruct…'}
            className="flex-1 resize-none max-h-28 px-3 py-2 border border-[var(--color-border)] rounded text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-kslu-saffron)] disabled:bg-gray-50"
          />
          {speechSupported && (
            <button
              type="button"
              onClick={toggleMic}
              disabled={!configured || loading}
              title={listening ? 'Stop and send' : 'Speak (sends when you stop talking)'}
              className={`p-2 rounded border transition-colors disabled:opacity-50 ${
                listening
                  ? 'bg-[var(--color-danger)] text-white border-[var(--color-danger)] animate-pulse'
                  : 'border-[var(--color-border)] text-[var(--color-kslu-maroon)] hover:bg-gray-100'
              }`}
            >
              {listening ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
          <button
            type="submit"
            disabled={!configured || loading || listening || !input.trim()}
            className="p-2 rounded bg-[var(--color-kslu-maroon)] text-white hover:bg-[var(--color-kslu-maroon-dark)] disabled:opacity-50 transition-colors"
            title="Send"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  )
}

function ProposalView({
  card,
  state,
  compact,
  onConfirm,
  onCancel,
}: {
  card: ProposalCard
  state: CardState
  compact: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const border =
    state.state === 'done'
      ? 'border-[var(--color-success)]'
      : state.state === 'failed'
        ? 'border-[var(--color-danger)]'
        : state.state === 'cancelled'
          ? 'border-[var(--color-border)] opacity-60'
          : 'border-[var(--color-kslu-saffron)]'
  const px = compact ? 'px-3' : 'px-4'
  const active = state.state === 'pending' || state.state === 'working'

  return (
    <div className={`rounded-lg border ${compact ? '' : 'border-2'} ${border} bg-white overflow-hidden ${compact ? 'text-xs' : 'text-sm'}`}>
      <div className={`${px} py-1.5 bg-[var(--color-kslu-saffron)]/10 flex items-center justify-between gap-2`}>
        <span className="font-semibold text-[var(--color-text)] leading-snug">{card.title}</span>
        {active && (
          <span className="text-[9px] uppercase tracking-wide font-bold text-[var(--color-kslu-saffron)] shrink-0">
            Confirm?
          </span>
        )}
      </div>

      {/* Changes: "Field  old → new" */}
      <dl className={`${px} py-1.5 space-y-1`}>
        {card.changes.map((c, i) => {
          const isNew = c.from === '—' || c.from === c.to
          return (
            <div key={i} className="grid grid-cols-[5.5rem_1fr] gap-2">
              <dt className="text-[var(--color-muted)] font-medium">{c.field}</dt>
              <dd className="text-[var(--color-text)] break-words whitespace-pre-wrap">
                {!isNew && <span className="text-[var(--color-muted)] line-through mr-1">{c.from}</span>}
                <span className="font-semibold">{c.to}</span>
              </dd>
            </div>
          )
        })}
      </dl>

      {card.warnings.length > 0 && (
        <div className={`${px} py-1.5 bg-[var(--color-warning)]/10 text-[var(--color-warning)] text-[11px] space-y-1`}>
          {card.warnings.map((w, i) => (
            <div key={i} className="flex gap-1.5">
              <TriangleAlert className="w-3.5 h-3.5 mt-px shrink-0" /> {w}
            </div>
          ))}
        </div>
      )}

      <div className={`${px} py-1.5 border-t border-[var(--color-border)] flex items-center justify-end gap-1.5`}>
        {active ? (
          <>
            <button
              type="button"
              onClick={onCancel}
              disabled={state.state === 'working'}
              className="px-2.5 py-1 rounded border border-[var(--color-border)] text-[var(--color-text)] hover:bg-gray-100 flex items-center gap-1 disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={state.state === 'working'}
              className="px-2.5 py-1 rounded bg-[var(--color-success)] text-white hover:opacity-90 flex items-center gap-1 disabled:opacity-60"
            >
              {state.state === 'working' ? (
                <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Confirm
            </button>
          </>
        ) : (
          <span
            className={`text-[11px] font-medium ${
              state.state === 'done'
                ? 'text-[var(--color-success)]'
                : state.state === 'failed'
                  ? 'text-[var(--color-danger)]'
                  : 'text-[var(--color-muted)]'
            }`}
          >
            {state.state === 'done' && `✓ ${state.message ?? 'Saved.'}`}
            {state.state === 'failed' && (state.message ?? 'Failed.')}
            {state.state === 'cancelled' && 'Cancelled. Nothing changed.'}
          </span>
        )}
      </div>
    </div>
  )
}
