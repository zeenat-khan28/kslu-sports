/**
 * KSLU scoring rules engine: single entry point.
 *
 *   validateScore(profile, sheet, ctx)  → { ok, errors, warnings, outcome }
 *
 * The server must call this before saving any score; the browser may call it for
 * live feedback. AI never decides validity, winners or points.
 */
import { validateRallyMatch, validateTie, type RallyMatchSheet, type TieSheet } from './rally'
import { validateBasketball, validateFootball, validateKabaddi, type BasketballSheet, type FootballSheet, type KabaddiSheet } from './timed'
import { validateCricket, type CricketSheet } from './cricket'
import { validateChessEvent, type ChessSheet } from './chess'
import { KSLU_ATHLETICS_EVENTS, validateAthleticsEvent, validateCrossCountry, type AthleteResult, type AthleticsContext } from './athletics'
import { validateYoga, type YogaCompetitor } from './yoga'
import { Checker, type ValidationResult } from './types'
import type { RuleProfile } from './profiles'

export * from './types'
export * from './profiles'
export { checkSet, validateRallyMatch, validateTie } from './rally'
export { isPossibleShootout } from './timed'
export { oversToBalls } from './cricket'
export { chessStandings, validateChessEvent, type ChessRules, type ChessSheet, type GameResult } from './chess'
export {
  KSLU_ATHLETICS_EVENTS,
  crossCountryTeams,
  findOverlaps,
  type AthleteResult,
  type AthleticsContext,
  type AthleticsRules,
  type CrossCountryRules,
} from './athletics'
export { asanaScore, validateYoga, type YogaRules, type YogaCompetitor } from './yoga'
export type { SetRules, TieRules, RubberDef, SetScore } from './rally'
export type { BasketballRules, FootballRules, KabaddiRules } from './timed'
export type { CricketRules, Innings } from './cricket'

export type ScoreSheet =
  | RallyMatchSheet
  | TieSheet
  | BasketballSheet
  | FootballSheet
  | KabaddiSheet
  | CricketSheet
  | ChessSheet
  | { event: string; results: AthleteResult[] }
  | { results: AthleteResult[] }
  | { competitors: YogaCompetitor[]; team?: boolean }

export type ScoreContext = {
  labels?: { A: string; B: string }
  /** Knockout stage (no draws; tie-breaks apply). */
  knockout?: boolean
  athletics?: AthleticsContext
}

export function validateScore(profile: RuleProfile, sheet: ScoreSheet, ctx: ScoreContext = {}): ValidationResult {
  const labels = ctx.labels ?? { A: 'Team A', B: 'Team B' }
  if (!sheet || typeof sheet !== 'object') {
    const c = new Checker()
    c.error('NO_SHEET', 'No score sheet was provided.')
    return c.result()
  }
  try {
    switch (profile.kind) {
      case 'volleyball':
      case 'throwball':
        return validateRallyMatch(sheet as RallyMatchSheet, profile.match, labels)
      case 'badminton':
      case 'table_tennis':
      case 'tennikoit':
        return validateTie(sheet as TieSheet, profile.tie, labels)
      case 'basketball':
        return validateBasketball(sheet as BasketballSheet, profile.rules, labels)
      case 'football':
        return validateFootball(sheet as FootballSheet, profile.rules, { knockout: ctx.knockout ?? true }, labels)
      case 'kabaddi':
        return validateKabaddi(sheet as KabaddiSheet, profile.rules, { knockout: ctx.knockout ?? true }, labels)
      case 'cricket':
        return validateCricket(sheet as CricketSheet, profile.rules, labels)
      case 'chess':
        return validateChessEvent(sheet as ChessSheet, profile.rules)
      case 'athletics': {
        const s = sheet as { event: string; results: AthleteResult[] }
        const def = KSLU_ATHLETICS_EVENTS.find((e) => e.key === s.event)
        if (!def) {
          const c = new Checker()
          c.error('UNKNOWN_EVENT', `Unknown athletics event "${s.event}". KSLU events: ${KSLU_ATHLETICS_EVENTS.map((e) => e.label).join(', ')}.`)
          return c.result()
        }
        return validateAthleticsEvent(def, s.results, profile.rules, ctx.athletics ?? { gender: 'Men' })
      }
      case 'cross_country':
        return validateCrossCountry((sheet as { results: AthleteResult[] }).results, profile.rules, ctx.athletics ?? { gender: 'Men' })
      case 'yoga': {
        const s = sheet as { competitors: YogaCompetitor[]; team?: boolean }
        return validateYoga(s.competitors, profile.rules, { team: s.team })
      }
    }
  } catch (err) {
    // A malformed sheet must never crash the server or slip through as valid.
    const c = new Checker()
    c.error('MALFORMED_SHEET', `The score sheet could not be read: ${err instanceof Error ? err.message : 'unknown error'}.`)
    return c.result()
  }
}
