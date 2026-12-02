/**
 * Athletics (KSLU 2.13 + World Athletics) and Cross Country (KSLU 2.3).
 * Results are lists of athletes with places and marks; the engine checks that
 * places agree with marks, eligibility, event limits, relays and team scoring.
 */
import { Checker, type ValidationResult } from './types'

export type AthleticsEventKind = 'track' | 'relay' | 'field_horizontal' | 'field_vertical' | 'cross_country'

export type AthleticsEventDef = {
  key: string
  label: string
  kind: AthleticsEventKind
  /** World record (seconds for running, metres for field), by gender. Used to catch typos. */
  world_record?: { Men: number; Women: number }
}

/** KSLU 2.13 events. World records as of 2025 (impossible-mark check only). */
export const KSLU_ATHLETICS_EVENTS: AthleticsEventDef[] = [
  { key: '100m', label: '100 m', kind: 'track', world_record: { Men: 9.58, Women: 10.49 } },
  { key: '200m', label: '200 m', kind: 'track', world_record: { Men: 19.19, Women: 21.34 } },
  { key: '400m', label: '400 m', kind: 'track', world_record: { Men: 43.03, Women: 47.6 } },
  { key: '800m', label: '800 m', kind: 'track', world_record: { Men: 100.91, Women: 113.28 } },
  { key: '1500m', label: '1500 m', kind: 'track', world_record: { Men: 206.0, Women: 228.68 } },
  { key: '5000m', label: '5000 m', kind: 'track', world_record: { Men: 755.36, Women: 838.06 } },
  { key: '4x100m', label: '4 × 100 m relay', kind: 'relay', world_record: { Men: 36.84, Women: 40.82 } },
  { key: '4x400m', label: '4 × 400 m relay', kind: 'relay', world_record: { Men: 174.29, Women: 195.17 } },
  { key: 'long_jump', label: 'Long jump', kind: 'field_horizontal', world_record: { Men: 8.95, Women: 7.52 } },
  { key: 'triple_jump', label: 'Triple jump', kind: 'field_horizontal', world_record: { Men: 18.29, Women: 15.74 } },
  { key: 'high_jump', label: 'High jump', kind: 'field_vertical', world_record: { Men: 2.45, Women: 2.1 } },
  { key: 'shot_put', label: 'Shot put', kind: 'field_horizontal', world_record: { Men: 23.56, Women: 22.63 } },
  { key: 'discus', label: 'Discus throw', kind: 'field_horizontal', world_record: { Men: 75.56, Women: 76.8 } },
  { key: 'javelin', label: 'Javelin throw', kind: 'field_horizontal', world_record: { Men: 98.48, Women: 72.28 } },
]

export type ResultStatus = 'DNS' | 'DNF' | 'DQ' | 'NM'

export type AthleteResult = {
  athlete: string
  college: string
  /** null when status is set (did not start/finish, disqualified, no mark). */
  place: number | null
  /** Seconds (running) or metres (field). */
  mark: number | null
  status?: ResultStatus
  /** Field events: all valid marks, best first is not required (used for count-back). */
  series?: number[]
  /** Vertical jumps: attempts at the winning height and total failures (tie-break). */
  attempts_at_best?: number
  total_failures?: number
  /** Photo-finish / judges' decision separating equal displayed marks. */
  tiebreak_note?: string
  /** Relays: the four runners (athlete ids). */
  members?: string[]
}

export type AthleticsContext = {
  gender: 'Men' | 'Women'
  /** college id → athlete ids in that college's SUBMITTED proforma for this event. */
  eligible?: Record<string, string[]>
  /** athlete id → college id (to check relay teams). */
  athleteCollege?: Record<string, string>
  /** athlete id → number of individual events already entered in this meet (excluding this one). */
  eventsEntered?: Record<string, number>
}

export type AthleticsRules = {
  max_events_per_athlete: number | null
  relay_size: number
  /** Within this fraction of the world record, warn ("elite mark, double-check"). */
  elite_warn_fraction: number
}

