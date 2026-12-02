/**
 * Default rule profiles from the KSLU Intercollegiate Rules & Regulations
 * (KSLU/Reg./Sports/2026-27), falling back to the federation KSLU names.
 * See docs/SPORT_RULES_REFERENCE.md.
 *
 * These are only defaults: every value can be overridden per event and season
 * (stored in event_formats.rule_overrides), because KSLU allows formats to be
 * reduced. Items marked PENDING_KSLU still need confirmation from the Director of
 * Physical Education; they are settings, so confirming them needs no code change.
 */
import type { SetRules, TieRules } from './rally'
import type { BasketballRules, FootballRules, KabaddiRules } from './timed'
import type { CricketRules } from './cricket'
import type { ChessRules } from './chess'
import type { AthleticsRules, CrossCountryRules } from './athletics'
import type { YogaRules } from './yoga'

export type SportKind =
  | 'volleyball'
  | 'badminton'
  | 'table_tennis'
  | 'throwball'
  | 'tennikoit'
  | 'basketball'
  | 'football'
  | 'kabaddi'
  | 'cricket'
  | 'chess'
  | 'athletics'
  | 'cross_country'
  | 'yoga'

export type Gender = 'Men' | 'Women'

/** Settings that apply to the event as a whole (fixtures, places, points). */
export type EventSettings = {
  /** KSLU 1.6: knockout by default. Chess is Swiss; athletics/cross country/yoga are ranked results. */
  format: 'knockout' | 'league' | 'league_knockout' | 'swiss' | 'ranked'
  /** KSLU awards 1st–4th. PENDING_KSLU: how 3rd/4th are decided. */
  third_place_match: boolean | null
  /** PENDING_KSLU: zonal athletics selection trials. */
  earns_points: boolean | null
  /** PENDING_KSLU: points for places 1–4 (+ participation). null = not set yet. */
  points: { first: number; second: number; third: number; fourth: number; participation: number } | null
  /** Throwball & Tennikoit are one portal event with two separately scored competitions. */
  sub_competitions?: { key: SportKind; label: string }[]
  /** PENDING_KSLU: separate points per sub-competition, or one combined result. */
  sub_competition_points?: 'separate' | 'combined' | null
}

export type RuleProfile =
  | { kind: 'volleyball' | 'throwball'; match: SetRules; squad?: { min: number; max: number } }
  | { kind: 'badminton' | 'table_tennis' | 'tennikoit'; tie: TieRules }
  | { kind: 'basketball'; rules: BasketballRules }
  | { kind: 'football'; rules: FootballRules }
  | { kind: 'kabaddi'; rules: KabaddiRules }
  | { kind: 'cricket'; rules: CricketRules }
  | { kind: 'chess'; rules: ChessRules }
  | { kind: 'athletics'; rules: AthleticsRules }
  | { kind: 'cross_country'; rules: CrossCountryRules }
  | { kind: 'yoga'; rules: YogaRules }

/** Items in these profiles that KSLU has not confirmed yet (shown in the admin UI). */
export const PENDING_KSLU: Record<string, string> = {
  points: 'Points for 1st–4th place in each event (Master Chart).',
  third_place_match: 'How 3rd and 4th place are decided (third-place match?).',
  sub_competition_points: 'Throwball & Tennikoit: separate points or one combined result.',
  athletics_trials_points: 'Whether zonal athletics selection trials earn Master Chart points.',
  reverse_rubbers: 'Exact pairing for Reverse Singles / Reverse Doubles; women’s TT 3rd rubber singles or doubles.',
  details: 'Cricket bowler limit for 12 overs, yoga judging details, throwball/tennikoit deuce rule.',
}

// ---------------------------------------------------------------------------
// Rally-set defaults
// ---------------------------------------------------------------------------

/** KSLU 2.5 + FIVB 6.2–6.3: best of 3, sets to 25, third set to 15, win by 2. */
const VOLLEYBALL: SetRules = { target: 25, win_by: 2, cap: null, best_of: 3, deciding_set_target: 15, lopsided_warn_at_or_below: 5 }

/** KSLU 2.2 + BWF: best of 3 games to 21, win by 2, capped at 30. (15-point option: target 15, cap 21.) */
export const BADMINTON_21: SetRules = { target: 21, win_by: 2, cap: 30, best_of: 3, deciding_set_target: null }
export const BADMINTON_15: SetRules = { target: 15, win_by: 2, cap: 21, best_of: 3, deciding_set_target: null }

/** KSLU 2.6 + ITTF: 11 points, win by 2, no cap. Men best of 5, women best of 3. */
const TT_MEN: SetRules = { target: 11, win_by: 2, cap: null, best_of: 5, deciding_set_target: null }
const TT_WOMEN: SetRules = { ...TT_MEN, best_of: 3 }

