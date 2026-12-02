import 'server-only'
import { loadEventDetail, type Db, type EventDetail, type FixtureRow } from '@/lib/fixtures/data'
import { crossCountryTeams, validateChessEvent, validateYoga, type ChessRules, type ChessSheet, type AthleteResult, type YogaRules, type YogaCompetitor, type CrossCountryRules } from '@/lib/scoring'
import { rebuildBracket, knockoutPlacesAfter, leagueTable, pointsForPlaces, isValidPointsSetting, type ActiveOutcome, type FixtureState, type Place } from './compute'

export type ScoreRow = {
  id: string
  event_format_id: string
  fixture_id: string | null
  sub_event: string | null
  version: number
  status: 'draft' | 'submitted' | 'verified' | 'published' | 'rejected' | 'superseded'
  sheet: Record<string, unknown>
  validation: { errors?: { code: string; message: string; path?: string }[]; warnings?: { code: string; message: string; path?: string }[] }
  outcome: { winner?: 'A' | 'B' | null; summary?: string; detail?: Record<string, unknown>; sides?: { A: string | null; B: string | null } } | null
  under_protest: boolean
  entered_by: string | null
  verified_by: string | null
  verified_at: string | null
  published_at: string | null
  rejection_reason: string | null
  correction_reason: string | null
  updated_at: string
}

export type ProtestRow = {
  id: string
  fixture_id: string | null
  match_score_id: string | null
  filed_by_college_id: string
  match_ended_at: string
  filed_at: string
  fee_amount: number
  fee_receipt_no: string
  grounds: string
  status: 'pending' | 'upheld' | 'rejected'
  decision: string | null
  decided_by: string | null
}

export type StandingRow = { college_id: string; place: number; source: 'auto' | 'manual'; note: string | null; published: boolean }
export type PointRow = { id: string; college_id: string; points: number; place: number | null; source: 'auto' | 'manual' | 'penalty'; reason: string | null }
export type Player = { id: string; name: string; college_id: string }

export type ScoringData = {
  detail: EventDetail
  scores: ScoreRow[]
  protests: ProtestRow[]
  standings: StandingRow[]
  points: PointRow[]
  players: Player[]
}

export const ACTIVE = ['verified', 'published'] as const
const isActive = (s: ScoreRow) => s.status === 'verified' || s.status === 'published'
export const slotKey = (s: { fixture_id: string | null; sub_event: string | null }) => s.fixture_id ?? `sub:${s.sub_event ?? ''}`

/** Latest row per slot (fixture or sub-event), by version. */
export function latestBySlot(scores: ScoreRow[]): Map<string, ScoreRow> {
  const m = new Map<string, ScoreRow>()
  for (const s of scores) {
    const k = slotKey(s)
    const cur = m.get(k)
    if (!cur || s.version > cur.version) m.set(k, s)
  }
  return m
}

/** The result that counts per slot: the highest-version verified/published row. */
export function activeBySlot(scores: ScoreRow[]): Map<string, ScoreRow> {
  const m = new Map<string, ScoreRow>()
  for (const s of scores) {
    if (!isActive(s)) continue
    const k = slotKey(s)
    const cur = m.get(k)
    if (!cur || s.version > cur.version) m.set(k, s)
  }
  return m
}

export async function loadScoringData(db: Db, formatId: string): Promise<ScoringData | null> {
  const detail = await loadEventDetail(db, formatId)
  if (!detail) return null
  const fixtureIds = detail.fixtures.map((f) => f.id)
  const [scores, protests, standings, points, players] = await Promise.all([
    db.from('match_scores').select('*').eq('event_format_id', formatId).order('version'),
    fixtureIds.length ? db.from('protests').select('*').in('fixture_id', fixtureIds).order('filed_at') : Promise.resolve({ data: [], error: null }),
    db.from('event_standings').select('college_id, place, source, note, published').eq('event_format_id', formatId).order('place'),
    db.from('point_entries').select('id, college_id, points, place, source, reason').eq('event_format_id', formatId).is('superseded_at', null),
    needsPlayers(detail) ? loadPlayers(db, detail.format.sport_event_id) : Promise.resolve([] as Player[]),
  ])
  if (scores.error) throw new Error(scores.error.message)
  return {
    detail,
    scores: (scores.data ?? []) as ScoreRow[],
    protests: ((protests as { data: unknown[] | null }).data ?? []) as ProtestRow[],
    standings: (standings.data ?? []) as StandingRow[],
    points: ((points.data ?? []) as PointRow[]).map((p) => ({ ...p, points: Number(p.points) })),
    players: players as Player[],
  }
}

function needsPlayers(d: EventDetail) {
  return ['athletics', 'cross_country', 'yoga'].includes(d.rules?.profile.kind ?? '')
}

