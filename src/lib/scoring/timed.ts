/**
 * Timed team sports: basketball, football, kabaddi.
 * Durations are not enforced (KSLU allows reducing them); the engine checks that
 * the numbers are consistent and that ties are broken the way the rules require.
 */
import { Checker, checkSpecial, isNonNegInt, type Side, type SpecialResult, type ValidationResult } from './types'

type Pair = [number, number]
const fmt = (p: Pair) => `${p[0]}–${p[1]}`
const winnerOf = (p: Pair): Side | null => (p[0] > p[1] ? 'A' : p[0] < p[1] ? 'B' : null)

function pairOk(p: unknown, c: Checker, label: string, path: string): p is Pair {
  if (!Array.isArray(p) || p.length !== 2 || !isNonNegInt(p[0]) || !isNonNegInt(p[1])) {
    c.error('BAD_SCORE', `${label}: enter two whole numbers, 0 or more.`, path)
    return false
  }
  return true
}

// ---------------------------------------------------------------------------
// Basketball (KSLU 2.7 + FIBA): quarters, overtime until a winner, no draws
// ---------------------------------------------------------------------------

export type BasketballRules = {
  periods: number
  allow_draw: boolean
  forfeit_score: Pair
  warn_period_points: number
  warn_total_points: number
}

export type BasketballSheet = {
  periods: Pair[]
  overtimes?: Pair[]
  /** Optional: if given, it must equal the sum of the periods. */
  final?: Pair
  special?: SpecialResult
}

export function validateBasketball(sheet: BasketballSheet, rules: BasketballRules, labels = { A: 'A', B: 'B' }): ValidationResult {
  const c = new Checker()
  if (sheet.special) {
    const o = checkSpecial(sheet.special, c, labels)
    if (o && sheet.special.type === 'forfeit') {
      const [w, l] = rules.forfeit_score
      o.detail = { ...o.detail, score: o.winner === 'A' ? [w, l] : [l, w] }
      o.summary += ` (${w}–${l}, FIBA forfeit)`
    }
    return c.result(o ?? undefined)
  }

  const periods = Array.isArray(sheet.periods) ? sheet.periods : []
  if (periods.length !== rules.periods) {
    c.error('PERIOD_COUNT', `Enter all ${rules.periods} quarters (${periods.length} entered).`)
    return c.result()
  }
  const total: Pair = [0, 0]
  periods.forEach((p, i) => {
    if (!pairOk(p, c, `Quarter ${i + 1}`, `periods[${i}]`)) return
    total[0] += p[0]
    total[1] += p[1]
    if (Math.max(...p) > rules.warn_period_points) c.warn('HIGH_PERIOD', `Quarter ${i + 1} (${fmt(p)}) is unusually high. Please double-check.`, `periods[${i}]`)
  })
  if (c.hasErrors) return c.result()

  const ots = sheet.overtimes ?? []
  ots.forEach((p, i) => {
    if (total[0] !== total[1]) {
      c.error('OT_NOT_NEEDED', `Overtime ${i + 1} cannot be played: the score was not level (${fmt(total)}).`, `overtimes[${i}]`)
      return
    }
    if (!pairOk(p, c, `Overtime ${i + 1}`, `overtimes[${i}]`)) return
    total[0] += p[0]
    total[1] += p[1]
  })
  if (c.hasErrors) return c.result()

  if (sheet.final && (sheet.final[0] !== total[0] || sheet.final[1] !== total[1])) {
    c.error('TOTAL_MISMATCH', `The final score ${fmt(sheet.final)} does not equal the sum of the periods (${fmt(total)}).`, 'final')
  }
  const w = winnerOf(total)
  if (!w && !rules.allow_draw) {
    c.error('DRAW_NOT_ALLOWED', `Basketball cannot end level (${fmt(total)}). Play overtime until there is a winner.`)
  }
  if (Math.max(...total) > rules.warn_total_points) c.warn('HIGH_TOTAL', `The total ${fmt(total)} is unusually high. Please double-check.`)
  if (c.hasErrors) return c.result()

  return c.result({
    winner: w,
    summary: w ? `${labels[w]} won ${Math.max(...total)}–${Math.min(...total)}${ots.length ? ` after ${ots.length} overtime${ots.length > 1 ? 's' : ''}` : ''}` : `Draw ${fmt(total)}`,
    detail: { score: total, overtimes: ots.length },
  })
}