/** KSLU 2.11: best of 3 sets to 15 or 21. Default 21; deuce rule PENDING_KSLU (win by 2, no cap). */
const THROWBALL: SetRules = { target: 21, win_by: 2, cap: null, best_of: 3, deciding_set_target: null }

/** KSLU 2.12: best of 3 sets to 11. Deuce PENDING_KSLU: default win by 2 with a cap of 12 (sudden death at 11–11). */
const TENNIKOIT: SetRules = { target: 11, win_by: 2, cap: 12, best_of: 3, deciding_set_target: null }

// ---------------------------------------------------------------------------
// Team-tie defaults (strict_pairing false = doubtful pairings only warn)
// ---------------------------------------------------------------------------

const BADMINTON_MEN_TIE: TieRules = {
  rubbers: [
    { key: 'S1', label: 'First Singles', kind: 'singles' },
    { key: 'S2', label: 'Second Singles', kind: 'singles' },
    { key: 'D1', label: 'First Doubles', kind: 'doubles' },
    { key: 'RS', label: 'Reverse Singles', kind: 'singles', reverse: true, not_repeat_of: 'S1' },
    { key: 'RD', label: 'Reverse Doubles', kind: 'doubles', reverse: true, not_repeat_of: 'D1' },
  ],
  tie_win: 3,
  play_all: false,
  squad_min: 3,
  squad_max: 5,
  match: BADMINTON_21,
  strict_pairing: false,
  max_singles_per_player: 1,
}

const BADMINTON_WOMEN_TIE: TieRules = {
  rubbers: [
    { key: 'S1', label: 'First Singles', kind: 'singles' },
    { key: 'D1', label: 'First Doubles', kind: 'doubles' },
    { key: 'RS', label: 'Reverse Singles', kind: 'singles', reverse: true, not_repeat_of: 'S1' },
  ],
  tie_win: 2,
  play_all: false,
  squad_min: 2,
  squad_max: 3,
  match: BADMINTON_21,
  strict_pairing: false,
  max_singles_per_player: 1,
}

/** KSLU 2.6 men: A–X, B–Y, C–Z, A–Y, B–X (first to 3). */
const TT_MEN_TIE: TieRules = {
  rubbers: [
    { key: 'AX', label: 'A v X', kind: 'singles', slotsA: ['A'], slotsB: ['X'] },
    { key: 'BY', label: 'B v Y', kind: 'singles', slotsA: ['B'], slotsB: ['Y'] },
    { key: 'CZ', label: 'C v Z', kind: 'singles', slotsA: ['C'], slotsB: ['Z'] },
    { key: 'AY', label: 'A v Y', kind: 'singles', slotsA: ['A'], slotsB: ['Y'] },
    { key: 'BX', label: 'B v X', kind: 'singles', slotsA: ['B'], slotsB: ['X'] },
  ],
  tie_win: 3,
  play_all: false,
  squad_min: 3,
  squad_max: 5,
  match: TT_MEN,
  strict_pairing: true,
}

/** KSLU 2.6 women: A–X, B–Y, A/B/C–Y/X/Z (first to 2). 3rd rubber singles/doubles PENDING_KSLU (default singles). */
const TT_WOMEN_TIE: TieRules = {
  rubbers: [
    { key: 'AX', label: 'A v X', kind: 'singles', slotsA: ['A'], slotsB: ['X'] },
    { key: 'BY', label: 'B v Y', kind: 'singles', slotsA: ['B'], slotsB: ['Y'] },
    { key: 'R3', label: 'A/B/C v Y/X/Z', kind: 'singles', slotsA: ['A|B|C'], slotsB: ['X|Y|Z'] },
  ],
  tie_win: 2,
  play_all: false,
  squad_min: 3,
  squad_max: 4,
  match: TT_WOMEN,
  strict_pairing: false,
}

/** KSLU 2.12: One Singles, One Doubles, Reverse Singles (first to 2). */
const TENNIKOIT_TIE: TieRules = {
  rubbers: [
    { key: 'S1', label: 'Singles', kind: 'singles' },
    { key: 'D1', label: 'Doubles', kind: 'doubles' },
    { key: 'RS', label: 'Reverse Singles', kind: 'singles', reverse: true, not_repeat_of: 'S1' },
  ],
  tie_win: 2,
  play_all: false,
  squad_min: 2,
  squad_max: 4,
  match: TENNIKOIT,
  strict_pairing: false,
  max_singles_per_player: 1,
}

// ---------------------------------------------------------------------------
// Other sports
// ---------------------------------------------------------------------------

