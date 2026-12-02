'use server'

import { randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { requireAdmin, type AdminIdentity } from '@/lib/agent/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadEventDetail, type Db } from '@/lib/fixtures/data'
import { makeKnockoutDraw, makeLeague } from '@/lib/fixtures/bracket'

export type ActionResult = { ok: true; message: string } | { ok: false; error: string }

const fail = (error: string): ActionResult => ({ ok: false, error })

async function audit(db: Db, admin: AdminIdentity, action: string, entityId: string, before: unknown, after: unknown, reason?: string) {
  const { error } = await db.from('audit_log').insert({
    actor_type: 'admin',
    actor_id: admin.adminId,
    action,
    entity: 'event_formats',
    entity_id: entityId,
    before,
    after,
    reason: reason ?? null,
  })
  if (error) console.error('Fixture audit log failed', error)
}

function refresh(formatId: string) {
  revalidatePath('/admin/results')
  revalidatePath(`/admin/results/${formatId}`)
}

// ---------------------------------------------------------------------------
// Create the draw (knockout) or schedule (league)
// ---------------------------------------------------------------------------

export type CreateDrawInput = {
  formatId: string
  participants: string[]
  seeds: string[]
  drawCode: string
  thirdPlace: boolean
  manualLines?: (string | null)[]
}

export async function createDrawAction(input: CreateDrawInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can create fixtures.')
  const db = createAdminClient()

  let detail
  try {
    detail = await loadEventDetail(db, input.formatId)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not load the event.')
  }
  if (!detail) return fail('Event not found.')
  if (detail.season.status === 'locked') return fail(`Season ${detail.season.name} is locked.`)
  if (detail.fixtures.length) return fail('This event already has fixtures. Delete the unpublished draw first to make a new one.')
  if (!['knockout', 'league'].includes(detail.format.format)) {
    return fail(`Fixtures are not drawn for "${detail.format.format}" events (chess pairings come from the FIDE Swiss software; athletics, cross country and yoga are ranked results).`)
  }

  // Server-side eligibility: only colleges that confirmed "Yes" and are not debarred.
  const confirmed = new Set(detail.confirmed.map((c) => c.id))
  const participants = [...new Set(input.participants)]
  for (const id of participants) {
    if (!confirmed.has(id)) return fail('A selected college did not confirm participation in this event.')
    if (detail.sanctioned[id]) return fail(`${detail.collegeNames[id] ?? 'A selected college'} is debarred: ${detail.sanctioned[id]}`)
  }
  const drawCode = (input.drawCode ?? '').trim().slice(0, 40)
  if (!drawCode) return fail('A draw code is required.')

  const entrants = participants.map((id) => ({ id, name: detail.collegeNames[id] ?? id }))
  const now = new Date().toISOString()
  type Insert = Record<string, unknown>
  let rows: Insert[] = []

  if (detail.format.format === 'knockout') {
    const draw = makeKnockoutDraw({ entrants, seeds: input.seeds.filter(Boolean), drawCode, thirdPlace: !!input.thirdPlace, manualLines: input.manualLines })
    if (draw.errors.length) return fail(draw.errors.join(' '))
    const idOf = new Map(draw.fixtures.map((f) => [f.key, randomUUID()]))
    rows = draw.fixtures.map((f) => ({
      id: idOf.get(f.key),
      season_id: detail.season.id,
      event_format_id: detail.format.id,
      round_no: f.round_no,
      round_name: f.round_name,
      match_no: f.match_no,
      side_a_college_id: f.side_a,
      side_b_college_id: f.side_b,
      seed_a: f.seed_a,
      seed_b: f.seed_b,
      status: f.status,
      winner_side: f.winner_side,
      next_fixture_id: f.next_key ? idOf.get(f.next_key) : null,
      next_slot: f.next_slot,
      loser_next_fixture_id: f.loser_next_key ? idOf.get(f.loser_next_key) : null,
      loser_next_slot: f.loser_next_slot,
      is_third_place: f.is_third_place,
      published: false,
      draw_seed: drawCode,
      created_by: admin.adminId,
      created_at: now,
    }))
  } else {
    const league = makeLeague(participants, drawCode)
    if (league.errors.length) return fail(league.errors.join(' '))
    rows = league.fixtures.map((f) => ({
      id: randomUUID(),
      season_id: detail.season.id,
      event_format_id: detail.format.id,
      round_no: f.round_no,
      round_name: f.round_name,
      match_no: f.match_no,
      side_a_college_id: f.side_a,
      side_b_college_id: f.side_b,
      status: 'scheduled',
      published: false,
      draw_seed: drawCode,
      created_by: admin.adminId,
      created_at: now,
    }))
  }

  // One statement: bracket links (next_fixture_id) refer to rows in the same insert.
  const { error } = await db.from('fixtures').insert(rows)
  if (error) return fail(`Could not save the fixtures: ${error.message}`)

  if (detail.format.format === 'knockout') {
    const settings = { ...detail.format.settings, third_place_match: !!input.thirdPlace }
    const { error: sErr } = await db.from('event_formats').update({ settings }).eq('id', detail.format.id)
    if (sErr) console.error('Saving third-place setting failed', sErr)
  }

  await audit(db, admin, 'fixtures.draw_created', detail.format.id, null, {
    format: detail.format.format,
    draw_code: drawCode,
    participants,
    seeds: input.seeds.filter(Boolean),
    third_place: !!input.thirdPlace,
    manual: !!input.manualLines,
    fixtures: rows.length,
  })
  refresh(detail.format.id)
  return { ok: true, message: `Draw saved: ${rows.length} matches (not yet published).` }
}

// ---------------------------------------------------------------------------
// Publish / delete
// ---------------------------------------------------------------------------

export async function publishDrawAction(formatId: string): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can publish fixtures.')
  const db = createAdminClient()
  const { data, error } = await db.from('fixtures').update({ published: true }).eq('event_format_id', formatId).eq('published', false).select('id')
  if (error) return fail(`Could not publish: ${error.message}`)
  if (!data?.length) return fail('Nothing to publish.')
  await audit(db, admin, 'fixtures.published', formatId, null, { fixtures: data.length })
  refresh(formatId)
  return { ok: true, message: `Fixtures published (${data.length} matches). Further changes now need a reason and approval.` }
}