// ---------------------------------------------------------------------------
// Football (KSLU 2.9 + IFAB Law 10): extra time + penalties in knockouts
// ---------------------------------------------------------------------------

export type FootballRules = {
  /** League stage allows draws; knockout does not. */
  allow_draw_league: boolean
  knockout_tiebreak: ('extra_time' | 'penalties')[]
  kicks_per_team: number
  max_substitutions: number
  warn_goals: number
}

export type FootballSheet = {
  half_time?: Pair
  full_time: Pair
  /** Score at the end of extra time (cumulative, including full time). */
  extra_time?: Pair
  penalties?: Pair
  substitutions?: Pair
  special?: SpecialResult
}

export type MatchContext = { knockout: boolean }

/**
 * All shoot-out scores that can occur under IFAB Law 10, given that kicks stop as
 * soon as one team cannot catch up within the first five, then sudden death.
 */
export function possibleShootoutScores(kicks = 5): Set<string> {
  const results = new Set<string>()
  // Regulation phase: simulate every sequence of goal/miss for both kicking orders.
  for (const firstA of [true, false]) {
    const total = kicks * 2
    for (let mask = 0; mask < 1 << total; mask++) {
      let a = 0, b = 0, ka = 0, kb = 0
      for (let k = 0; k < total; k++) {
        const aKicks = firstA ? k % 2 === 0 : k % 2 === 1
        const goal = (mask >> k) & 1
        if (aKicks) { ka++; a += goal } else { kb++; b += goal }
        // Stop when one team cannot catch up even with all remaining kicks.
        if (a + (kicks - ka) < b || b + (kicks - kb) < a) break
      }
      if (a !== b) results.add(`${a}-${b}`)
    }
  }
  return results
}

const SHOOTOUT_REGULATION = possibleShootoutScores(5)

export function isPossibleShootout(a: number, b: number, kicks = 5): boolean {
  if (a === b) return false
  // Sudden death only ever ends one goal apart, at any score.
  if (Math.abs(a - b) === 1) return true
  const set = kicks === 5 ? SHOOTOUT_REGULATION : possibleShootoutScores(kicks)
  return set.has(`${a}-${b}`)
}

