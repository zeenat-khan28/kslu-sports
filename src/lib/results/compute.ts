/**
 * Pure result calculations (no database), shared by the server and the tests:
 *  - rebuild a bracket from verified results (winners advance, losers to 3rd place)
 *  - league tables
 *  - final places → Master Chart points
 *
 * Everything is recomputed from the verified results every time, so a
 * correction or a revoked result always leaves the bracket, places and points
 * consistent. Results recorded for teams that no longer meet in a match
 * (because an earlier result was corrected) are reported as "stale" and ignored.
 */
import { knockoutPlaces, type BracketFixture } from '../fixtures/bracket'

export type FixtureState = {
  id: string
  round_no: number
  match_no: number
  side_a_college_id: string | null
  side_b_college_id: string | null
  status: string
  winner_side: 'A' | 'B' | null
  next_fixture_id: string | null
  next_slot: 'A' | 'B' | null
  loser_next_fixture_id: string | null
  loser_next_slot: 'A' | 'B' | null
  is_third_place: boolean
}

/** The verified outcome of one match, with the two teams it was recorded for. */
export type ActiveOutcome = {
  winner: 'A' | 'B' | null
  sides: { A: string | null; B: string | null }
  special?: string | null
  /** Points/goals etc. for league tables: [A, B]. */
  score?: [number, number] | null
}

export type FixtureChange = {
  id: string
  side_a_college_id: string | null
  side_b_college_id: string | null
  winner_side: 'A' | 'B' | null
  status: string
}

export function rebuildBracket(fixtures: FixtureState[], outcomes: Map<string, ActiveOutcome>) {
  const ordered = [...fixtures].sort((a, b) => a.round_no - b.round_no || Number(a.is_third_place) - Number(b.is_third_place) || a.match_no - b.match_no)
  const minRound = Math.min(...ordered.map((f) => f.round_no))
  const fed = new Set<string>()
  for (const f of ordered) {
    if (f.next_fixture_id) fed.add(`${f.next_fixture_id}:${f.next_slot}`)
    if (f.loser_next_fixture_id) fed.add(`${f.loser_next_fixture_id}:${f.loser_next_slot}`)
  }
  const sides = new Map<string, { A: string | null; B: string | null }>()
  for (const f of ordered) {
    // Slots fed by an earlier match start empty and are filled below; others keep the draw.
    sides.set(f.id, {
      A: f.round_no === minRound || !fed.has(`${f.id}:A`) ? f.side_a_college_id : null,
      B: f.round_no === minRound || !fed.has(`${f.id}:B`) ? f.side_b_college_id : null,
    })
  }

  const result = new Map<string, FixtureChange>()
  const stale: string[] = []
  const put = (id: string | null, slot: 'A' | 'B' | null, college: string | null) => {
    if (!id || !slot) return
    const s = sides.get(id)
    if (s) s[slot] = college
  }

  for (const f of ordered) {
    const s = sides.get(f.id)!
    let winner: 'A' | 'B' | null = null
    let status = 'scheduled'

    if (f.status === 'bye') {
      status = 'bye'
      winner = s.A && !s.B ? 'A' : !s.A && s.B ? 'B' : f.winner_side
    } else {
      const o = outcomes.get(f.id)
      if (o) {
        if (o.sides.A === s.A && o.sides.B === s.B && s.A && s.B) {
          winner = o.winner
          status = o.special === 'walkover' || o.special === 'forfeit' ? 'walkover' : o.special === 'abandoned' ? 'abandoned' : 'completed'
        } else {
          stale.push(f.id)
        }
      }
    }
    if (winner) {
      const w = winner === 'A' ? s.A : s.B
      const l = winner === 'A' ? s.B : s.A
      put(f.next_fixture_id, f.next_slot, w)
      put(f.loser_next_fixture_id, f.loser_next_slot, l)
    }
    result.set(f.id, { id: f.id, side_a_college_id: s.A, side_b_college_id: s.B, winner_side: winner, status })
  }

  const changes = [...result.values()].filter((c) => {
    const f = fixtures.find((x) => x.id === c.id)!
    return f.side_a_college_id !== c.side_a_college_id || f.side_b_college_id !== c.side_b_college_id || f.winner_side !== c.winner_side || f.status !== c.status
  })
  const after: BracketFixture[] = ordered.map((f) => {
    const c = result.get(f.id)!
    return {
      id: f.id,
      round_no: f.round_no,
      match_no: f.match_no,
      side_a: c.side_a_college_id,
      side_b: c.side_b_college_id,
      status: c.status,
      winner_side: c.winner_side,
      next_fixture_id: f.next_fixture_id,
      next_slot: f.next_slot,
      loser_next_fixture_id: f.loser_next_fixture_id,
      loser_next_slot: f.loser_next_slot,
      is_third_place: f.is_third_place,
    }
  })
  return { changes, stale, after }
}

