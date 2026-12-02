/**
 * Cricket (KSLU 2.8 + BCCI / MCC Laws 16–17, ICC Super Over).
 * Limited overs (12 or 20), max 4 overs per bowler, tie → Super Over or higher run rate.
 */
import { Checker, checkSpecial, isNonNegInt, type Side, type SpecialResult, type ValidationResult } from './types'

export type CricketRules = {
  max_overs: number
  balls_per_over: number
  max_wickets: number
  /** null = no limit recorded. */
  max_overs_per_bowler: number | null
  tie_breaker: 'super_over' | 'run_rate' | 'shared'
  /** Warn when the chasing side passes the target by more than this many runs. */
  warn_overshoot: number
}

export type Innings = {
  batting: Side
  runs: number
  wickets: number
  /** Overs as "x.y" (y = balls, 0–5), e.g. "19.4", or a number like 19.4. */
  overs: string | number
  /** Innings ended early for a recorded reason (rain, bad light...). */
  closed_reason?: string
  /** Optional bowling figures for this innings (bowler name → overs "x.y"). */
  bowling?: { bowler: string; overs: string | number }[]
}

export type CricketSheet = {
  innings: Innings[]
  /** Revised target (DLS / reduced overs). Flagged for review. */
  revised_target?: number
  /** Super Overs: each is [first innings, second innings]. */
  super_overs?: [Innings, Innings][]
  /** Match not completed: needs a reason. */
  no_result?: string
  special?: SpecialResult
}

/** Parses "19.4" into balls. Returns null if not a valid overs value. */
export function oversToBalls(overs: string | number, ballsPerOver = 6): number | null {
  const s = typeof overs === 'number' ? String(overs) : String(overs ?? '').trim()
  const m = s.match(/^(\d+)(?:\.(\d))?$/)
  if (!m) return null
  const whole = Number(m[1])
  const balls = m[2] === undefined ? 0 : Number(m[2])
  if (balls >= ballsPerOver) return null
  return whole * ballsPerOver + balls
}

const showOvers = (balls: number, bpo: number) => `${Math.floor(balls / bpo)}.${balls % bpo}`

function checkInnings(inn: Innings, maxOvers: number, maxWickets: number, rules: CricketRules, c: Checker, path: string, label: string): number | null {
  if (!isNonNegInt(inn.runs)) c.error('BAD_RUNS', `${label}: runs must be a whole number, 0 or more.`, path)
  if (!isNonNegInt(inn.wickets)) c.error('BAD_WICKETS', `${label}: wickets must be a whole number.`, path)
  else if (inn.wickets > maxWickets) c.error('TOO_MANY_WICKETS', `${label}: at most ${maxWickets} wickets can fall (${inn.wickets} entered).`, path)
  const balls = oversToBalls(inn.overs, rules.balls_per_over)
  if (balls === null) {
    c.error('BAD_OVERS', `${label}: overs "${inn.overs}" is not valid. Write overs as x.y where y is 0–${rules.balls_per_over - 1} balls (e.g. 19.4).`, path)
    return null
  }
  if (balls > maxOvers * rules.balls_per_over) {
    c.error('TOO_MANY_OVERS', `${label}: ${inn.overs} overs is more than the ${maxOvers}-over limit.`, path)
  }
  if (inn.bowling?.length) {
    let sum = 0
    const perBowler = new Map<string, number>()
    inn.bowling.forEach((b, i) => {
      const bb = oversToBalls(b.overs, rules.balls_per_over)
      if (bb === null) {
        c.error('BAD_OVERS', `${label}: ${b.bowler}'s overs "${b.overs}" is not valid.`, `${path}.bowling[${i}]`)
        return
      }
      sum += bb
      perBowler.set(b.bowler, (perBowler.get(b.bowler) ?? 0) + bb)
    })
    if (rules.max_overs_per_bowler !== null) {
      for (const [name, bb] of perBowler) {
        if (bb > rules.max_overs_per_bowler * rules.balls_per_over) {
          c.error('BOWLER_LIMIT', `${label}: ${name} bowled ${showOvers(bb, rules.balls_per_over)} overs; KSLU allows at most ${rules.max_overs_per_bowler} per bowler.`, `${path}.bowling`)
        }
      }
    }
    if (!c.hasErrors && sum !== balls) {
      c.error('BOWLING_MISMATCH', `${label}: the bowlers' overs add up to ${showOvers(sum, rules.balls_per_over)}, but the innings lasted ${inn.overs} overs.`, `${path}.bowling`)
    }
  }
  return balls
}

