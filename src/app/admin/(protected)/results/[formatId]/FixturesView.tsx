'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarClock, CheckCircle2, LoaderCircle, MapPin, Pencil, Printer, Send, Trash2, X } from 'lucide-react'
import type { FixtureRow } from '@/lib/fixtures/data'
import { deleteDrawAction, publishDrawAction, updateFixtureAction, type ActionResult } from '../actions'

const IST = 'Asia/Kolkata'

/** ISO → "YYYY-MM-DDTHH:mm" in IST for a datetime-local input. */
function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

function showWhen(iso: string | null) {
  if (!iso) return null
  return new Date(iso).toLocaleString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
}

export default function FixturesView({
  formatId,
  format,
  fixtures,
  names,
  canDelete,
  locked,
  title,
}: {
  formatId: string
  format: 'knockout' | 'league'
  fixtures: FixtureRow[]
  names: Record<string, string>
  canDelete: boolean
  locked: boolean
  title: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  const unpublished = fixtures.filter((f) => !f.published).length
  const drawCode = fixtures[0]?.draw_seed

  function run(fn: () => Promise<ActionResult>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    setMessage(null)
    startTransition(async () => {
      const res = await fn()
      setMessage(res.ok ? { ok: true, text: res.message } : { ok: false, text: res.error })
      if (res.ok) {
        setEditing(null)
        router.refresh()
      }
    })
  }

  const rounds = [...new Set(fixtures.map((f) => f.round_no))].sort((a, b) => a - b)

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <span
          className={`text-xs px-2 py-1 rounded font-semibold ${
            unpublished ? 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]' : 'bg-[var(--color-success)]/10 text-[var(--color-success)]'
          }`}
        >
          {unpublished ? `Draft: not visible to colleges (${unpublished} unpublished)` : 'Published'}
        </span>
        {drawCode && <span className="text-xs text-[var(--color-muted)]">Draw code <span className="font-mono">{drawCode}</span></span>}
        <div className="flex-1" />
        {unpublished > 0 && !locked && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => publishDrawAction(formatId), 'Publish these fixtures? After publishing, every change needs a reason and an approver (KSLU §1.6).')}
            className="px-3 py-1.5 rounded bg-[var(--color-success)] text-white text-sm flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-4 h-4" /> Publish fixtures
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => deleteDrawAction(formatId), 'Delete this draft draw? You can then make a new draw.')}
            className="px-3 py-1.5 rounded border border-[var(--color-danger)]/40 text-[var(--color-danger)] text-sm flex items-center gap-1.5 hover:bg-[var(--color-danger)]/10 disabled:opacity-60"
          >
            <Trash2 className="w-4 h-4" /> Delete draft
          </button>
        )}
        <button type="button" onClick={() => window.print()} className="px-3 py-1.5 rounded border border-[var(--color-border)] text-sm flex items-center gap-1.5 hover:bg-gray-100">
          <Printer className="w-4 h-4" /> Print
        </button>
        {pending && <LoaderCircle className="w-4 h-4 animate-spin text-[var(--color-muted)]" />}
      </div>

      {message && (
        <div className={`p-2.5 rounded text-sm print:hidden ${message.ok ? 'bg-[var(--color-success)]/10 text-[var(--color-success)]' : 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]'}`}>
          {message.text}
        </div>
      )}

      <h2 className="hidden print:block text-lg font-bold">{title}: Fixtures</h2>

      {/* Bracket (knockout) or rounds (league) */}
      <div className={format === 'knockout' ? 'flex gap-4 overflow-x-auto pb-2 print:overflow-visible print:flex-wrap' : 'space-y-4'}>
        {rounds.map((r) => {
          const list = fixtures.filter((f) => f.round_no === r).sort((a, b) => Number(a.is_third_place) - Number(b.is_third_place) || a.match_no - b.match_no)
          const label = list.find((f) => !f.is_third_place)?.round_name ?? list[0]?.round_name ?? `Round ${r}`
          return (
            <section key={r} className={format === 'knockout' ? 'min-w-[16rem] w-64 shrink-0 space-y-2' : 'space-y-2'}>
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-kslu-maroon)]">{label}</h3>
              <div className={format === 'knockout' ? 'space-y-2' : 'grid grid-cols-1 md:grid-cols-2 gap-2'}>
                {list.map((f) => (
                  <MatchCard
                    key={f.id}
                    f={f}
                    names={names}
                    editing={editing === f.id}
                    onEdit={() => setEditing(editing === f.id ? null : f.id)}
                    locked={locked}
                    pending={pending}
                    onSave={(v) => run(() => updateFixtureAction({ fixtureId: f.id, ...v }))}
                  />
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function MatchCard({
  f,
  names,
  editing,
  onEdit,
  onSave,
  locked,
  pending,
}: {
  f: FixtureRow
  names: Record<string, string>
  editing: boolean
  onEdit: () => void
  onSave: (v: { scheduledAt: string; venue: string; reason?: string; approvedBy?: string }) => void
  locked: boolean
  pending: boolean
}) {
  const [when, setWhen] = useState(toLocalInput(f.scheduled_at))
  const [venue, setVenue] = useState(f.venue ?? '')
  const [reason, setReason] = useState('')
  const [approvedBy, setApprovedBy] = useState('')

  const team = (id: string | null, seed: number | null, side: 'A' | 'B') => {
    const won = f.winner_side === side && f.status !== 'bye'
    return (
      <div className={`flex items-center gap-1.5 ${won ? 'font-bold' : ''}`}>
        <span className="w-5 text-[10px] text-[var(--color-kslu-gold)] font-bold">{seed ? `S${seed}` : ''}</span>
        {id ? (
          <span className="truncate">{names[id] ?? 'Unknown college'}</span>
        ) : f.status === 'bye' ? (
          <span className="italic text-[var(--color-muted)]">BYE</span>
        ) : (
          <span className="italic text-[var(--color-muted)]">Winner of previous match</span>
        )}
        {won && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0" />}
      </div>
    )
  }

  return (
    <div className={`rounded-md border text-sm bg-white ${f.status === 'bye' ? 'border-dashed border-[var(--color-border)] opacity-75' : 'border-[var(--color-border)]'}`}>
      <div className="px-2.5 pt-1.5 flex items-center justify-between text-[10px] uppercase font-semibold text-[var(--color-muted)]">
        <span>
          {f.is_third_place ? 'Third place' : `Match ${f.match_no}`}
          {f.status === 'bye' && ' · bye'}
        </span>
        {!locked && f.status !== 'bye' && (
          <button type="button" onClick={onEdit} className="print:hidden p-0.5 hover:text-[var(--color-kslu-saffron)]" title="Edit date, time and venue">
            {editing ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
      <div className="px-2.5 py-1 space-y-0.5">
        {team(f.side_a_college_id, f.seed_a, 'A')}
        {team(f.side_b_college_id, f.seed_b, 'B')}
      </div>
      {(f.scheduled_at || f.venue) && !editing && (
        <div className="px-2.5 pb-1.5 text-[11px] text-[var(--color-muted)] space-y-0.5">
          {f.scheduled_at && (
            <div className="flex items-center gap-1">
              <CalendarClock className="w-3 h-3" /> {showWhen(f.scheduled_at)}
            </div>
          )}
          {f.venue && (
            <div className="flex items-center gap-1">
              <MapPin className="w-3 h-3" /> {f.venue}
            </div>
          )}
          {f.change_reason && <div className="italic">Changed: {f.change_reason} (approved by {f.change_approved_by})</div>}
        </div>
      )}
      {editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            onSave({ scheduledAt: when, venue, reason, approvedBy })
          }}
          className="px-2.5 pb-2.5 pt-1 space-y-1.5 border-t border-[var(--color-border)] print:hidden"
        >
          <label className="block text-[11px] text-[var(--color-muted)]">
            Date &amp; time (IST)
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="mt-0.5 w-full text-sm border border-[var(--color-border)] rounded px-1.5 py-1" />
          </label>
          <label className="block text-[11px] text-[var(--color-muted)]">
            Venue / court
            <input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={200} className="mt-0.5 w-full text-sm border border-[var(--color-border)] rounded px-1.5 py-1" />
          </label>
          {f.published && (
            <>
              <p className="text-[11px] text-[var(--color-warning)]">Published fixture: KSLU requires a reason and approval for changes.</p>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for change" maxLength={300} className="w-full text-sm border border-[var(--color-border)] rounded px-1.5 py-1" />
              <input value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} placeholder="Approved by (e.g. Organizing Committee)" maxLength={120} className="w-full text-sm border border-[var(--color-border)] rounded px-1.5 py-1" />
            </>
          )}
          <button type="submit" disabled={pending} className="w-full py-1 rounded bg-[var(--color-kslu-maroon)] text-white text-xs disabled:opacity-60">
            Save
          </button>
        </form>
      )}
    </div>
  )
}
