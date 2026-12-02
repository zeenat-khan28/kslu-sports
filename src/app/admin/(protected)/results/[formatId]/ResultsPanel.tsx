'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, ChevronDown, ChevronRight, CircleAlert, Gavel, LoaderCircle, Send, ShieldCheck, TriangleAlert, Undo2 } from 'lucide-react'
import {
  KSLU_ATHLETICS_EVENTS,
  validateScore,
  validateChessEvent,
  type RuleProfile,
  type ScoreSheet,
  type ValidationResult,
  type ChessRules,
  type SetRules,
  type TieRules,
  type CricketRules,
  type BasketballRules,
  type YogaRules,
} from '@/lib/scoring'
import {
  saveScoreAction,
  verifyScoreAction,
  rejectScoreAction,
  revokeScoreAction,
  publishResultsAction,
  fileProtestAction,
  decideProtestAction,
  type ActionResult,
} from '../score-actions'
import { RallyForm, TieForm, BasketballForm, FootballForm, KabaddiForm, CricketForm, ChessRoundForm, ResultsListForm, YogaForm, type Sheet, type Person, type College } from './ScoreForms'

export type SlotRow = {
  id: string
  version: number
  status: string
  sheet: Sheet
  validation: { errors?: { message: string; path?: string }[]; warnings?: { message: string; path?: string }[] }
  outcome: { summary?: string } | null
  under_protest: boolean
  rejection_reason: string | null
  correction_reason: string | null
  entered_by: string | null
}

export type Slot = {
  key: string
  title: string
  subtitle?: string
  fixtureId: string | null
  subEvent: string | null
  sides?: { A: string; B: string; Aid: string; Bid: string }
  latest: SlotRow | null
  active: SlotRow | null
  stale?: boolean
  /** Chess: pairings of the earlier rounds, so the live check sees repeats and second byes. */
  priorRounds?: unknown[][]
  protests: {
    id: string
    college: string
    filed_at: string
    receipt: string
    grounds: string
    status: string
    decision: string | null
    decided_by: string | null
  }[]
}

const STATUS: Record<string, { label: string; cls: string }> = {
  none: { label: 'No score', cls: 'bg-gray-100 text-[var(--color-muted)]' },
  draft: { label: 'Draft', cls: 'bg-gray-100 text-[var(--color-text)]' },
  submitted: { label: 'Awaiting verification', cls: 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]' },
  verified: { label: 'Verified', cls: 'bg-[var(--color-success)]/10 text-[var(--color-success)]' },
  published: { label: 'Published', cls: 'bg-[var(--color-success)] text-white' },
  rejected: { label: 'Sent back', cls: 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]' },
  superseded: { label: 'Revoked', cls: 'bg-gray-100 text-[var(--color-muted)]' },
}

