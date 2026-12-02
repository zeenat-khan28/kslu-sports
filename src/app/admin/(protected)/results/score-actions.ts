'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin, type AdminIdentity } from '@/lib/agent/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { KSLU_ATHLETICS_EVENTS, resolveEventRules, validateScore, type ScoreSheet, type ScoreContext, type ValidationResult, type AthleteResult } from '@/lib/scoring'
import { validateChessEvent, type ChessRules, type ChessSheet } from '@/lib/scoring'
import { loadScoringData, latestBySlot, activeBySlot, slotKey, outcomesFrom, fixtureStates, recomputeEvent, type ScoringData, type ScoreRow } from '@/lib/results/server'
import { conflictsIfApplied, isValidPointsSetting } from '@/lib/results/compute'
import { currentSeason, listEventFormats, type Db } from '@/lib/fixtures/data'

export type ActionResult = { ok: true; message: string } | { ok: false; error: string }
const fail = (error: string): ActionResult => ({ ok: false, error })

async function audit(db: Db, admin: AdminIdentity, action: string, entity: string, entityId: string | null, before: unknown, after: unknown, reason?: string) {
  const { error } = await db.from('audit_log').insert({ actor_type: 'admin', actor_id: admin.adminId, action, entity, entity_id: entityId, before, after, reason: reason ?? null })
  if (error) console.error('Audit log failed', error)
}

function refresh(formatId?: string) {
  revalidatePath('/admin/results')
  revalidatePath('/admin/results/master-chart')
  if (formatId) revalidatePath(`/admin/results/${formatId}`)
}

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Unexpected error.')

// ---------------------------------------------------------------------------
// Validation context (same engine as the browser, plus server-only data)
// ---------------------------------------------------------------------------

const SUB_EVENTS: Record<string, (s: string) => boolean> = {
  athletics: (s) => KSLU_ATHLETICS_EVENTS.some((e) => e.key === s),
  cross_country: (s) => s === 'race',
  yoga: (s) => s === 'individual' || s === 'team',
  chess: (s) => /^round-([1-9]|[1-2][0-9]|30)$/.test(s),
}

/** Runs the rules engine for one slot. Exported for the browser? No: the browser imports the engine directly. */
function validateSlot(data: ScoringData, fixtureId: string | null, subEvent: string | null, sheet: ScoreSheet): ValidationResult {
  const rules = data.detail.rules!
  const kind = rules.profile.kind
  const names = data.detail.collegeNames

  if (kind === 'chess') {
    const round = Number(subEvent!.slice(6))
    const latest = latestBySlot(data.scores)
    const rounds: ChessSheet['rounds'] = []
    for (let r = 1; r <= round; r++) {
      if (r === round) rounds.push({ pairings: ((sheet as { pairings?: unknown }).pairings ?? []) as ChessSheet['rounds'][number]['pairings'] })
      else {
        const row = latest.get(`sub:round-${r}`)
        if (!row || row.status === 'rejected' || row.status === 'superseded') {
          return { ok: false, errors: [{ level: 'error', code: 'ROUND_MISSING', message: `Enter round ${r} before round ${round}.` }], warnings: [] }
        }
        rounds.push({ pairings: (row.sheet.pairings ?? []) as ChessSheet['rounds'][number]['pairings'] })
      }
    }
    return validateChessEvent({ entrants: data.detail.confirmed.map((c) => c.id), rounds }, (rules.profile as { rules: ChessRules }).rules)
  }

  const ctx: ScoreContext = { knockout: data.detail.format.format !== 'league' }
  if (fixtureId) {
    const f = data.detail.fixtures.find((x) => x.id === fixtureId)!
    ctx.labels = { A: names[f.side_a_college_id ?? ''] ?? 'Team A', B: names[f.side_b_college_id ?? ''] ?? 'Team B' }
  }
  if (kind === 'athletics' || kind === 'cross_country') {
    const eligible: Record<string, string[]> = {}
    const athleteCollege: Record<string, string> = {}
    for (const p of data.players) {
      ;(eligible[p.college_id] ??= []).push(p.id)
      athleteCollege[p.id] = p.college_id
    }
    const eventsEntered: Record<string, number> = {}
    if (kind === 'athletics') {
      for (const [k, row] of latestBySlot(data.scores)) {
        if (k === `sub:${subEvent}` || row.status === 'rejected' || row.status === 'superseded') continue
        const def = KSLU_ATHLETICS_EVENTS.find((e) => e.key === row.sub_event)
        if (!def || def.kind === 'relay') continue
        for (const r of (row.sheet.results ?? []) as AthleteResult[]) eventsEntered[r.athlete] = (eventsEntered[r.athlete] ?? 0) + 1
      }
    }
    ctx.athletics = { gender: rules.gender, eligible, athleteCollege, eventsEntered }
  }
  return validateScore(rules.profile, sheet, ctx)
}