const lowerIsBetter = (kind: AthleticsEventKind) => kind === 'track' || kind === 'relay' || kind === 'cross_country'

export function validateAthleticsEvent(
  def: AthleticsEventDef,
  results: AthleteResult[],
  rules: AthleticsRules,
  ctx: AthleticsContext,
): ValidationResult {
  const c = new Checker()
  if (!Array.isArray(results) || results.length === 0) {
    c.error('NO_RESULTS', `${def.label}: enter at least one result.`)
    return c.result()
  }

  const seen = new Set<string>()
  results.forEach((r, i) => {
    const path = `results[${i}]`
    if (seen.has(r.athlete)) c.error('DUPLICATE_ATHLETE', `${def.label}: ${r.athlete} is listed twice.`, path)
    seen.add(r.athlete)

    if (r.status) {
      if (r.place !== null) c.error('PLACE_WITH_STATUS', `${def.label}: ${r.athlete} is ${r.status}, so cannot have a place.`, path)
    } else {
      if (r.place === null || !Number.isInteger(r.place) || r.place < 1) c.error('BAD_PLACE', `${def.label}: ${r.athlete} needs a place (1, 2, 3…).`, path)
      if (r.mark === null || typeof r.mark !== 'number' || !(r.mark > 0)) c.error('BAD_MARK', `${def.label}: ${r.athlete} needs a valid ${lowerIsBetter(def.kind) ? 'time' : 'mark'}.`, path)
    }

    // Eligibility against the submitted proforma.
    if (ctx.eligible && def.kind !== 'relay') {
      const list = ctx.eligible[r.college]
      if (!list || !list.includes(r.athlete)) {
        c.error('NOT_ELIGIBLE', `${def.label}: ${r.athlete} is not in ${r.college}'s submitted eligibility proforma for this event.`, path)
      }
    }
    // Per-athlete event limit (KSLU: "limited events as prescribed").
    if (rules.max_events_per_athlete !== null && ctx.eventsEntered && def.kind !== 'relay') {
      const n = (ctx.eventsEntered[r.athlete] ?? 0) + 1
      if (n > rules.max_events_per_athlete) {
        c.error('EVENT_LIMIT', `${r.athlete} would be in ${n} individual events; the limit is ${rules.max_events_per_athlete}.`, path)
      }
    }
    // Relays: N runners from one college, all eligible.
    if (def.kind === 'relay') {
      const m = r.members ?? []
      if (m.length !== rules.relay_size || new Set(m).size !== m.length) {
        c.error('RELAY_SIZE', `${def.label}: a relay team needs ${rules.relay_size} different runners (has ${m.length}).`, path)
      }
      if (ctx.athleteCollege) {
        const wrong = m.filter((a) => ctx.athleteCollege![a] !== r.college)
        if (wrong.length) c.error('RELAY_COLLEGE', `${def.label}: ${wrong.join(', ')} ${wrong.length > 1 ? 'are' : 'is'} not from ${r.college}.`, path)
      }
      if (ctx.eligible) {
        const list = ctx.eligible[r.college] ?? []
        const bad = m.filter((a) => !list.includes(a))
        if (bad.length) c.error('NOT_ELIGIBLE', `${def.label}: ${bad.join(', ')} not in ${r.college}'s submitted proforma.`, path)
      }
    }
    // Impossible / elite marks.
    const wr = def.world_record?.[ctx.gender]
    if (wr && r.mark && !r.status) {
      const better = lowerIsBetter(def.kind) ? r.mark < wr : r.mark > wr
      if (better) c.error('BEYOND_WORLD_RECORD', `${def.label}: ${r.mark} is better than the world record (${wr}). Probably a typing error.`, path)
      else {
        const near = lowerIsBetter(def.kind) ? r.mark < wr * (1 + rules.elite_warn_fraction) : r.mark > wr * (1 - rules.elite_warn_fraction)
        if (near) c.warn('ELITE_MARK', `${def.label}: ${r.mark} is close to world-record level. Please double-check.`, path)
      }
    }
  })
  if (c.hasErrors) return c.result()

  checkPlacesAgainstMarks(def, results.filter((r) => !r.status) as (AthleteResult & { place: number; mark: number })[], c)
  if (c.hasErrors) return c.result()

  const ranked = results.filter((r) => !r.status).sort((a, b) => (a.place ?? 0) - (b.place ?? 0))
  return c.result({
    winner: null,
    summary: `${def.label}: 1st ${ranked[0]?.athlete ?? '—'} (${ranked[0]?.college ?? ''}) ${ranked[0]?.mark ?? ''}`,
    detail: { places: ranked.map((r) => ({ place: r.place, athlete: r.athlete, college: r.college, mark: r.mark })) },
  })
}

