import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolveEventRules, type ResolvedEvent } from '@/lib/scoring'

/**
 * Server-side data access for fixtures (service-role client, like the other
 * admin pages). Every exported mutation is called only from server actions that
 * have already checked the caller is an active admin.
 */

export type Db = ReturnType<typeof createAdminClient>

export type Season = { id: string; name: string; status: 'active' | 'locked' }

export type EventFormatSummary = {
  id: string
  code: string
  name: string
  sport: string
  sportOrder: number
  subCompetition: 'throwball' | 'tennikoit' | null
  format: string
  confirmed: number
  fixtures: number
  published: boolean
  pending: number
}

export type FixtureRow = {
  id: string
  round_no: number
  round_name: string | null
  match_no: number
  side_a_college_id: string | null
  side_b_college_id: string | null
  seed_a: number | null
  seed_b: number | null
  scheduled_at: string | null
  venue: string | null
  status: string
  winner_side: 'A' | 'B' | null
  next_fixture_id: string | null
  next_slot: 'A' | 'B' | null
  loser_next_fixture_id: string | null
  loser_next_slot: 'A' | 'B' | null
  is_third_place: boolean
  published: boolean
  change_reason: string | null
  change_approved_by: string | null
  draw_seed: string | null
}

export type CollegeLite = { id: string; name: string; code: string | null }

export type EventDetail = {
  season: Season
  format: {
    id: string
    format: string
    sub_competition: 'throwball' | 'tennikoit' | null
    settings: Record<string, unknown>
    sport_event_id: string
  }
  event: { code: string; name: string }
  rules: ResolvedEvent | null
  /** Colleges that submitted the initial confirmation with "Yes" for this event. */
  confirmed: CollegeLite[]
  /** College ids debarred today (KSLU §1.7). */
  sanctioned: Record<string, string>
  /** Seeds from last season's final places (1–4) among this year's participants. */
  suggestedSeeds: string[]
  previousSeason: string | null
  fixtures: FixtureRow[]
  hasScores: boolean
  collegeNames: Record<string, string>
}

const MIGRATION_HINT = 'Run supabase/migrations/0003_scoring.sql in the Supabase SQL Editor.'

export class SetupError extends Error {}

/** True when the Phase 1 scoring tables exist. */
export async function scoringReady(db: Db): Promise<boolean> {
  const { error } = await db.from('seasons').select('id').limit(1)
  return !error
}

export async function currentSeason(db: Db): Promise<Season | null> {
  const { data, error } = await db.from('seasons').select('id, name, status').order('name', { ascending: false })
  if (error) throw new SetupError(MIGRATION_HINT)
  const rows = (data ?? []) as Season[]
  return rows.find((s) => s.status === 'active') ?? rows[0] ?? null
}

async function confirmedCollegeIds(db: Db, sportEventId: string): Promise<Set<string>> {
  const [subs, resp] = await Promise.all([
    db.from('initial_submissions').select('college_id'),
    db.from('initial_responses').select('college_id').eq('sport_event_id', sportEventId).eq('participating', true).is('deleted_at', null),
  ])
  if (subs.error) throw new Error(subs.error.message)
  if (resp.error) throw new Error(resp.error.message)
  const submitted = new Set((subs.data ?? []).map((r) => r.college_id as string))
  return new Set((resp.data ?? []).map((r) => r.college_id as string).filter((id) => submitted.has(id)))
}

export async function listEventFormats(db: Db, seasonId: string): Promise<EventFormatSummary[]> {
  const { data, error } = await db
    .from('event_formats')
    .select('id, format, sub_competition, settings, rule_overrides, sport_event_id, sport_events(code, display_name, display_order, sports(name, display_order))')
    .eq('season_id', seasonId)
  if (error) throw new Error(error.message)

  const { data: fx } = await db.from('fixtures').select('event_format_id, published').eq('season_id', seasonId)
  const fixtureCounts = new Map<string, { n: number; published: boolean }>()
  for (const f of fx ?? []) {
    const cur = fixtureCounts.get(f.event_format_id) ?? { n: 0, published: true }
    fixtureCounts.set(f.event_format_id, { n: cur.n + 1, published: cur.published && f.published })
  }

  // Confirmed participants per event in two queries.
  const [subs, resp] = await Promise.all([
    db.from('initial_submissions').select('college_id'),
    db.from('initial_responses').select('college_id, sport_event_id').eq('participating', true).is('deleted_at', null),
  ])
  const submitted = new Set((subs.data ?? []).map((r) => r.college_id as string))
  const confirmedBy = new Map<string, number>()
  for (const r of resp.data ?? []) {
    if (submitted.has(r.college_id)) confirmedBy.set(r.sport_event_id, (confirmedBy.get(r.sport_event_id) ?? 0) + 1)
  }

  type Row = {
    id: string
    format: string
    sub_competition: 'throwball' | 'tennikoit' | null
    settings: unknown
    rule_overrides: unknown
    sport_event_id: string
    sport_events: { code: string; display_name: string | null; display_order: number | null; sports: { name: string; display_order: number } | null } | null
  }
  return ((data ?? []) as unknown as Row[])
    .map((r) => {
      const code = r.sport_events?.code ?? ''
      const rules = resolveEventRules({ code, sub_competition: r.sub_competition, rule_overrides: r.rule_overrides, settings: r.settings })
      const fc = fixtureCounts.get(r.id)
      const base = r.sport_events?.display_name ?? code
      return {
        id: r.id,
        code,
        name: r.sub_competition ? `${r.sub_competition === 'throwball' ? 'Throwball' : 'Tennikoit'} – Women` : base,
        sport: r.sub_competition ? (r.sub_competition === 'throwball' ? 'Throwball' : 'Tennikoit') : r.sport_events?.sports?.name ?? '',
        sportOrder: (r.sport_events?.sports?.display_order ?? 99) * 10 + (r.sub_competition === 'tennikoit' ? 1 : 0),
        subCompetition: r.sub_competition,
        format: r.format,
        confirmed: confirmedBy.get(r.sport_event_id) ?? 0,
        fixtures: fc?.n ?? 0,
        published: !!fc && fc.published,
        pending: rules?.pending.length ?? 0,
      }
    })
    .sort((a, b) => a.sportOrder - b.sportOrder || a.code.localeCompare(b.code))
}