// ---------------------------------------------------------------------------
// Save / submit
// ---------------------------------------------------------------------------

export type SaveScoreInput = {
  formatId: string
  fixtureId?: string | null
  subEvent?: string | null
  sheet: Record<string, unknown>
  submit: boolean
  correctionReason?: string
}

export async function saveScoreAction(input: SaveScoreInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can enter scores.')
  const db = createAdminClient()
  let data: ScoringData | null
  try {
    data = await loadScoringData(db, input.formatId)
  } catch (e) {
    return fail(errText(e))
  }
  if (!data || !data.detail.rules) return fail('Event not found.')
  if (data.detail.season.status === 'locked') return fail(`Season ${data.detail.season.name} is locked.`)

  const kind = data.detail.rules.profile.kind
  const fixtureId = input.fixtureId || null
  const subEvent = input.subEvent || null
  if (fixtureId) {
    const f = data.detail.fixtures.find((x) => x.id === fixtureId)
    if (!f) return fail('Match not found in this event.')
    if (f.status === 'bye') return fail('This is a bye. There is no match to score.')
    if (!f.side_a_college_id || !f.side_b_college_id) return fail('Both teams must be known before entering a score.')
  } else {
    if (!subEvent || !SUB_EVENTS[kind]?.(subEvent)) return fail('Unknown results sheet for this event.')
  }
  if (!input.sheet || typeof input.sheet !== 'object' || Array.isArray(input.sheet)) return fail('Invalid score sheet.')
  if (JSON.stringify(input.sheet).length > 200_000) return fail('Score sheet is too large.')

  const sheet = (kind === 'athletics' ? { ...input.sheet, event: subEvent } : input.sheet) as ScoreSheet
  const validation = validateSlot(data, fixtureId, subEvent, sheet)
  if (input.submit && !validation.ok) return fail(`Cannot submit: ${validation.errors.map((e) => e.message).join(' ')}`)

  const f = fixtureId ? data.detail.fixtures.find((x) => x.id === fixtureId)! : null
  const outcome = validation.outcome
    ? { ...validation.outcome, sides: f ? { A: f.side_a_college_id, B: f.side_b_college_id } : null }
    : null
  const key = slotKey({ fixture_id: fixtureId, sub_event: subEvent })
  const latest = latestBySlot(data.scores).get(key)
  const active = activeBySlot(data.scores).get(key)
  const now = new Date().toISOString()
  const reason = input.correctionReason?.trim().slice(0, 300) || null

  const values = {
    sheet,
    rule_profile: data.detail.rules.profile,
    validation: { errors: validation.errors, warnings: validation.warnings },
    outcome,
    status: input.submit ? 'submitted' : 'draft',
    submitted_at: input.submit ? now : null,
    entered_by: admin.adminId,
  }

  if (latest && (latest.status === 'draft' || latest.status === 'submitted')) {
    if (active && !reason && !latest.correction_reason) return fail('This changes a verified result: give the reason for the correction.')
    const { error } = await db.from('match_scores').update({ ...values, correction_reason: reason ?? latest.correction_reason }).eq('id', latest.id)
    if (error) return fail(`Could not save: ${error.message}`)
  } else {
    if (active && !reason) return fail('This changes a verified result: give the reason for the correction.')
    const { error } = await db.from('match_scores').insert({
      ...values,
      event_format_id: input.formatId,
      fixture_id: fixtureId,
      sub_event: subEvent,
      version: (latest?.version ?? 0) + 1,
      correction_reason: reason,
    })
    if (error) return fail(`Could not save: ${error.message}`)
  }
  await audit(db, admin, input.submit ? 'score.submitted' : 'score.draft_saved', 'match_scores', null, null, { format: input.formatId, slot: key, outcome: outcome?.summary ?? null, errors: validation.errors.length }, reason ?? undefined)
  refresh(input.formatId)
  return {
    ok: true,
    message: input.submit
      ? 'Submitted for verification.'
      : validation.ok
        ? 'Draft saved.'
        : `Draft saved with ${validation.errors.length} problem(s) to fix before submitting.`,
  }
}