/** Places must use competition ranking (1, 2, 2, 4) and agree with the marks. */
function checkPlacesAgainstMarks(def: AthleticsEventDef, rows: (AthleteResult & { place: number; mark: number })[], c: Checker) {
  const sorted = [...rows].sort((a, b) => a.place - b.place)
  sorted.forEach((r, i) => {
    const expected = i === 0 ? 1 : sorted[i - 1].place === r.place ? r.place : i + 1
    if (r.place !== expected) {
      c.error('PLACE_SEQUENCE', `${def.label}: places must run 1, 2, 3… with shared places skipping the next (e.g. 1, 2, 2, 4). ${r.athlete} has ${r.place}, expected ${expected}.`)
    }
  })
  if (c.hasErrors) return

  const better = (a: number, b: number) => (lowerIsBetter(def.kind) ? a < b : a > b)
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const hi = sorted[i]
      const lo = sorted[j]
      if (hi.place === lo.place) {
        if (hi.mark !== lo.mark) {
          c.error('SHARED_PLACE_DIFFERENT_MARKS', `${def.label}: ${hi.athlete} and ${lo.athlete} share place ${hi.place} but have different marks (${hi.mark} vs ${lo.mark}).`)
        } else if (def.kind === 'field_horizontal' && hi.series && lo.series && countBack(hi.series, lo.series) !== 0) {
          c.error('COUNT_BACK', `${def.label}: ${hi.athlete} and ${lo.athlete} are separated by their next-best marks, so they cannot share place ${hi.place}.`)
        }
        continue
      }
      // hi has the better place.
      if (better(lo.mark, hi.mark)) {
        c.error('PLACE_MARK_ORDER', `${def.label}: ${lo.athlete} (${lo.mark}) has a better ${lowerIsBetter(def.kind) ? 'time' : 'mark'} than ${hi.athlete} (${hi.mark}) but a worse place.`)
      } else if (lo.mark === hi.mark) {
        // Equal marks with different places need a tie-break.
        if (def.kind === 'field_horizontal' && hi.series && lo.series) {
          if (countBack(hi.series, lo.series) <= 0) c.error('COUNT_BACK', `${def.label}: ${hi.athlete} and ${lo.athlete} have equal marks; on count-back ${hi.athlete} is not ahead.`)
        } else if (def.kind === 'field_vertical' && hi.attempts_at_best !== undefined && lo.attempts_at_best !== undefined) {
          const ok = hi.attempts_at_best < lo.attempts_at_best || (hi.attempts_at_best === lo.attempts_at_best && (hi.total_failures ?? 0) < (lo.total_failures ?? 0))
          if (!ok) c.error('VERTICAL_TIEBREAK', `${def.label}: ${hi.athlete} and ${lo.athlete} cleared the same height; ${hi.athlete} does not win on fewer attempts/failures.`)
        } else if (!hi.tiebreak_note && !lo.tiebreak_note) {
          c.warn('EQUAL_MARK_NEEDS_NOTE', `${def.label}: ${hi.athlete} and ${lo.athlete} have the same mark (${hi.mark}) but different places. Add the photo-finish / judges' note.`)
        }
      }
    }
  }
}