export async function loadEventDetail(db: Db, formatId: string): Promise<EventDetail | null> {
  const { data: f, error } = await db
    .from('event_formats')
    .select('id, season_id, format, sub_competition, settings, rule_overrides, sport_event_id, sport_events(code, display_name), seasons(id, name, status)')
    .eq('id', formatId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!f) return null
  type FRow = {
    id: string
    season_id: string
    format: string
    sub_competition: 'throwball' | 'tennikoit' | null
    settings: Record<string, unknown> | null
    rule_overrides: unknown
    sport_event_id: string
    sport_events: { code: string; display_name: string | null } | null
    seasons: Season | null
  }
  const row = f as unknown as FRow
  const code = row.sport_events?.code ?? ''
  const rules = resolveEventRules({ code, sub_competition: row.sub_competition, rule_overrides: row.rule_overrides, settings: row.settings })

  const [confirmedIds, collegesRes, sanctionsRes, fixturesRes, scoresRes] = await Promise.all([
    confirmedCollegeIds(db, row.sport_event_id),
    db.from('colleges').select('id, name, code, is_active'),
    db.from('sanctions').select('college_id, reason, from_date, to_date'),
    db.from('fixtures').select('*').eq('event_format_id', formatId).order('round_no').order('match_no'),
    db.from('match_scores').select('id', { count: 'exact', head: true }).eq('event_format_id', formatId),
  ])
  if (collegesRes.error) throw new Error(collegesRes.error.message)
  if (fixturesRes.error) throw new Error(fixturesRes.error.message)

  const colleges = (collegesRes.data ?? []) as (CollegeLite & { is_active: boolean })[]
  const collegeNames = Object.fromEntries(colleges.map((c) => [c.id, c.name]))
  const confirmed = colleges
    .filter((c) => confirmedIds.has(c.id) && c.is_active !== false)
    .map(({ id, name, code }) => ({ id, name, code }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const today = new Date().toISOString().slice(0, 10)
  const sanctioned: Record<string, string> = {}
  for (const s of sanctionsRes.data ?? []) {
    if (s.from_date <= today && s.to_date >= today) sanctioned[s.college_id] = `${s.reason} (debarred until ${s.to_date})`
  }

  // Seeds: last season's places 1–4 in this event, among this year's eligible participants.
  let suggestedSeeds: string[] = []
  let previousSeason: string | null = null
  if (row.seasons) {
    const { data: prev } = await db
      .from('seasons')
      .select('id, name')
      .lt('name', row.seasons.name)
      .order('name', { ascending: false })
      .limit(1)
    if (prev?.length) {
      previousSeason = prev[0].name
      let q = db.from('event_formats').select('id').eq('season_id', prev[0].id).eq('sport_event_id', row.sport_event_id)
      q = row.sub_competition ? q.eq('sub_competition', row.sub_competition) : q.is('sub_competition', null)
      const { data: prevFormat } = await q.maybeSingle()
      if (prevFormat) {
        const { data: st } = await db
          .from('event_standings')
          .select('college_id, place')
          .eq('event_format_id', prevFormat.id)
          .lte('place', 4)
          .order('place')
        const eligible = new Set(confirmed.filter((c) => !sanctioned[c.id]).map((c) => c.id))
        // KSLU: an absent seed's place is filled by the next-placed college (pending confirmation).
        suggestedSeeds = (st ?? []).map((s) => s.college_id as string).filter((id) => eligible.has(id)).slice(0, 4)
      }
    }
  }

  return {
    season: row.seasons ?? { id: row.season_id, name: '', status: 'active' },
    format: { id: row.id, format: row.format, sub_competition: row.sub_competition, settings: row.settings ?? {}, sport_event_id: row.sport_event_id },
    event: {
      code,
      name: row.sub_competition ? `${row.sub_competition === 'throwball' ? 'Throwball' : 'Tennikoit'} – Women` : row.sport_events?.display_name ?? code,
    },
    rules,
    confirmed,
    sanctioned,
    suggestedSeeds,
    previousSeason,
    fixtures: (fixturesRes.data ?? []) as FixtureRow[],
    hasScores: (scoresRes.count ?? 0) > 0,
    collegeNames,
  }
}