// ---------------------------------------------------------------------------
// Verify / reject / revoke / publish
// ---------------------------------------------------------------------------

async function loadScore(db: Db, scoreId: string): Promise<ScoreRow | null> {
  const { data } = await db.from('match_scores').select('*').eq('id', scoreId).maybeSingle()
  return (data as ScoreRow) ?? null
}

function laterConflicts(data: ScoringData, row: ScoreRow, next: ScoreRow | null): string[] {
  if (!row.fixture_id) return []
  const states = fixtureStates(data.detail.fixtures)
  const outcomes = outcomesFrom(data.scores)
  const o = next?.outcome?.sides ? { winner: next.outcome.winner ?? null, sides: next.outcome.sides, special: (next.sheet?.special as { type?: string } | undefined)?.type ?? null } : null
  const ids = conflictsIfApplied(states, outcomes, row.fixture_id, o)
  return ids.map((id) => {
    const f = data.detail.fixtures.find((x) => x.id === id)
    return f ? `${f.round_name ?? `Round ${f.round_no}`} match ${f.match_no}` : id
  })
}

export async function verifyScoreAction(scoreId: string): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can verify scores.')
  const db = createAdminClient()
  const row = await loadScore(db, scoreId)
  if (!row) return fail('Score not found.')
  if (row.status !== 'submitted') return fail('Only submitted scores can be verified.')
  if (row.validation?.errors?.length) return fail('This score has rule errors and cannot be verified.')
  const data = await loadScoringData(db, row.event_format_id)
  if (!data) return fail('Event not found.')

  // Re-check with the current rules and data (e.g. eligibility may have changed since entry).
  const recheck = validateSlot(data, row.fixture_id, row.sub_event, row.sheet as ScoreSheet)
  if (!recheck.ok) return fail(`The score no longer passes the rules: ${recheck.errors.map((e) => e.message).join(' ')}`)

  const conflicts = laterConflicts(data, row, row)
  if (conflicts.length) return fail(`This would change who played in ${conflicts.join(', ')}, which already has a verified result. Revoke that result first.`)

  const previous = activeBySlot(data.scores).get(slotKey(row))
  if (previous && previous.id !== row.id) {
    const { error } = await db.from('match_scores').update({ status: 'superseded' }).eq('id', previous.id)
    if (error) return fail(error.message)
  }
  const { error } = await db
    .from('match_scores')
    .update({ status: 'verified', verified_by: admin.adminId, verified_at: new Date().toISOString(), validation: { errors: recheck.errors, warnings: recheck.warnings } })
    .eq('id', row.id)
  if (error) return fail(error.message)

  let notes: string[] = []
  try {
    notes = (await recomputeEvent(db, row.event_format_id)).notes
  } catch (e) {
    return fail(`Verified, but updating the bracket/points failed: ${errText(e)}`)
  }
  await audit(db, admin, 'score.verified', 'match_scores', row.id, previous ? { superseded: previous.id } : null, { outcome: row.outcome?.summary ?? null }, row.correction_reason ?? undefined)
  refresh(row.event_format_id)
  const selfNote = row.entered_by === admin.adminId ? ' (verified by the same admin who entered it)' : ''
  return { ok: true, message: `Verified${selfNote}. ${notes.join(' ')}`.trim() }
}