export function validateCricket(sheet: CricketSheet, rules: CricketRules, labels = { A: 'A', B: 'B' }): ValidationResult {
  const c = new Checker()
  if (sheet.special) return c.result(checkSpecial(sheet.special, c, labels) ?? undefined)
  if (sheet.no_result !== undefined) {
    if (!sheet.no_result.trim()) c.error('REASON_REQUIRED', 'A "no result" needs a written reason.')
    return c.result({ winner: null, summary: `No result: ${sheet.no_result}`, detail: { no_result: true } })
  }

  const inns = sheet.innings ?? []
  if (inns.length !== 2) {
    c.error('INNINGS_COUNT', `Enter both innings (${inns.length} entered).`)
    return c.result()
  }
  const [first, second] = inns
  if (first.batting === second.batting || !['A', 'B'].includes(first.batting) || !['A', 'B'].includes(second.batting)) {
    c.error('BATTING_ORDER', 'Each team bats once: the second innings must be the other team.')
    return c.result()
  }

  const b1 = checkInnings(first, rules.max_overs, rules.max_wickets, rules, c, 'innings[0]', `${labels[first.batting]} innings`)
  const b2 = checkInnings(second, rules.max_overs, rules.max_wickets, rules, c, 'innings[1]', `${labels[second.batting]} innings`)
  if (c.hasErrors || b1 === null || b2 === null) return c.result()

  const fullBalls = rules.max_overs * rules.balls_per_over
  const firstComplete = first.wickets >= rules.max_wickets || b1 === fullBalls
  if (!firstComplete && !first.closed_reason) {
    c.error('FIRST_INNINGS_UNFINISHED', `${labels[first.batting]}'s innings ended at ${first.runs}/${first.wickets} in ${first.overs} overs: it is neither all out nor ${rules.max_overs} overs. Add the reason (e.g. rain) if it was cut short.`, 'innings[0]')
  }

  const target = sheet.revised_target ?? first.runs + 1
  if (sheet.revised_target !== undefined) {
    if (!isNonNegInt(sheet.revised_target) || sheet.revised_target < 1) c.error('BAD_TARGET', 'The revised target must be a positive whole number.', 'revised_target')
    c.warn('REVISED_TARGET', `A revised target of ${sheet.revised_target} was used (reduced overs / DLS). The reviewer should check it.`, 'revised_target')
  }

  const chaseWon = second.runs >= target
  const secondComplete = second.wickets >= rules.max_wickets || b2 === fullBalls
  if (chaseWon) {
    if (second.wickets >= rules.max_wickets) {
      c.error('WON_ALL_OUT', `${labels[second.batting]} cannot reach the target after losing all ${rules.max_wickets} wickets.`, 'innings[1]')
    }
    const overshoot = second.runs - target
    if (overshoot > rules.warn_overshoot) {
      c.warn('BIG_OVERSHOOT', `${labels[second.batting]} passed the target by ${overshoot} runs, but the chase stops once the target is reached. Please double-check.`, 'innings[1]')
    }
  } else if (!secondComplete && !second.closed_reason) {
    c.error('CHASE_UNFINISHED', `${labels[second.batting]} is ${second.runs}/${second.wickets} in ${second.overs} overs: the chase is not finished (not all out, overs left, target ${target} not reached).`, 'innings[1]')
  }
  if (c.hasErrors) return c.result()

  if (chaseWon) {
    const wk = rules.max_wickets - second.wickets
    return c.result({
      winner: second.batting,
      summary: `${labels[second.batting]} won by ${wk} wicket${wk === 1 ? '' : 's'} (${second.runs}/${second.wickets} in ${second.overs} ov, target ${target})`,
      detail: { margin: { wickets: wk } },
    })
  }
  const tied = sheet.revised_target === undefined ? second.runs === first.runs : second.runs === target - 1
  if (!tied) {
    const runs = target - 1 - second.runs
    return c.result({
      winner: first.batting,
      summary: `${labels[first.batting]} won by ${runs} run${runs === 1 ? '' : 's'} (${first.runs}/${first.wickets} vs ${second.runs}/${second.wickets})`,
      detail: { margin: { runs } },
    })
  }

  // Scores level: apply the tie-breaker.
  if (rules.tie_breaker === 'shared') {
    return c.result({ winner: null, summary: `Match tied (${first.runs} each)`, detail: { tie: true } })
  }
  if (rules.tie_breaker === 'run_rate') {
    const rr1 = (first.runs * rules.balls_per_over) / b1
    const rr2 = (second.runs * rules.balls_per_over) / b2
    c.warn('RUN_RATE_TIE', 'Tie decided on run rate using overs actually faced. KSLU should confirm how an all-out side’s overs are counted.')
    if (rr1 === rr2) {
      c.error('RUN_RATE_LEVEL', 'Scores and run rates are both level. Record a Super Over or the committee decision.')
      return c.result()
    }
    const w = rr1 > rr2 ? first.batting : second.batting
    return c.result({
      winner: w,
      summary: `Tied on ${first.runs}; ${labels[w]} won on higher run rate (${rr1.toFixed(2)} vs ${rr2.toFixed(2)})`,
      detail: { tie: true, run_rate: { [first.batting]: rr1, [second.batting]: rr2 } },
    })
  }

  // Super Over(s): 1 over, innings ends at 2 wickets; repeat while tied.
  const sos = sheet.super_overs ?? []
  if (sos.length === 0) {
    c.error('SUPER_OVER_REQUIRED', `Match tied on ${first.runs}: enter the Super Over (KSLU: tie → Super Over or higher run rate).`, 'super_overs')
    return c.result()
  }
  const soRules: CricketRules = { ...rules, max_overs_per_bowler: 1 }
  let w: Side | null = null
  sos.forEach((pair, i) => {
    if (w) {
      c.error('SUPER_OVER_NOT_NEEDED', `Super Over ${i + 1} is not needed: the previous one produced a winner.`, `super_overs[${i}]`)
      return
    }
    const [s1, s2] = pair
    if (!s1 || !s2 || s1.batting === s2.batting) {
      c.error('SUPER_OVER_SIDES', `Super Over ${i + 1}: each team bats once.`, `super_overs[${i}]`)
      return
    }
    checkInnings(s1, 1, 2, soRules, c, `super_overs[${i}][0]`, `Super Over ${i + 1} (${labels[s1.batting]})`)
    checkInnings(s2, 1, 2, soRules, c, `super_overs[${i}][1]`, `Super Over ${i + 1} (${labels[s2.batting]})`)
    if (c.hasErrors) return
    if (s2.runs > s1.runs) w = s2.batting
    else if (s1.runs > s2.runs) w = s1.batting
  })
  if (c.hasErrors) return c.result()
  if (!w) {
    c.error('SUPER_OVER_TIED', 'The last Super Over is also tied: enter another Super Over.', 'super_overs')
    return c.result()
  }
  const winSide: Side = w
  return c.result({
    winner: winSide,
    summary: `Tied on ${first.runs}; ${labels[winSide]} won the Super Over${sos.length > 1 ? ` (after ${sos.length})` : ''}`,
    detail: { tie: true, super_overs: sos.length },
  })
}