/** KSLU 2.7 + FIBA: 4 quarters of 7 minutes, overtime until a winner, forfeit 20–0. */
const BASKETBALL: BasketballRules = { periods: 4, allow_draw: false, forfeit_score: [20, 0], warn_period_points: 30, warn_total_points: 100 }

/** KSLU 2.9 + IFAB Law 10: knockout tie → extra time + penalties, up to 5 substitutions. */
const FOOTBALL: FootballRules = { allow_draw_league: true, knockout_tiebreak: ['extra_time', 'penalties'], kicks_per_team: 5, max_substitutions: 5, warn_goals: 10 }

/** KSLU 2.4 + AKFI: all-out 2, super tackle 2; knockout tie → extra time → 5 raids → golden raid. */
const KABADDI: KabaddiRules = {
  allow_draw_league: true,
  knockout_tiebreak: ['extra_time', 'five_raids', 'golden_raid'],
  points: { all_out: 2, super_tackle: 2 },
  warn_margin: 40,
}

/** KSLU 2.8: 12 or 20 overs, max 4 overs per bowler, tie → Super Over (or run rate, per event). */
const CRICKET_20: CricketRules = { max_overs: 20, balls_per_over: 6, max_wickets: 10, max_overs_per_bowler: 4, tie_breaker: 'super_over', warn_overshoot: 6 }
/** 12 overs: bowler limit PENDING_KSLU (default 3 = one-fifth of the overs, as in T20). */
export const CRICKET_12: CricketRules = { ...CRICKET_20, max_overs: 12, max_overs_per_bowler: 3 }

/** KSLU 2.1: Swiss, Win 1 / Draw ½ / Loss 0, team 4 boards + 1 reserve. Team ranking PENDING_KSLU (default game points). */
const CHESS: ChessRules = {
  mode: 'team',
  boards: 4,
  team_max_players: 5,
  points: { win: 1, draw: 0.5, loss: 0 },
  bye_points: 1,
  team_rank_by: 'game_points',
  match_points: { win: 2, draw: 1, loss: 0 },
  rounds: null,
}

/** KSLU 2.13 + World Athletics. Per-athlete event limit PENDING_KSLU ("as prescribed"; default 2 individual events). */
const ATHLETICS: AthleticsRules = { max_events_per_athlete: 2, relay_size: 4, elite_warn_fraction: 0.03 }

/** KSLU 2.3: 10 km, top 5 finishers score, lowest total wins. */
const CROSS_COUNTRY: CrossCountryRules = { team_scorers: 5, distance_km: 10, min_pace_s_per_km: 156 }

/** KSLU 2.10: team 3–5; judges/criteria PENDING_KSLU (default 5 judges, marks out of 10, drop high & low). */
const YOGA: YogaRules = { judges: 5, max_mark: 10, drop_high_low: true, compulsory_asanas: null, team_min: 3, team_max: 5, team_best_of: null, warn_judge_spread: 3 }

// ---------------------------------------------------------------------------
// Event code → defaults
// ---------------------------------------------------------------------------

const KNOCKOUT: EventSettings = { format: 'knockout', third_place_match: null, earns_points: true, points: null }

export type EventDefaults = { kind: SportKind; gender: Gender; profile: RuleProfile; settings: EventSettings }

export function defaultsForEvent(code: string): EventDefaults | null {
  const c = code.toUpperCase()
  const gender: Gender = c.endsWith('-W') ? 'Women' : 'Men'
  const W = gender === 'Women'

  if (c.startsWith('VOLLEYBALL-')) return { kind: 'volleyball', gender, profile: { kind: 'volleyball', match: VOLLEYBALL }, settings: KNOCKOUT }
  if (c.startsWith('BADMINTON-')) return { kind: 'badminton', gender, profile: { kind: 'badminton', tie: W ? BADMINTON_WOMEN_TIE : BADMINTON_MEN_TIE }, settings: KNOCKOUT }
  if (c.startsWith('TT-')) return { kind: 'table_tennis', gender, profile: { kind: 'table_tennis', tie: W ? TT_WOMEN_TIE : TT_MEN_TIE }, settings: KNOCKOUT }
  if (c.startsWith('BASKETBALL-')) return { kind: 'basketball', gender, profile: { kind: 'basketball', rules: BASKETBALL }, settings: KNOCKOUT }
  if (c.startsWith('FOOTBALL-')) return { kind: 'football', gender, profile: { kind: 'football', rules: FOOTBALL }, settings: KNOCKOUT }
  if (c.startsWith('KABADDI-')) return { kind: 'kabaddi', gender, profile: { kind: 'kabaddi', rules: KABADDI }, settings: KNOCKOUT }
  if (c.startsWith('CRICKET-')) return { kind: 'cricket', gender, profile: { kind: 'cricket', rules: CRICKET_20 }, settings: KNOCKOUT }
  if (c.startsWith('CHESS-')) return { kind: 'chess', gender, profile: { kind: 'chess', rules: CHESS }, settings: { ...KNOCKOUT, format: 'swiss' } }
  if (c.startsWith('CC-')) return { kind: 'cross_country', gender, profile: { kind: 'cross_country', rules: CROSS_COUNTRY }, settings: { ...KNOCKOUT, format: 'ranked', third_place_match: false } }
  if (c.startsWith('YOGA-')) return { kind: 'yoga', gender, profile: { kind: 'yoga', rules: YOGA }, settings: { ...KNOCKOUT, format: 'ranked', third_place_match: false } }
  if (c.startsWith('ATH-')) {
    const trial = !c.startsWith('ATH-INT-')
    return {
      kind: 'athletics',
      gender,
      profile: { kind: 'athletics', rules: ATHLETICS },
      // Zonal events are selection trials: whether they earn points is PENDING_KSLU (null).
      settings: { ...KNOCKOUT, format: 'ranked', third_place_match: false, earns_points: trial ? null : true },
    }
  }
  if (c.startsWith('THROWBALL-')) {
    return {
      kind: 'throwball',
      gender: 'Women',
      profile: { kind: 'throwball', match: THROWBALL, squad: { min: 9, max: 12 } },
      settings: {
        ...KNOCKOUT,
        sub_competitions: [
          { key: 'throwball', label: 'Throwball' },
          { key: 'tennikoit', label: 'Tennikoit' },
        ],
        sub_competition_points: null,
      },
    }
  }
  return null
}