export async function rejectScoreAction(scoreId: string, reason: string): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can reject scores.')
  if (!reason?.trim()) return fail('Give a reason for sending the score back.')
  const db = createAdminClient()
  const row = await loadScore(db, scoreId)
  if (!row) return fail('Score not found.')
  if (row.status !== 'submitted') return fail('Only submitted scores can be sent back.')
  const { error } = await db.from('match_scores').update({ status: 'rejected', rejection_reason: reason.trim().slice(0, 300) }).eq('id', row.id)
  if (error) return fail(error.message)
  await audit(db, admin, 'score.rejected', 'match_scores', row.id, null, null, reason)
  refresh(row.event_format_id)
  return { ok: true, message: 'Sent back for correction.' }
}

export async function revokeScoreAction(scoreId: string, reason: string): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can revoke results.')
  if (!reason?.trim()) return fail('Give a reason for revoking this result.')
  const db = createAdminClient()
  const row = await loadScore(db, scoreId)
  if (!row) return fail('Score not found.')
  if (row.status !== 'verified' && row.status !== 'published') return fail('Only verified or published results can be revoked.')
  const data = await loadScoringData(db, row.event_format_id)
  if (!data) return fail('Event not found.')
  const conflicts = laterConflicts(data, row, null)
  if (conflicts.length) return fail(`${conflicts.join(', ')} depends on this result and already has a verified result. Revoke that one first.`)
  const { error } = await db.from('match_scores').update({ status: 'superseded', correction_reason: reason.trim().slice(0, 300) }).eq('id', row.id)
  if (error) return fail(error.message)
  let notes: string[] = []
  try {
    notes = (await recomputeEvent(db, row.event_format_id)).notes
  } catch (e) {
    return fail(`Revoked, but updating the bracket/points failed: ${errText(e)}`)
  }
  await audit(db, admin, 'score.revoked', 'match_scores', row.id, { outcome: row.outcome?.summary ?? null }, null, reason)
  refresh(row.event_format_id)
  return { ok: true, message: `Result revoked. ${notes.join(' ')}`.trim() }
}

export async function publishResultsAction(formatId: string): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can publish results.')
  const db = createAdminClient()
  const now = new Date().toISOString()
  const { data, error } = await db.from('match_scores').update({ status: 'published', published_at: now }).eq('event_format_id', formatId).eq('status', 'verified').select('id')
  if (error) return fail(error.message)
  const { error: sErr } = await db.from('event_standings').update({ published: true }).eq('event_format_id', formatId)
  if (sErr) return fail(sErr.message)
  await audit(db, admin, 'results.published', 'event_formats', formatId, null, { scores: data?.length ?? 0 })
  refresh(formatId)
  return { ok: true, message: `Published ${data?.length ?? 0} verified result(s) and the standings.` }
}

// ---------------------------------------------------------------------------
// Protests (KSLU 1.5: within 30 minutes, Rs. 5,000)
// ---------------------------------------------------------------------------

function istToIso(local: string): string | null {
  const m = local?.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/)
  if (!m) return null
  const t = Date.parse(`${m[1]}T${m[2]}:00+05:30`)
  return isNaN(t) ? null : new Date(t).toISOString()
}

export type ProtestInput = { formatId: string; fixtureId: string; collegeId: string; matchEndedAt: string; filedAt: string; receiptNo: string; grounds: string; fee?: number }