/** Athletes from SUBMITTED eligibility proformas for this event (KSLU §1.1). */
export async function loadPlayers(db: Db, sportEventId: string): Promise<Player[]> {
  const { data, error } = await db
    .from('detailed_forms')
    .select('college_id, status, deleted_at, detailed_players(id, full_name)')
    .eq('sport_event_id', sportEventId)
    .eq('status', 'submitted')
    .is('deleted_at', null)
  if (error) throw new Error(error.message)
  type Row = { college_id: string; detailed_players: { id: string; full_name: string }[] | null }
  return ((data ?? []) as unknown as Row[]).flatMap((f) => (f.detailed_players ?? []).map((p) => ({ id: p.id, name: p.full_name, college_id: f.college_id })))
}

// ---------------------------------------------------------------------------
// Recompute an event: bracket → places → points
// ---------------------------------------------------------------------------

export type RecomputeSummary = { stale: string[]; places: Place[] | null; pointsChanged: boolean; notes: string[] }

function toFixtureState(f: FixtureRow): FixtureState {
  return {
    id: f.id,
    round_no: f.round_no,
    match_no: f.match_no,
    side_a_college_id: f.side_a_college_id,
    side_b_college_id: f.side_b_college_id,
    status: f.status,
    winner_side: f.winner_side,
    next_fixture_id: f.next_fixture_id,
    next_slot: f.next_slot,
    loser_next_fixture_id: f.loser_next_fixture_id,
    loser_next_slot: f.loser_next_slot,
    is_third_place: f.is_third_place,
  }
}

export function outcomesFrom(scores: ScoreRow[]): Map<string, ActiveOutcome> {
  const m = new Map<string, ActiveOutcome>()
  for (const [k, s] of activeBySlot(scores)) {
    if (!s.fixture_id || !s.outcome?.sides) continue
    const special = (s.sheet?.special as { type?: string } | undefined)?.type ?? null
    const d = s.outcome.detail ?? {}
    const score = Array.isArray(d.score) ? (d.score as [number, number]) : Array.isArray(d.full_time) ? (d.full_time as [number, number]) : null
    m.set(k, { winner: s.outcome.winner ?? null, sides: s.outcome.sides, special, score })
  }
  return m
}

export function fixtureStates(fixtures: FixtureRow[]) {
  return fixtures.map(toFixtureState)
}

/** Places for ranked / Swiss events from the verified sheets (null = not determinable automatically). */
function rankedPlaces(data: ScoringData): Place[] | null {
  const kind = data.detail.rules?.profile.kind
  const active = activeBySlot(data.scores)
  if (kind === 'cross_country') {
    const race = active.get('sub:race')
    if (!race) return null
    const results = (race.sheet.results ?? []) as AthleteResult[]
    const rules = (data.detail.rules!.profile as { rules: CrossCountryRules }).rules
    return crossCountryTeams(results, rules).ranked.map((t) => ({ college_id: t.college, place: t.rank }))
  }
  if (kind === 'yoga') {
    const team = active.get('sub:team')
    if (!team) return null
    const r = validateYoga((team.sheet.competitors ?? []) as YogaCompetitor[], (data.detail.rules!.profile as { rules: YogaRules }).rules, { team: true })
    return r.teams?.map((t) => ({ college_id: t.college, place: t.place })) ?? null
  }
  if (kind === 'chess') {
    const rounds = [...active.values()]
      .filter((s) => s.sub_event?.startsWith('round-'))
      .sort((a, b) => Number(a.sub_event!.slice(6)) - Number(b.sub_event!.slice(6)))
    if (!rounds.length) return null
    const sheet: ChessSheet = { entrants: data.detail.confirmed.map((c) => c.id), rounds: rounds.map((r) => ({ pairings: (r.sheet.pairings ?? []) as ChessSheet['rounds'][number]['pairings'] })) }
    const r = validateChessEvent(sheet, (data.detail.rules!.profile as { rules: ChessRules }).rules)
    return r.standings?.map((s) => ({ college_id: s.entrant, place: s.rank })) ?? null
  }
  return null // athletics: places are set by the admin (KSLU method pending)
}

/** Colleges that took part (for participation points). */
function participantsOf(data: ScoringData): string[] {
  const ids = new Set<string>()
  for (const f of data.detail.fixtures) {
    if (f.side_a_college_id) ids.add(f.side_a_college_id)
    if (f.side_b_college_id) ids.add(f.side_b_college_id)
  }
  for (const s of activeBySlot(data.scores).values()) {
    for (const r of ((s.sheet.results ?? []) as { college?: string }[])) if (r.college) ids.add(r.college)
    for (const c of ((s.sheet.competitors ?? []) as { college?: string }[])) if (c.college) ids.add(c.college)
  }
  if (data.detail.rules?.profile.kind === 'chess') for (const c of data.detail.confirmed) ids.add(c.id)
  return [...ids]
}