/** Final places for a knockout after rebuilding. */
export function knockoutPlacesAfter(after: BracketFixture[]) {
  return knockoutPlaces(after)
}

/**
 * A verified result would change who plays in a later match that already has
 * a verified result. Returns the later match ids that would become stale.
 */
export function conflictsIfApplied(fixtures: FixtureState[], outcomes: Map<string, ActiveOutcome>, fixtureId: string, next: ActiveOutcome | null): string[] {
  const before = rebuildBracket(fixtures, outcomes).stale
  const trial = new Map(outcomes)
  if (next) trial.set(fixtureId, next)
  else trial.delete(fixtureId)
  return rebuildBracket(fixtures, trial).stale.filter((id) => !before.includes(id) && id !== fixtureId)
}

// ---------------------------------------------------------------------------
// League table
// ---------------------------------------------------------------------------

export type LeagueRow = { college_id: string; played: number; won: number; drawn: number; lost: number; for: number; against: number; points: number; place: number }

export function leagueTable(fixtures: FixtureState[], outcomes: Map<string, ActiveOutcome>, pts = { win: 2, draw: 1, loss: 0 }): LeagueRow[] {
  const rows = new Map<string, LeagueRow>()
  const row = (id: string) => {
    if (!rows.has(id)) rows.set(id, { college_id: id, played: 0, won: 0, drawn: 0, lost: 0, for: 0, against: 0, points: 0, place: 0 })
    return rows.get(id)!
  }
  for (const f of fixtures) {
    if (f.side_a_college_id) row(f.side_a_college_id)
    if (f.side_b_college_id) row(f.side_b_college_id)
    const o = outcomes.get(f.id)
    if (!o || o.special === 'abandoned' || !f.side_a_college_id || !f.side_b_college_id) continue
    if (o.sides.A !== f.side_a_college_id || o.sides.B !== f.side_b_college_id) continue
    const a = row(f.side_a_college_id)
    const b = row(f.side_b_college_id)
    a.played++
    b.played++
    if (o.score) {
      a.for += o.score[0]
      a.against += o.score[1]
      b.for += o.score[1]
      b.against += o.score[0]
    }
    if (o.winner === 'A') { a.won++; b.lost++; a.points += pts.win; b.points += pts.loss }
    else if (o.winner === 'B') { b.won++; a.lost++; b.points += pts.win; a.points += pts.loss }
    else { a.drawn++; b.drawn++; a.points += pts.draw; b.points += pts.draw }
  }
  const list = [...rows.values()].sort((x, y) => y.points - x.points || (y.for - y.against) - (x.for - x.against) || y.for - x.for || y.won - x.won)
  list.forEach((r, i) => {
    const p = list[i - 1]
    r.place = p && p.points === r.points && p.for - p.against === r.for - r.against && p.for === r.for ? p.place : i + 1
  })
  return list
}

// ---------------------------------------------------------------------------
// Places → points (Master Chart)
// ---------------------------------------------------------------------------

export type PointsSetting = { first: number; second: number; third: number; fourth: number; participation: number }
export type Place = { college_id: string; place: number }

export function pointsForPlaces(places: Place[], setting: PointsSetting, participants: string[]): { college_id: string; points: number; place: number | null }[] {
  const byPlace: Record<number, number> = { 1: setting.first, 2: setting.second, 3: setting.third, 4: setting.fourth }
  const out: { college_id: string; points: number; place: number | null }[] = []
  const placed = new Set<string>()
  for (const p of places) {
    if (placed.has(p.college_id)) continue
    placed.add(p.college_id)
    const pts = byPlace[p.place] ?? setting.participation
    out.push({ college_id: p.college_id, points: pts, place: p.place })
  }
  if (setting.participation) {
    for (const id of new Set(participants)) if (!placed.has(id)) out.push({ college_id: id, points: setting.participation, place: null })
  }
  return out.filter((r) => r.points !== 0 || r.place !== null)
}

export function isValidPointsSetting(p: unknown): p is PointsSetting {
  if (!p || typeof p !== 'object') return false
  const o = p as Record<string, unknown>
  return ['first', 'second', 'third', 'fourth', 'participation'].every((k) => typeof o[k] === 'number' && Number.isFinite(o[k] as number) && (o[k] as number) >= 0 && (o[k] as number) <= 10000)
}

/** Dense rank, like the official Master Chart: equal totals share a rank. */
export function denseRank<T extends { total: number }>(rows: T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => b.total - a.total)
  let rank = 0
  let last: number | null = null
  return sorted.map((r) => {
    if (r.total !== last) {
      rank++
      last = r.total
    }
    return { ...r, rank }
  })
}