export function validateFootball(sheet: FootballSheet, rules: FootballRules, ctx: MatchContext, labels = { A: 'A', B: 'B' }): ValidationResult {
  const c = new Checker()
  if (sheet.special) return c.result(checkSpecial(sheet.special, c, labels) ?? undefined)

  if (!pairOk(sheet.full_time, c, 'Full time', 'full_time')) return c.result()
  const ft = sheet.full_time
  if (sheet.half_time && pairOk(sheet.half_time, c, 'Half time', 'half_time')) {
    if (sheet.half_time[0] > ft[0] || sheet.half_time[1] > ft[1]) {
      c.error('HT_GT_FT', `Half-time score ${fmt(sheet.half_time)} cannot be higher than full time ${fmt(ft)}.`, 'half_time')
    }
  }
  if (sheet.substitutions && pairOk(sheet.substitutions, c, 'Substitutions', 'substitutions')) {
    if (Math.max(...sheet.substitutions) > rules.max_substitutions) {
      c.error('TOO_MANY_SUBS', `KSLU allows up to ${rules.max_substitutions} substitutions per team.`, 'substitutions')
    }
  }
  if (Math.max(...ft) > rules.warn_goals) c.warn('HIGH_SCORE', `${fmt(ft)} is an unusually high score. Please double-check.`)

  const useET = rules.knockout_tiebreak.includes('extra_time')
  const usePens = rules.knockout_tiebreak.includes('penalties')
  let current: Pair = ft
  let decidedBy = 'full time'

  if (!ctx.knockout) {
    if (sheet.extra_time || sheet.penalties) c.error('NO_TIEBREAK_IN_LEAGUE', 'League matches have no extra time or penalties.')
    if (!winnerOf(ft) && !rules.allow_draw_league) c.error('DRAW_NOT_ALLOWED', 'This competition does not allow draws.')
  } else {
    if (sheet.extra_time) {
      if (!useET) c.error('ET_NOT_USED', 'This competition goes straight to penalties (no extra time).', 'extra_time')
      else if (winnerOf(ft)) c.error('ET_NOT_NEEDED', `Extra time is only played when level at full time (was ${fmt(ft)}).`, 'extra_time')
      else if (pairOk(sheet.extra_time, c, 'After extra time', 'extra_time')) {
        if (sheet.extra_time[0] < ft[0] || sheet.extra_time[1] < ft[1]) {
          c.error('ET_LT_FT', `The score after extra time (${fmt(sheet.extra_time)}) includes full time, so it cannot be lower than ${fmt(ft)}.`, 'extra_time')
        } else {
          current = sheet.extra_time
          decidedBy = 'extra time'
        }
      }
    } else if (!winnerOf(ft) && useET) {
      c.error('ET_REQUIRED', `Level at full time (${fmt(ft)}) in a knockout match: enter the extra-time score (KSLU: extra time + penalties).`, 'extra_time')
    }

    if (sheet.penalties) {
      if (!usePens) c.error('PENS_NOT_USED', 'This competition does not use penalties.', 'penalties')
      else if (winnerOf(current)) c.error('PENS_NOT_NEEDED', `Penalties are only taken when level (was ${fmt(current)} after ${decidedBy}).`, 'penalties')
      else if (pairOk(sheet.penalties, c, 'Penalties', 'penalties')) {
        const [a, b] = sheet.penalties
        if (a === b) c.error('PENS_LEVEL', 'A penalty shoot-out cannot end level.', 'penalties')
        else if (!isPossibleShootout(a, b, rules.kicks_per_team)) {
          c.error(
            'PENS_IMPOSSIBLE',
            `Penalties ${a}–${b} are impossible under IFAB Law 10: the shoot-out stops as soon as one team cannot catch up, and sudden death ends one goal apart.`,
            'penalties',
          )
        }
        decidedBy = 'penalties'
      }
    } else if (!winnerOf(current) && (sheet.extra_time || !useET) && usePens) {
      c.error('PENS_REQUIRED', `Still level (${fmt(current)}): enter the penalty shoot-out result.`, 'penalties')
    }
  }
  if (c.hasErrors) return c.result()

  let w = winnerOf(current)
  if (!w && sheet.penalties) w = winnerOf(sheet.penalties)
  // Winner's score first ("won 2–1"), like the other sports.
  const show = (p: Pair) => (w === 'B' ? fmt([p[1], p[0]]) : fmt(p))
  const score = sheet.penalties ? `${show(current)}, ${show(sheet.penalties)} on penalties` : show(current)
  return c.result({
    winner: w,
    summary: w ? `${labels[w]} won ${score}${decidedBy === 'extra time' ? ' after extra time' : ''}` : `Draw ${fmt(ft)}`,
    detail: { full_time: ft, extra_time: sheet.extra_time ?? null, penalties: sheet.penalties ?? null },
  })
}

// ---------------------------------------------------------------------------
// Kabaddi (KSLU 2.4 + AKFI): point breakdown, knockout tie-break stages
// ---------------------------------------------------------------------------

export type KabaddiRules = {
  allow_draw_league: boolean
  knockout_tiebreak: ('extra_time' | 'five_raids' | 'golden_raid')[]
  points: { all_out: number; super_tackle: number }
  warn_margin: number
}

export type KabaddiBreakdown = {
  raid: number
  bonus: number
  tackle: number
  super_tackle: number
  all_out: number
  technical: number
}

export type KabaddiSheet = {
  half_time?: Pair
  full_time: Pair
  breakdown?: { A: KabaddiBreakdown; B: KabaddiBreakdown }
  /** Points scored in each tie-break stage (not cumulative). */
  extra_time?: Pair
  five_raids?: Pair
  /** Optional: raids taken by each team in the 5-raid stage (max 5). */
  five_raids_count?: Pair
  golden_raid?: Side
  special?: SpecialResult
}