export async function recomputeEvent(db: Db, formatId: string): Promise<RecomputeSummary> {
  const data = await loadScoringData(db, formatId)
  if (!data) throw new Error('Event not found.')
  const { detail } = data
  const notes: string[] = []
  const fmt = detail.format.format
  let stale: string[] = []
  let places: Place[] | null = null

  // 1. Bracket / league
  if (fmt === 'knockout' || fmt === 'league') {
    const states = fixtureStates(detail.fixtures)
    const outcomes = outcomesFrom(data.scores)
    const rebuilt = rebuildBracket(states, outcomes)
    stale = rebuilt.stale
    for (const c of rebuilt.changes) {
      const { error } = await db
        .from('fixtures')
        .update({ side_a_college_id: c.side_a_college_id, side_b_college_id: c.side_b_college_id, winner_side: c.winner_side, status: c.status })
        .eq('id', c.id)
      if (error) throw new Error(`Updating the bracket failed: ${error.message}`)
    }
    if (stale.length) notes.push(`${stale.length} recorded result(s) no longer match the teams in that match (an earlier result changed). Revoke and re-enter them.`)
    if (fmt === 'knockout') places = knockoutPlacesAfter(rebuilt.after)
    else {
      const allDone = states.every((f) => outcomes.has(f.id))
      if (allDone && states.length) places = leagueTable(states, outcomes).map((r) => ({ college_id: r.college_id, place: r.place }))
    }
  } else if (detail.format.settings.results_final === true) {
    places = rankedPlaces(data)
    if (!places) notes.push('Results are marked final, but places could not be worked out automatically. Set the places by hand.')
  }

  // 2. Standings (auto), unless the admin set them by hand.
  const manual = data.standings.some((s) => s.source === 'manual')
  if (!manual) {
    const current = data.standings.filter((s) => s.source === 'auto').map((s) => `${s.college_id}:${s.place}`).sort().join('|')
    const next = (places ?? []).map((p) => `${p.college_id}:${p.place}`).sort().join('|')
    if (current !== next) {
      const { error: dErr } = await db.from('event_standings').delete().eq('event_format_id', formatId).eq('source', 'auto')
      if (dErr) throw new Error(dErr.message)
      if (places?.length) {
        const published = data.standings.some((s) => s.published)
        const { error: iErr } = await db.from('event_standings').insert(places.map((p) => ({ event_format_id: formatId, college_id: p.college_id, place: p.place, source: 'auto', published })))
        if (iErr) throw new Error(iErr.message)
      }
    }
  } else {
    places = data.standings.map((s) => ({ college_id: s.college_id, place: s.place }))
  }

  // 3. Points
  const pointsChanged = await recomputePoints(db, data, places, notes)
  return { stale, places, pointsChanged, notes }
}

async function recomputePoints(db: Db, data: ScoringData, places: Place[] | null, notes: string[]): Promise<boolean> {
  const { detail } = data
  const settings = detail.rules?.settings
  let rows: { college_id: string; points: number; place: number | null }[] = []
  const pendingProtest = data.protests.some((p) => p.status === 'pending')

  if (!settings?.points || !isValidPointsSetting(settings.points)) notes.push('Points for places are not set yet (pending KSLU).')
  else if (settings.earns_points === null) notes.push('Whether this event earns Master Chart points is pending KSLU.')
  else if (settings.earns_points === false) notes.push('This event does not earn Master Chart points.')
  else if (pendingProtest) notes.push('Points are on hold until the pending protest is decided.')
  else if (!places?.length) notes.push('Points will be added when the final places are known.')
  else rows = pointsForPlaces(places, settings.points, participantsOf(data))

  const autoNow = data.points.filter((p) => p.source === 'auto')
  const sig = (list: { college_id: string; points: number; place: number | null }[]) =>
    list.map((r) => `${r.college_id}:${Number(r.points)}:${r.place ?? ''}`).sort().join('|')
  if (sig(autoNow) === sig(rows)) return false

  if (autoNow.length) {
    const { error } = await db.from('point_entries').update({ superseded_at: new Date().toISOString() }).in('id', autoNow.map((p) => p.id))
    if (error) throw new Error(error.message)
  }
  if (rows.length) {
    const { error } = await db.from('point_entries').insert(
      rows.map((r) => ({ season_id: detail.season.id, event_format_id: detail.format.id, college_id: r.college_id, points: r.points, place: r.place, source: 'auto' })),
    )
    if (error) throw new Error(error.message)
  }
  return true
}