export async function fileProtestAction(input: ProtestInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can record protests.')
  const db = createAdminClient()
  const { data: f } = await db.from('fixtures').select('id, event_format_id, side_a_college_id, side_b_college_id').eq('id', input.fixtureId).maybeSingle()
  if (!f || f.event_format_id !== input.formatId) return fail('Match not found.')
  if (input.collegeId !== f.side_a_college_id && input.collegeId !== f.side_b_college_id) return fail('Only a college that played the match can protest.')
  const ended = istToIso(input.matchEndedAt)
  const filed = istToIso(input.filedAt)
  if (!ended || !filed) return fail('Enter the match end time and the time the protest was filed.')
  const mins = (Date.parse(filed) - Date.parse(ended)) / 60000
  if (mins < 0) return fail('The protest cannot be filed before the match ended.')
  if (mins > 30) return fail(`KSLU: protests must be filed within 30 minutes of the match (this was ${Math.round(mins)} minutes).`)
  if (!input.receiptNo?.trim()) return fail('Enter the fee receipt number (KSLU fee: Rs. 5,000).')
  if (!input.grounds?.trim()) return fail('Enter the grounds of the protest.')

  const { error } = await db.from('protests').insert({
    fixture_id: f.id,
    filed_by_college_id: input.collegeId,
    match_ended_at: ended,
    filed_at: filed,
    fee_amount: input.fee ?? 5000,
    fee_receipt_no: input.receiptNo.trim().slice(0, 60),
    grounds: input.grounds.trim().slice(0, 1000),
    created_by: admin.adminId,
  })
  if (error) return fail(error.message)
  await db.from('match_scores').update({ under_protest: true }).eq('fixture_id', f.id).in('status', ['draft', 'submitted', 'verified', 'published'])
  try {
    await recomputeEvent(db, input.formatId)
  } catch (e) {
    console.error(e)
  }
  await audit(db, admin, 'protest.filed', 'fixtures', f.id, null, { college: input.collegeId, receipt: input.receiptNo })
  refresh(input.formatId)
  return { ok: true, message: 'Protest recorded. Points for this event are on hold until the Sports Committee decides.' }
}

export async function decideProtestAction(input: { formatId: string; protestId: string; status: 'upheld' | 'rejected'; decision: string; decidedBy: string }): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can record decisions.')
  if (!input.decision?.trim() || !input.decidedBy?.trim()) return fail('Enter the decision and who decided (KSLU Sports Committee).')
  if (input.status !== 'upheld' && input.status !== 'rejected') return fail('Choose upheld or rejected.')
  const db = createAdminClient()
  const { data: p } = await db.from('protests').select('id, fixture_id, status').eq('id', input.protestId).maybeSingle()
  if (!p) return fail('Protest not found.')
  if (p.status !== 'pending') return fail('This protest was already decided.')
  const { error } = await db
    .from('protests')
    .update({ status: input.status, decision: input.decision.trim().slice(0, 1000), decided_by: input.decidedBy.trim().slice(0, 120), decided_at: new Date().toISOString() })
    .eq('id', p.id)
  if (error) return fail(error.message)
  const { count } = await db.from('protests').select('id', { count: 'exact', head: true }).eq('fixture_id', p.fixture_id).eq('status', 'pending')
  if (!count) await db.from('match_scores').update({ under_protest: false }).eq('fixture_id', p.fixture_id)
  try {
    await recomputeEvent(db, input.formatId)
  } catch (e) {
    console.error(e)
  }
  await audit(db, admin, `protest.${input.status}`, 'fixtures', p.fixture_id, null, { decision: input.decision }, input.decidedBy)
  refresh(input.formatId)
  return {
    ok: true,
    message:
      input.status === 'upheld'
        ? 'Protest upheld. If the result changes, revoke it and enter the corrected score.'
        : 'Protest rejected. The result stands.',
  }
}