export function validateKabaddi(sheet: KabaddiSheet, rules: KabaddiRules, ctx: MatchContext, labels = { A: 'A', B: 'B' }): ValidationResult {
  const c = new Checker()
  if (sheet.special) return c.result(checkSpecial(sheet.special, c, labels) ?? undefined)

  if (!pairOk(sheet.full_time, c, 'Full time', 'full_time')) return c.result()
  const ft = sheet.full_time
  if (sheet.half_time && pairOk(sheet.half_time, c, 'Half time', 'half_time')) {
    if (sheet.half_time[0] > ft[0] || sheet.half_time[1] > ft[1]) {
      c.error('HT_GT_FT', `Half-time points ${fmt(sheet.half_time)} cannot be higher than full time ${fmt(ft)}.`, 'half_time')
    }
  }

  if (sheet.breakdown) {
    ;(['A', 'B'] as const).forEach((side, i) => {
      const b = sheet.breakdown![side]
      const parts = [b.raid, b.bonus, b.tackle, b.super_tackle, b.all_out, b.technical]
      if (!parts.every(isNonNegInt)) {
        c.error('BAD_BREAKDOWN', `${labels[side]}: every point type must be a whole number, 0 or more.`, `breakdown.${side}`)
        return
      }
      const sum = parts.reduce((s, n) => s + n, 0)
      if (sum !== ft[i]) {
        c.error('BREAKDOWN_MISMATCH', `${labels[side]}: the point types add up to ${sum}, but the total is ${ft[i]}.`, `breakdown.${side}`)
      }
      if (b.all_out % rules.points.all_out !== 0) {
        c.error('ALL_OUT_POINTS', `${labels[side]}: all-out points must be a multiple of ${rules.points.all_out} (KSLU: all-out = ${rules.points.all_out} points).`, `breakdown.${side}`)
      }
      if (b.super_tackle % rules.points.super_tackle !== 0) {
        c.error('SUPER_TACKLE_POINTS', `${labels[side]}: super-tackle points must be a multiple of ${rules.points.super_tackle} (KSLU: super tackle = ${rules.points.super_tackle} points).`, `breakdown.${side}`)
      }
    })
  }
  if (Math.abs(ft[0] - ft[1]) > rules.warn_margin) c.warn('HIGH_MARGIN', `A winning margin of ${Math.abs(ft[0] - ft[1])} is unusual. Please double-check.`)

  let winner = winnerOf(ft)
  let decidedBy = ''
  const stages = rules.knockout_tiebreak

  if (!ctx.knockout) {
    if (sheet.extra_time || sheet.five_raids || sheet.golden_raid) c.error('NO_TIEBREAK_IN_LEAGUE', 'League matches have no tie-break stages.')
    if (!winner && !rules.allow_draw_league) c.error('DRAW_NOT_ALLOWED', 'This competition does not allow ties.')
  } else {
    let level = !winner
    const stageInputs = { extra_time: sheet.extra_time, five_raids: sheet.five_raids, golden_raid: sheet.golden_raid }
    for (const stage of ['extra_time', 'five_raids', 'golden_raid'] as const) {
      const input = stageInputs[stage]
      const label = stage === 'extra_time' ? 'Extra time' : stage === 'five_raids' ? 'The 5-raid stage' : 'The golden raid'
      if (input === undefined || input === null) {
        if (level && stages.includes(stage)) {
          c.error('TIEBREAK_REQUIRED', `Still level in a knockout match: enter the result of ${label.toLowerCase()}.`, stage)
          break
        }
        continue
      }
      if (!stages.includes(stage)) {
        c.error('TIEBREAK_NOT_USED', `${label} is not part of this competition's tie-break.`, stage)
        continue
      }
      if (!level) {
        c.error('TIEBREAK_NOT_NEEDED', `${label} is only used when the previous stage ends level.`, stage)
        continue
      }
      if (stage === 'golden_raid') {
        if (input !== 'A' && input !== 'B') c.error('GOLDEN_RAID_WINNER', 'Choose which team won the golden raid.', stage)
        else { winner = input; decidedBy = ' (golden raid)'; level = false }
        continue
      }
      if (!pairOk(input, c, label, stage)) continue
      if (stage === 'five_raids' && sheet.five_raids_count) {
        if (sheet.five_raids_count[0] > 5 || sheet.five_raids_count[1] > 5) c.error('TOO_MANY_RAIDS', 'Each team gets at most 5 raids in this stage.', stage)
      }
      const w = winnerOf(input as Pair)
      if (w) { winner = w; decidedBy = stage === 'extra_time' ? ' after extra time' : ' (5 raids)'; level = false }
    }
  }
  if (c.hasErrors) return c.result()

  return c.result({
    winner,
    summary: !winner
      ? `Tie ${fmt(ft)}`
      : ft[0] === ft[1]
        ? `${labels[winner]} won${decidedBy} after a ${fmt(ft)} tie`
        : `${labels[winner]} won ${Math.max(...ft)}–${Math.min(...ft)}`,
    detail: { full_time: ft },
  })
}