export default function ResultsPanel({
  formatId,
  profile,
  knockout,
  slots,
  people,
  colleges,
  locked,
  verifiedCount,
  canAddRound,
  gender,
}: {
  formatId: string
  profile: RuleProfile
  gender: 'Men' | 'Women'
  knockout: boolean
  slots: Slot[]
  people: Person[]
  colleges: College[]
  locked: boolean
  verifiedCount: number
  canAddRound: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [extraRounds, setExtraRounds] = useState(0)

  const run = (fn: () => Promise<ActionResult>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setMsg(null)
    start(async () => {
      const r = await fn()
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error })
      if (r.ok) router.refresh()
    })
  }

  // Chess: allow opening the next round.
  const allSlots = useMemo(() => {
    if (profile.kind !== 'chess') return slots
    const next = slots.length + 1
    const extra: Slot[] = Array.from({ length: canAddRound ? extraRounds : 0 }, (_, i) => ({
      key: `sub:round-${next + i}`,
      title: `Round ${next + i}`,
      fixtureId: null,
      subEvent: `round-${next + i}`,
      latest: null,
      active: null,
      priorRounds: slots.map((x) => ((x.latest?.sheet?.pairings ?? []) as unknown[])),
      protests: [],
    }))
    return [...slots, ...extra]
  }, [slots, extraRounds, profile.kind, canAddRound])

  return (
    <section className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg">
      <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-[var(--color-kslu-maroon)]">Score marking</h2>
        <span className="text-xs text-[var(--color-muted)]">Enter → submit → verify → publish. Every score is checked against the KSLU rules.</span>
        <div className="flex-1" />
        {verifiedCount > 0 && !locked && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => publishResultsAction(formatId), `Publish ${verifiedCount} verified result(s) and the standings?`)}
            className="px-3 py-1.5 rounded bg-[var(--color-success)] text-white text-sm flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-4 h-4" /> Publish {verifiedCount} verified
          </button>
        )}
        {pending && <LoaderCircle className="w-4 h-4 animate-spin text-[var(--color-muted)]" />}
      </div>
      {msg && (
        <div className={`mx-4 mt-3 p-2.5 rounded text-sm ${msg.ok ? 'bg-[var(--color-success)]/10 text-[var(--color-success)]' : 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]'}`}>{msg.text}</div>
      )}
      {allSlots.length === 0 && <p className="p-4 text-sm text-[var(--color-muted)]">No matches ready for scoring yet (make and publish the draw first).</p>}
      <ul className="divide-y divide-[var(--color-border)]">
        {allSlots.map((s) => {
          const st = s.latest?.status ?? 'none'
          const isOpen = open === s.key
          return (
            <li key={s.key}>
              <button type="button" onClick={() => setOpen(isOpen ? null : s.key)} className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-gray-50">
                {isOpen ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{s.title}</div>
                  <div className="text-xs text-[var(--color-muted)] truncate">{s.active?.outcome?.summary ?? s.latest?.outcome?.summary ?? s.subtitle ?? ''}</div>
                </div>
                {s.stale && <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--color-danger)]/10 text-[var(--color-danger)]">Teams changed</span>}
                {s.protests.some((p) => p.status === 'pending') && <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--color-danger)]/10 text-[var(--color-danger)]">Under protest</span>}
                {s.active && s.latest && s.active.id !== s.latest.id && <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--color-warning)]/10 text-[var(--color-warning)]">Correction pending</span>}
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${STATUS[st]?.cls ?? ''}`}>{STATUS[st]?.label ?? st}</span>
              </button>
              {isOpen && (
                <div className="px-4 pb-4">
                  <ScoreEditor
                    key={`${s.key}-${s.latest?.id ?? 'new'}-${s.latest?.status ?? ''}`}
                    formatId={formatId}
                    slot={s}
                    profile={profile}
                    knockout={knockout}
                    people={people}
                    colleges={colleges}
                    locked={locked}
                    pending={pending}
                    run={run}
                    gender={gender}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {profile.kind === 'chess' && canAddRound && !locked && (
        <div className="px-4 py-3 border-t border-[var(--color-border)]">
          <button type="button" onClick={() => setExtraRounds((n) => n + 1)} className="text-sm text-[var(--color-kslu-maroon)] hover:underline">
            + Add round {allSlots.length + 1}
          </button>
        </div>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------
// One score sheet: form + live rule check + actions
// ---------------------------------------------------------------------------

/** Replaces college/athlete ids in engine text with names. */
function nameIds(text: string, colleges: College[], people: Person[]) {
  const m = new Map<string, string>([...colleges.map((c) => [c.id, c.name] as const), ...people.map((p) => [p.id, p.name] as const)])
  return text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (id) => m.get(id) ?? 'Unknown')
}

function emptySheet(profile: RuleProfile, slot: Slot): Sheet {
  switch (profile.kind) {
    case 'volleyball':
    case 'throwball':
      return { sets: [[null, null], [null, null]] }
    case 'badminton':
    case 'table_tennis':
    case 'tennikoit':
      return { rubbers: [] }
    case 'basketball':
      return { periods: Array.from({ length: profile.rules.periods }, () => [null, null]) }
    case 'football':
    case 'kabaddi':
      return { full_time: [null, null] }
    case 'cricket':
      return { innings: [{ batting: 'A' }, { batting: 'B' }] }
    case 'chess':
      return { pairings: [] }
    case 'yoga':
      return { competitors: [], team: slot.subEvent === 'team' }
    default:
      return { results: [] }
  }
}

function ScoreEditor({
  formatId,
  slot,
  profile,
  knockout,
  people,
  colleges,
  locked,
  pending,
  run,
  gender,
}: {
  formatId: string
  slot: Slot
  gender: 'Men' | 'Women'
  profile: RuleProfile
  knockout: boolean
  people: Person[]
  colleges: College[]
  locked: boolean
  pending: boolean
  run: (fn: () => Promise<ActionResult>, confirmText?: string) => void
}) {
  const editableStatus = !slot.latest || ['draft', 'submitted', 'rejected', 'superseded'].includes(slot.latest.status)
  const baseSheet = slot.latest && slot.latest.status !== 'superseded' ? slot.latest.sheet : slot.active?.sheet
  const [sheet, setSheet] = useState<Sheet>(() => structuredClone(baseSheet ?? emptySheet(profile, slot)))
  const [correcting, setCorrecting] = useState(false)
  const [reason, setReason] = useState(slot.latest?.correction_reason ?? '')
  const [rejectReason, setRejectReason] = useState('')

  const labels = { A: slot.sides?.A ?? 'Team A', B: slot.sides?.B ?? 'Team B' }
  const canEdit = !locked && (editableStatus || correcting)
  const needsReason = !!slot.active && (slot.latest?.id === slot.active.id ? correcting : true)

  // Live check with the same engine the server uses (server re-checks with full data).
  const live: ValidationResult = useMemo(() => {
    if (profile.kind === 'chess') {
      return validateChessEvent({ entrants: colleges.map((c) => c.id), rounds: [...(slot.priorRounds ?? []).map((p) => ({ pairings: p as never })), { pairings: (sheet.pairings ?? []) as never }] }, (profile as { rules: ChessRules }).rules)
    }
    const s = profile.kind === 'athletics' ? { ...sheet, event: slot.subEvent } : sheet
    const eligible: Record<string, string[]> = {}
    const athleteCollege: Record<string, string> = {}
    for (const p of people) {
      ;(eligible[p.college_id] ??= []).push(p.id)
      athleteCollege[p.id] = p.college_id
    }
    return validateScore(profile, s as ScoreSheet, {
      labels,
      knockout,
      athletics: { gender, eligible: people.length ? eligible : undefined, athleteCollege },
    })
    // labels derive from slot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, profile, knockout, people, colleges, slot.subEvent, slot.priorRounds, gender])

  const save = (submit: boolean) =>
    run(() => saveScoreAction({ formatId, fixtureId: slot.fixtureId, subEvent: slot.subEvent, sheet, submit, correctionReason: needsReason ? reason : undefined }))

  const form = (() => {
    const p = profile
    const props = { sheet, onChange: setSheet, labels }
    switch (p.kind) {
      case 'volleyball':
      case 'throwball':
        return <RallyForm {...props} rules={p.match as SetRules} />
      case 'badminton':
      case 'table_tennis':
      case 'tennikoit':
        return <TieForm {...props} rules={p.tie as TieRules} />
      case 'basketball':
        return <BasketballForm {...props} periods={(p.rules as BasketballRules).periods} />
      case 'football':
        return <FootballForm {...props} knockout={knockout} />
      case 'kabaddi':
        return <KabaddiForm {...props} knockout={knockout} />
      case 'cricket':
        return <CricketForm {...props} maxOvers={(p.rules as CricketRules).max_overs} />
      case 'chess':
        return <ChessRoundForm sheet={sheet} onChange={setSheet} colleges={colleges} boards={(p.rules as ChessRules).boards} />
      case 'athletics': {
        const def = KSLU_ATHLETICS_EVENTS.find((e) => e.key === slot.subEvent)
        const isTime = def?.kind === 'track' || def?.kind === 'relay'
        return <ResultsListForm sheet={sheet} onChange={setSheet} people={people} colleges={colleges} relay={def?.kind === 'relay'} markLabel={isTime ? 'Time in seconds or m:ss.xx' : 'Distance/height in metres'} />
      }
      case 'cross_country':
        return <ResultsListForm sheet={sheet} onChange={setSheet} people={people} colleges={colleges} markLabel="Time (m:ss or seconds)" />
      case 'yoga':
        return <YogaForm sheet={{ ...sheet, team: slot.subEvent === 'team' }} onChange={(s) => setSheet({ ...s, team: slot.subEvent === 'team' })} people={people} colleges={colleges} judges={(p.rules as YogaRules).judges} />
    }
  })()

  return (
    <div className="space-y-3 border border-[var(--color-border)] rounded-lg p-3 bg-[var(--color-background)]">
      {slot.latest?.status === 'rejected' && slot.latest.rejection_reason && (
        <div className="p-2 rounded bg-[var(--color-danger)]/10 text-[var(--color-danger)] text-xs">Sent back: {slot.latest.rejection_reason}</div>
      )}
      {slot.stale && (
        <div className="p-2 rounded bg-[var(--color-danger)]/10 text-[var(--color-danger)] text-xs">
          The teams in this match changed after an earlier result was corrected. Revoke this result and enter the score for the current teams.
        </div>
      )}
      {slot.active && !correcting && slot.latest?.id === slot.active.id && (
        <div className="p-2 rounded bg-[var(--color-success)]/10 text-[var(--color-success)] text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {slot.active.outcome?.summary ?? 'Result recorded'} ({slot.active.status}, version {slot.active.version})
        </div>
      )}

      <fieldset disabled={!canEdit} className={canEdit ? '' : 'opacity-80'}>
        {form}
      </fieldset>

      {/* Live rule check */}
      {canEdit && (
        <div className="space-y-1">
          {live.errors.map((e, i) => (
            <div key={`e${i}`} className="text-xs text-[var(--color-danger)] flex gap-1.5">
              <CircleAlert className="w-3.5 h-3.5 shrink-0 mt-px" /> {e.message}
            </div>
          ))}
          {live.warnings.map((w, i) => (
            <div key={`w${i}`} className="text-xs text-[var(--color-warning)] flex gap-1.5">
              <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-px" /> {w.message}
            </div>
          ))}
          {live.ok && live.outcome && <div className="text-xs text-[var(--color-success)] font-medium">✓ {nameIds(live.outcome.summary, colleges, people)}</div>}
        </div>
      )}

      {/* Actions */}
      {!locked && (
        <div className="flex flex-wrap items-end gap-2 pt-1 border-t border-[var(--color-border)]">
          {canEdit && needsReason && (
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for correcting a verified result (required)" className="flex-1 min-w-60 text-sm border border-[var(--color-border)] rounded px-2 py-1" maxLength={300} />
          )}
          {canEdit && (
            <>
              <button type="button" disabled={pending} onClick={() => save(false)} className="px-3 py-1.5 rounded border border-[var(--color-border)] text-sm hover:bg-white">
                Save draft
              </button>
              <button type="button" disabled={pending || !live.ok} onClick={() => save(true)} className="px-3 py-1.5 rounded bg-[var(--color-kslu-maroon)] text-white text-sm disabled:opacity-50">
                Submit for verification
              </button>
            </>
          )}
          {slot.latest?.status === 'submitted' && (
            <>
              <button type="button" disabled={pending} onClick={() => run(() => verifyScoreAction(slot.latest!.id), 'Verify this score? Winners advance and points update.')} className="px-3 py-1.5 rounded bg-[var(--color-success)] text-white text-sm flex items-center gap-1">
                <ShieldCheck className="w-4 h-4" /> Verify
              </button>
              <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason to send back" className="text-sm border border-[var(--color-border)] rounded px-2 py-1 w-48" />
              <button type="button" disabled={pending || !rejectReason.trim()} onClick={() => run(() => rejectScoreAction(slot.latest!.id, rejectReason))} className="px-3 py-1.5 rounded border border-[var(--color-danger)]/40 text-[var(--color-danger)] text-sm disabled:opacity-50">
                Send back
              </button>
            </>
          )}
          {slot.active && slot.latest?.id === slot.active.id && !correcting && (
            <>
              <button type="button" onClick={() => setCorrecting(true)} className="px-3 py-1.5 rounded border border-[var(--color-border)] text-sm">
                Correct result
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  const r = window.prompt('Reason for revoking this result (required):')
                  if (r?.trim()) run(() => revokeScoreAction(slot.active!.id, r))
                }}
                className="px-3 py-1.5 rounded border border-[var(--color-danger)]/40 text-[var(--color-danger)] text-sm flex items-center gap-1"
              >
                <Undo2 className="w-4 h-4" /> Revoke
              </button>
            </>
          )}
        </div>
      )}

      {slot.fixtureId && slot.sides && <Protests formatId={formatId} slot={slot} locked={locked} pending={pending} run={run} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Protests (KSLU §1.5)
// ---------------------------------------------------------------------------

function Protests({ formatId, slot, locked, pending, run }: { formatId: string; slot: Slot; locked: boolean; pending: boolean; run: (fn: () => Promise<ActionResult>, c?: string) => void }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ collegeId: slot.sides!.Aid, matchEndedAt: '', filedAt: '', receiptNo: '', grounds: '' })
  const [decide, setDecide] = useState<{ id: string; status: 'upheld' | 'rejected'; decision: string; decidedBy: string } | null>(null)
  const input = 'text-sm border border-[var(--color-border)] rounded px-2 py-1'
  return (
    <div className="pt-2 border-t border-[var(--color-border)] text-sm">
      <div className="flex items-center gap-2">
        <Gavel className="w-4 h-4 text-[var(--color-muted)]" />
        <span className="text-xs text-[var(--color-muted)]">Protests: in writing within 30 minutes of the match, fee Rs. 5,000 (KSLU §1.5)</span>
        {!locked && (
          <button type="button" onClick={() => setOpen(!open)} className="text-xs text-[var(--color-kslu-maroon)] hover:underline ml-auto">
            {open ? 'Cancel' : 'Record a protest'}
          </button>
        )}
      </div>
      {slot.protests.map((p) => (
        <div key={p.id} className="mt-2 p-2 rounded border border-[var(--color-border)] bg-white text-xs space-y-1">
          <div>
            <strong>{p.college}</strong> · filed {new Date(p.filed_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · receipt {p.receipt} ·{' '}
            <span className={p.status === 'pending' ? 'text-[var(--color-danger)] font-semibold' : 'text-[var(--color-muted)]'}>{p.status}</span>
          </div>
          <div className="text-[var(--color-muted)]">{p.grounds}</div>
          {p.decision && <div>Decision: {p.decision} ({p.decided_by})</div>}
          {p.status === 'pending' && !locked && (
            decide?.id === p.id ? (
              <div className="flex flex-wrap gap-1.5 items-center">
                <select value={decide.status} onChange={(e) => setDecide({ ...decide, status: e.target.value as 'upheld' | 'rejected' })} className={input}>
                  <option value="rejected">Rejected</option>
                  <option value="upheld">Upheld</option>
                </select>
                <input value={decide.decision} onChange={(e) => setDecide({ ...decide, decision: e.target.value })} placeholder="Decision" className={`${input} flex-1 min-w-40`} />
                <input value={decide.decidedBy} onChange={(e) => setDecide({ ...decide, decidedBy: e.target.value })} placeholder="Decided by" className={`${input} w-40`} />
                <button type="button" disabled={pending} onClick={() => run(() => decideProtestAction({ formatId, protestId: p.id, ...decide }))} className="px-2 py-1 rounded bg-[var(--color-kslu-maroon)] text-white">
                  Save decision
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setDecide({ id: p.id, status: 'rejected', decision: '', decidedBy: 'KSLU Sports Committee' })} className="text-[var(--color-kslu-maroon)] hover:underline">
                Record committee decision
              </button>
            )
          )}
        </div>
      ))}
      {open && (
        <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2">
          <select value={f.collegeId} onChange={(e) => setF({ ...f, collegeId: e.target.value })} className={input}>
            <option value={slot.sides!.Aid}>{slot.sides!.A}</option>
            <option value={slot.sides!.Bid}>{slot.sides!.B}</option>
          </select>
          <input value={f.receiptNo} onChange={(e) => setF({ ...f, receiptNo: e.target.value })} placeholder="Fee receipt no. (Rs. 5,000)" className={input} />
          <label className="text-xs text-[var(--color-muted)]">
            Match ended (IST)
            <input type="datetime-local" value={f.matchEndedAt} onChange={(e) => setF({ ...f, matchEndedAt: e.target.value })} className={`${input} w-full`} />
          </label>
          <label className="text-xs text-[var(--color-muted)]">
            Protest filed (IST)
            <input type="datetime-local" value={f.filedAt} onChange={(e) => setF({ ...f, filedAt: e.target.value })} className={`${input} w-full`} />
          </label>
          <textarea value={f.grounds} onChange={(e) => setF({ ...f, grounds: e.target.value })} placeholder="Grounds of the protest" className={`${input} md:col-span-2`} rows={2} />
          <button type="button" disabled={pending} onClick={() => run(() => fileProtestAction({ formatId, fixtureId: slot.fixtureId!, ...f }))} className="md:col-span-2 px-3 py-1.5 rounded bg-[var(--color-kslu-maroon)] text-white text-sm">
            Save protest
          </button>
        </div>
      )}
    </div>
  )
}