// ---------------------------------------------------------------------------
// Phase 4: event settings, manual places, adjustments, Master Chart
// ---------------------------------------------------------------------------

export type EventSettingsInput = {
  formatId: string
  points: { first: number; second: number; third: number; fourth: number; participation: number } | null
  earnsPoints: boolean | null
  resultsFinal: boolean
  ruleOverrides: string
}

export async function saveEventSettingsAction(input: EventSettingsInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can change event settings.')
  if (input.points && !isValidPointsSetting(input.points)) return fail('Points must be numbers between 0 and 10000.')
  let overrides: Record<string, unknown> = {}
  if (input.ruleOverrides.trim()) {
    try {
      const parsed = JSON.parse(input.ruleOverrides)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('Rule changes must be a JSON object, e.g. {"match": {"best_of": 5}}.')
      overrides = parsed
    } catch {
      return fail('Rule changes are not valid JSON.')
    }
  }
  const db = createAdminClient()
  const { data: f, error } = await db.from('event_formats').select('id, settings, rule_overrides, sub_competition, sport_events(code)').eq('id', input.formatId).maybeSingle()
  if (error || !f) return fail('Event not found.')
  const code = (f.sport_events as unknown as { code: string } | null)?.code ?? ''
  const settings = { ...(f.settings as Record<string, unknown>), points: input.points, earns_points: input.earnsPoints, results_final: input.resultsFinal }
  const resolved = resolveEventRules({ code, sub_competition: f.sub_competition, rule_overrides: overrides, settings })
  if (!resolved) return fail('These rule changes cannot be applied to this event.')

  const { error: uErr } = await db.from('event_formats').update({ settings, rule_overrides: overrides, updated_by: admin.adminId }).eq('id', f.id)
  if (uErr) return fail(uErr.message)
  let notes: string[] = []
  try {
    notes = (await recomputeEvent(db, f.id)).notes
  } catch (e) {
    return fail(`Saved, but recalculating failed: ${errText(e)}`)
  }
  await audit(db, admin, 'event.settings_changed', 'event_formats', f.id, { settings: f.settings, rule_overrides: f.rule_overrides }, { settings, rule_overrides: overrides })
  refresh(f.id)
  return { ok: true, message: `Settings saved. ${notes.join(' ')}`.trim() }
}

export async function setManualStandingsAction(input: { formatId: string; places: { collegeId: string; place: number }[]; note: string }): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can set places.')
  const db = createAdminClient()
  const places = input.places.filter((p) => p.collegeId)
  if (new Set(places.map((p) => p.collegeId)).size !== places.length) return fail('A college is listed twice.')
  if (places.some((p) => !Number.isInteger(p.place) || p.place < 1 || p.place > 50)) return fail('Places must be whole numbers from 1.')
  if (places.length && !input.note?.trim()) return fail('Give the basis for these places (e.g. "Athletics team championship as per KSLU chart").')

  const { error: dErr } = await db.from('event_standings').delete().eq('event_format_id', input.formatId)
  if (dErr) return fail(dErr.message)
  if (places.length) {
    const { error } = await db.from('event_standings').insert(places.map((p) => ({ event_format_id: input.formatId, college_id: p.collegeId, place: p.place, source: 'manual', note: input.note.trim().slice(0, 300) })))
    if (error) return fail(error.message)
  }
  let notes: string[] = []
  try {
    notes = (await recomputeEvent(db, input.formatId)).notes
  } catch (e) {
    return fail(`Saved, but recalculating failed: ${errText(e)}`)
  }
  await audit(db, admin, places.length ? 'standings.manual_set' : 'standings.manual_cleared', 'event_formats', input.formatId, null, { places }, input.note)
  refresh(input.formatId)
  return { ok: true, message: places.length ? `Places saved. ${notes.join(' ')}`.trim() : 'Manual places cleared. Automatic places will be used.' }
}