/** Profile for a sub-competition (Throwball & Tennikoit share one portal event). */
export function subCompetitionProfile(kind: SportKind): RuleProfile | null {
  if (kind === 'throwball') return { kind: 'throwball', match: THROWBALL, squad: { min: 9, max: 12 } }
  if (kind === 'tennikoit') return { kind: 'tennikoit', tie: TENNIKOIT_TIE }
  return null
}

/** Deep-merges per-event overrides (from the database) onto a default profile. */
export function applyOverrides<T>(base: T, overrides: unknown): T {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return base
  if (!base || typeof base !== 'object' || Array.isArray(base)) return overrides as T
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [k, v] of Object.entries(overrides as Record<string, unknown>)) {
    const cur = out[k]
    out[k] = cur && typeof cur === 'object' && !Array.isArray(cur) && v && typeof v === 'object' && !Array.isArray(v) ? applyOverrides(cur, v) : v
  }
  return out as T
}

// ---------------------------------------------------------------------------
// Resolve the rules for one event_formats row (database → engine)
// ---------------------------------------------------------------------------

export type EventFormatRow = {
  /** sport_events.code, e.g. 'VOLLEYBALL-M'. */
  code: string
  sub_competition?: 'throwball' | 'tennikoit' | null
  rule_overrides?: unknown
  settings?: unknown
}

export type ResolvedEvent = {
  kind: SportKind
  gender: Gender
  profile: RuleProfile
  settings: EventSettings
  /** KSLU decisions still missing for this event (shown to admins; never blocks scoring). */
  pending: string[]
}

export function resolveEventRules(row: EventFormatRow): ResolvedEvent | null {
  const base = defaultsForEvent(row.code)
  if (!base) return null

  let profile: RuleProfile = base.profile
  let kind: SportKind = base.kind
  if (row.sub_competition) {
    const sub = subCompetitionProfile(row.sub_competition)
    if (!sub) return null
    profile = sub
    kind = row.sub_competition
  }
  const fixedKind = profile.kind

  // Cricket: switching to 12 overs also switches the default bowler limit,
  // unless the event explicitly sets its own limit.
  const ov = (row.rule_overrides ?? {}) as { rules?: { max_overs?: number; max_overs_per_bowler?: number | null } }
  if (profile.kind === 'cricket' && ov.rules?.max_overs === 12 && ov.rules.max_overs_per_bowler === undefined) {
    profile = { kind: 'cricket', rules: CRICKET_12 }
  }

  // The sport kind can never be changed by an override.
  profile = { ...applyOverrides(profile, row.rule_overrides), kind: fixedKind } as RuleProfile

  const settings = applyOverrides(base.settings, row.settings)
  const pending: string[] = []
  if (!settings.points) pending.push(PENDING_KSLU.points)
  if (settings.third_place_match === null && settings.format === 'knockout') pending.push(PENDING_KSLU.third_place_match)
  if (settings.earns_points === null) pending.push(PENDING_KSLU.athletics_trials_points)
  if (row.code.toUpperCase().startsWith('THROWBALL-') && !settings.sub_competition_points) pending.push(PENDING_KSLU.sub_competition_points)

  return { kind, gender: base.gender, profile, settings, pending }
}