export async function deleteDrawAction(formatId: string): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can delete fixtures.')
  const db = createAdminClient()
  const detail = await loadEventDetail(db, formatId)
  if (!detail) return fail('Event not found.')
  if (detail.fixtures.some((f) => f.published)) {
    return fail('Published fixtures cannot be deleted (KSLU: fixtures must not change after announcement without approval). Edit individual matches instead.')
  }
  if (detail.hasScores) return fail('This event already has scores. The draw cannot be deleted.')
  const { error } = await db.from('fixtures').delete().eq('event_format_id', formatId)
  if (error) return fail(`Could not delete: ${error.message}`)
  await audit(db, admin, 'fixtures.draw_deleted', formatId, { fixtures: detail.fixtures.length, draw_code: detail.fixtures[0]?.draw_seed ?? null }, null)
  refresh(formatId)
  return { ok: true, message: 'Draft draw deleted. You can make a new draw.' }
}

// ---------------------------------------------------------------------------
// Edit one match: date/time and venue
// ---------------------------------------------------------------------------

export type UpdateFixtureInput = {
  fixtureId: string
  /** "YYYY-MM-DDTHH:mm" in IST from a datetime-local input, or "" to clear. */
  scheduledAt: string
  venue: string
  reason?: string
  approvedBy?: string
}

export async function updateFixtureAction(input: UpdateFixtureInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  if (!admin) return fail('Only active admins can edit fixtures.')
  const db = createAdminClient()
  const { data: current, error } = await db.from('fixtures').select('*').eq('id', input.fixtureId).maybeSingle()
  if (error) return fail(error.message)
  if (!current) return fail('Match not found.')

  let scheduled: string | null = null
  if (input.scheduledAt) {
    const m = input.scheduledAt.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/)
    if (!m) return fail('Enter a valid date and time.')
    const t = Date.parse(`${m[1]}T${m[2]}:00+05:30`)
    if (isNaN(t)) return fail('Enter a valid date and time.')
    scheduled = new Date(t).toISOString()
  }
  const venue = input.venue.trim().slice(0, 200) || null

  const changed = scheduled !== (current.scheduled_at ? new Date(current.scheduled_at).toISOString() : null) || venue !== (current.venue ?? null)
  if (!changed) return { ok: true, message: 'No changes.' }

  // KSLU §1.6(a)(d): after announcement, changes only with approval.
  const reason = input.reason?.trim()
  const approvedBy = input.approvedBy?.trim()
  if (current.published && (!reason || !approvedBy)) {
    return fail('This fixture is published. Give the reason for the change and who approved it (KSLU: changes after announcement need approval).')
  }

  const update: Record<string, unknown> = { scheduled_at: scheduled, venue }
  if (current.published) {
    update.change_reason = reason!.slice(0, 300)
    update.change_approved_by = approvedBy!.slice(0, 120)
  }
  const { error: uErr } = await db.from('fixtures').update(update).eq('id', input.fixtureId)
  if (uErr) return fail(`Could not save: ${uErr.message}`)

  await audit(
    db,
    admin,
    'fixtures.match_updated',
    current.event_format_id,
    { fixture_id: current.id, scheduled_at: current.scheduled_at, venue: current.venue },
    { fixture_id: current.id, scheduled_at: scheduled, venue },
    current.published ? `${reason} (approved by ${approvedBy})` : undefined,
  )
  refresh(current.event_format_id)
  return { ok: true, message: 'Match updated.' }
}