export async function addAdjustmentAction(input: { collegeId: string; eventFormatId: string | null; points: number; kind: 'manual' | 'penalty'; reason: string }): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can adjust points.')
  if (!input.reason?.trim()) return fail('A reason is required for every manual adjustment or penalty.')
  if (!Number.isFinite(input.points) || input.points === 0 || Math.abs(input.points) > 10000) return fail('Enter a non-zero number of points.')
  if (input.kind === 'penalty' && input.points > 0) return fail('A penalty must be negative (e.g. -10).')
  const db = createAdminClient()
  const season = await currentSeason(db)
  if (!season) return fail('No season.')
  if (season.status === 'locked') return fail(`Season ${season.name} is locked.`)
  const { error } = await db.from('point_entries').insert({
    season_id: season.id,
    event_format_id: input.eventFormatId || null,
    college_id: input.collegeId,
    points: input.points,
    source: input.kind,
    reason: input.reason.trim().slice(0, 300),
    created_by: admin.adminId,
  })
  if (error) return fail(error.message)
  await audit(db, admin, `points.${input.kind}`, 'point_entries', null, null, { college: input.collegeId, points: input.points, event: input.eventFormatId }, input.reason)
  refresh(input.eventFormatId ?? undefined)
  return { ok: true, message: input.kind === 'penalty' ? 'Penalty recorded.' : 'Adjustment recorded.' }
}

export async function removeAdjustmentAction(input: { entryId: string; reason: string }): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can remove adjustments.')
  if (!input.reason?.trim()) return fail('Give a reason for removing this entry.')
  const db = createAdminClient()
  const { data: row } = await db.from('point_entries').select('*').eq('id', input.entryId).maybeSingle()
  if (!row) return fail('Entry not found.')
  if (row.source === 'auto') return fail('Automatic points change only through results and settings.')
  const { error } = await db.from('point_entries').update({ superseded_at: new Date().toISOString() }).eq('id', row.id)
  if (error) return fail(error.message)
  await audit(db, admin, 'points.removed', 'point_entries', row.id, row, null, input.reason)
  refresh(row.event_format_id ?? undefined)
  return { ok: true, message: 'Entry removed (kept in history).' }
}

export async function recomputeAllAction(): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can recalculate.')
  const db = createAdminClient()
  const season = await currentSeason(db)
  if (!season) return fail('No season.')
  if (season.status === 'locked') return fail(`Season ${season.name} is locked.`)
  const events = await listEventFormats(db, season.id)
  let changed = 0
  const problems: string[] = []
  for (const e of events) {
    try {
      if ((await recomputeEvent(db, e.id)).pointsChanged) changed++
    } catch (err) {
      problems.push(`${e.name}: ${errText(err)}`)
    }
  }
  await audit(db, admin, 'points.recomputed', 'seasons', season.id, null, { events: events.length, changed })
  refresh()
  return problems.length ? fail(`Recalculated with problems: ${problems.join('; ')}`) : { ok: true, message: `Recalculated ${events.length} events (${changed} changed).` }
}

export async function setSeasonLockAction(lock: boolean): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can lock seasons.')
  if (admin.role !== 'super_admin') return fail('Only a super admin can lock or unlock a season.')
  const db = createAdminClient()
  const season = await currentSeason(db)
  if (!season) return fail('No season.')
  const { error } = await db
    .from('seasons')
    .update(lock ? { status: 'locked', locked_at: new Date().toISOString(), locked_by: admin.adminId } : { status: 'active', locked_at: null, locked_by: null })
    .eq('id', season.id)
  if (error) return fail(error.message)
  await audit(db, admin, lock ? 'season.locked' : 'season.unlocked', 'seasons', season.id, null, null)
  refresh()
  return { ok: true, message: lock ? `Season ${season.name} locked. No results or points can change.` : `Season ${season.name} unlocked.` }
}