/** Compares field series best-first: >0 if a is ahead, <0 if b is ahead, 0 if identical. */
function countBack(a: number[], b: number[]): number {
  const x = [...a].sort((p, q) => q - p)
  const y = [...b].sort((p, q) => q - p)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** Checks that an athlete isn't listed in two events that clash (used for Throwball/Tennikoit too). */
export function findOverlaps(squads: { event: string; date: string; venue: string; players: string[] }[]) {
  const out: { player: string; events: string[]; date: string; venue: string }[] = []
  for (let i = 0; i < squads.length; i++) {
    for (let j = i + 1; j < squads.length; j++) {
      const a = squads[i]
      const b = squads[j]
      if (a.date !== b.date || a.venue.trim().toLowerCase() !== b.venue.trim().toLowerCase()) continue
      for (const p of a.players) if (b.players.includes(p)) out.push({ player: p, events: [a.event, b.event], date: a.date, venue: a.venue })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Cross country team scoring (KSLU: top 5 count, lowest total wins)
// ---------------------------------------------------------------------------

export type CrossCountryRules = {
  team_scorers: number
  distance_km: number
  /** Faster than this pace (seconds per km) is impossible (a typo). */
  min_pace_s_per_km: number
}

export type TeamScore = { college: string; total: number; scorers: number[]; rank: number }

export function crossCountryTeams(results: AthleteResult[], rules: CrossCountryRules): { ranked: TeamScore[]; unranked: string[] } {
  const finishers = results.filter((r) => !r.status && r.place !== null).sort((a, b) => (a.place ?? 0) - (b.place ?? 0))
  const byCollege = new Map<string, number[]>()
  for (const r of finishers) {
    const list = byCollege.get(r.college) ?? []
    list.push(r.place!)
    byCollege.set(r.college, list)
  }
  const ranked: TeamScore[] = []
  const unranked: string[] = []
  for (const [college, places] of byCollege) {
    if (places.length < rules.team_scorers) {
      unranked.push(college)
      continue
    }
    const scorers = places.slice(0, rules.team_scorers)
    ranked.push({ college, total: scorers.reduce((s, n) => s + n, 0), scorers, rank: 0 })
  }
  // Lowest total wins; tie → the team whose last scorer finished closer to first.
  ranked.sort((a, b) => a.total - b.total || a.scorers[a.scorers.length - 1] - b.scorers[b.scorers.length - 1])
  ranked.forEach((t, i) => {
    const prev = ranked[i - 1]
    t.rank = prev && prev.total === t.total && prev.scorers.at(-1) === t.scorers.at(-1) ? prev.rank : i + 1
  })
  return { ranked, unranked }
}

export function validateCrossCountry(results: AthleteResult[], rules: CrossCountryRules, ctx: AthleticsContext): ValidationResult & { teams?: ReturnType<typeof crossCountryTeams> } {
  const def: AthleticsEventDef = { key: 'cross_country', label: `Cross country ${rules.distance_km} km`, kind: 'cross_country' }
  const base = validateAthleticsEvent(def, results, { max_events_per_athlete: null, relay_size: 4, elite_warn_fraction: 0 }, ctx)
  const c = new Checker()
  base.errors.forEach((e) => c.errors.push(e))
  base.warnings.forEach((w) => c.warnings.push(w))
  const minTime = rules.min_pace_s_per_km * rules.distance_km
  results.forEach((r, i) => {
    if (r.mark && !r.status && r.mark < minTime) {
      c.error('IMPOSSIBLE_TIME', `${r.athlete}: ${r.mark} s for ${rules.distance_km} km is faster than world-record pace. Probably a typing error.`, `results[${i}]`)
    }
  })
  if (c.hasErrors) return c.result()
  const teams = crossCountryTeams(results, rules)
  if (teams.unranked.length) {
    c.warn('TEAM_INCOMPLETE', `Not ranked as a team (fewer than ${rules.team_scorers} finishers): ${teams.unranked.join(', ')}.`)
  }
  return {
    ...c.result({
      winner: null,
      summary: teams.ranked[0] ? `Team winner: ${teams.ranked[0].college} (${teams.ranked[0].total} points)` : 'No complete team',
      detail: { teams: teams.ranked },
    }),
    teams,
  }
}
