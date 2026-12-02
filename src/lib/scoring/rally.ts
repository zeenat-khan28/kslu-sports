/**
 * "Rally set" sports: volleyball, badminton, table tennis, throwball, tennikoit.
 * One checker, different numbers. See docs/SPORT_RULES_REFERENCE.md §2.
 */
import { Checker, checkSpecial, isNonNegInt, other, type Side, type SpecialResult, type ValidationResult } from './types'

export type SetRules = {
  /** Points needed to win a set/game, e.g. 25, 21, 15, 11. */
  target: number
  /** Lead needed once the target is reached (2 in every KSLU rally sport). */
  win_by: number
  /** Maximum score (badminton 30). null = no cap. */
  cap: number | null
  /** Sets/games in a match, e.g. 3 or 5. */
  best_of: number
  /** Different target for the last possible set (volleyball 15). null = same as target. */
  deciding_set_target: number | null
  /** Warn when a set is won with the loser at or below this score (likely typo). null = never. */
  lopsided_warn_at_or_below?: number | null
}

/** A set score is [pointsA, pointsB]. */
export type SetScore = [number, number]

export type RallyMatchSheet = {
  sets: SetScore[]
  special?: SpecialResult
}

const fmt = (s: SetScore) => `${s[0]}–${s[1]}`

/** Validates one set against the rules. Returns the set winner, or null if invalid. */
export function checkSet(score: SetScore, target: number, winBy: number, cap: number | null, c: Checker, path: string): Side | null {
  const [a, b] = score
  if (!isNonNegInt(a) || !isNonNegInt(b)) {
    c.error('SET_NOT_NUMBERS', `Set ${fmt(score)}: points must be whole numbers, 0 or more.`, path)
    return null
  }
  if (a === b) {
    c.error('SET_TIED', `Set ${fmt(score)}: a set cannot end level.`, path)
    return null
  }
  const w = Math.max(a, b)
  const l = Math.min(a, b)
  const winner: Side = a > b ? 'A' : 'B'

  if (w < target) {
    c.error('SET_UNFINISHED', `Set ${fmt(score)}: not finished. A set is won at ${target} points.`, path)
    return null
  }

  // Sports without a "win by" margin: first to the target wins.
  if (winBy <= 1) {
    if (w !== target) {
      c.error('SET_OVERRUN', `Set ${fmt(score)}: the set ends as soon as a side reaches ${target}.`, path)
      return null
    }
    return winner
  }

  if (cap !== null && w > cap) {
    c.error('SET_OVER_CAP', `Set ${fmt(score)}: the maximum score is ${cap} (at ${cap - 1}-all the next point wins).`, path)
    return null
  }

  if (w === target) {
    if (l > target - winBy) {
      c.error(
        'SET_NOT_DECIDED',
        `Set ${fmt(score)}: at ${target - 1}-all play continues until one side leads by ${winBy}, so ${target}–${l} is not a finished set.`,
        path,
      )
      return null
    }
    return winner
  }

  // w > target: the set went past the target, so it must have been level at (target - 1) or later.
  if (cap !== null && w === cap) {
    // At (cap - 1)-all the next point wins; (cap)-(cap-2) is a normal 2-point finish.
    if (l < cap - winBy) {
      c.error('SET_OVERRUN', `Set ${fmt(score)}: impossible. Above ${target} points the set ends as soon as one side leads by ${winBy}.`, path)
      return null
    }
    return winner
  }
  if (w - l > winBy) {
    c.error(
      'SET_OVERRUN',
      `Set ${fmt(score)}: impossible. Above ${target} points the set ends as soon as one side leads by ${winBy} (e.g. ${l + winBy}–${l}).`,
      path,
    )
    return null
  }
  if (w - l < winBy) {
    c.error('SET_NOT_DECIDED', `Set ${fmt(score)}: not finished, the winner must lead by ${winBy}.`, path)
    return null
  }
  return winner
}

/** Validates a whole rally match (all sets) and works out the winner. */
export function checkRallyMatch(sheet: RallyMatchSheet, rules: SetRules, c: Checker, labels = { A: 'A', B: 'B' }) {
  if (sheet.special) {
    const outcome = checkSpecial(sheet.special, c, labels)
    if (sheet.special.type !== 'retired' || !outcome) return outcome
    // Retired: completed sets must still be valid; the last set may be unfinished.
    const sets = sheet.sets ?? []
    sets.slice(0, -1).forEach((s, i) => checkSet(s, setTarget(rules, i), rules.win_by, rules.cap, c, `sets[${i}]`))
    return outcome
  }

  const sets = Array.isArray(sheet.sets) ? sheet.sets : []
  if (sets.length === 0) {
    c.error('NO_SETS', 'Enter at least one set score.')
    return null
  }
  if (!Number.isInteger(rules.best_of) || rules.best_of < 1 || rules.best_of % 2 === 0) {
    c.error('BAD_FORMAT', `Format error: best_of must be an odd number (got ${rules.best_of}).`)
    return null
  }
  if (sets.length > rules.best_of) {
    c.error('TOO_MANY_SETS', `Best of ${rules.best_of}: at most ${rules.best_of} sets can be played (${sets.length} entered).`)
  }

  const needed = (rules.best_of + 1) / 2
  const won = { A: 0, B: 0 }
  let decidedAt = -1

  sets.forEach((s, i) => {
    if (decidedAt >= 0) {
      c.error('MATCH_ALREADY_DECIDED', `Set ${i + 1} (${fmt(s)}) cannot be played: the match was already won ${won.A}–${won.B}.`, `sets[${i}]`)
      return
    }
    const target = setTarget(rules, i)
    const w = checkSet(s, target, rules.win_by, rules.cap, c, `sets[${i}]`)
    if (!w) return
    won[w]++
    if (rules.lopsided_warn_at_or_below != null && Math.min(...s) <= rules.lopsided_warn_at_or_below) {
      c.warn('LOPSIDED_SET', `Set ${i + 1} (${fmt(s)}) is very one-sided. Please double-check it.`, `sets[${i}]`)
    }
    if (won[w] === needed) decidedAt = i
  })

  if (c.hasErrors) return null
  if (decidedAt < 0) {
    c.error('MATCH_UNFINISHED', `Best of ${rules.best_of}: a side needs ${needed} sets to win (currently ${won.A}–${won.B}).`)
    return null
  }
  const winner: Side = won.A > won.B ? 'A' : 'B'
  return {
    winner,
    summary: `${labels[winner]} won ${Math.max(won.A, won.B)}–${Math.min(won.A, won.B)} (${sets.map(fmt).join(', ')})`,
    detail: { setsA: won.A, setsB: won.B },
  }
}

function setTarget(rules: SetRules, index: number): number {
  const isDeciding = index === rules.best_of - 1
  return isDeciding && rules.deciding_set_target ? rules.deciding_set_target : rules.target
}

export function validateRallyMatch(sheet: RallyMatchSheet, rules: SetRules, labels?: { A: string; B: string }): ValidationResult {
  const c = new Checker()
  const outcome = checkRallyMatch(sheet, rules, c, labels)
  return c.result(outcome ?? undefined)
}

// ---------------------------------------------------------------------------
// Team ties (badminton, table tennis, tennikoit): a list of rubbers, first to N
// ---------------------------------------------------------------------------

export type RubberDef = {
  key: string
  label: string
  kind: 'singles' | 'doubles'
  /** Reverse singles/doubles: the same player may appear again. */
  reverse?: boolean
  /** Letter slots for line-up order (table tennis), e.g. ['A'] vs ['X']; 'A|B|C' = any of. */
  slotsA?: string[]
  slotsB?: string[]
  /** This rubber must not repeat the exact pairing of another rubber (by key). */
  not_repeat_of?: string
}

export type TieRules = {
  rubbers: RubberDef[]
  /** Rubbers a team must win, e.g. 3 of 5 or 2 of 3. */
  tie_win: number
  /** Keep playing the remaining rubbers after the tie is decided. */
  play_all: boolean
  squad_min: number
  squad_max: number
  /** Each rubber is a rally match with these rules. */
  match: SetRules
  /** Pairing rules not yet confirmed by KSLU: false = warnings, true = errors. */
  strict_pairing: boolean
  /** A player may play at most this many singles rubbers (reverse rubbers excluded). */
  max_singles_per_player?: number
}

export type RubberSheet = {
  key: string
  playersA: string[]
  playersB: string[]
  sets: SetScore[]
  special?: SpecialResult
}

export type TieSheet = {
  squadA?: string[]
  squadB?: string[]
  rubbers: RubberSheet[]
  special?: SpecialResult
}

export function validateTie(sheet: TieSheet, rules: TieRules, labels = { A: 'A', B: 'B' }): ValidationResult {
  const c = new Checker()
  if (sheet.special) return c.result(checkSpecial(sheet.special, c, labels) ?? undefined)

  const pairing = (code: string, msg: string, path?: string) => (rules.strict_pairing ? c.error(code, msg, path) : c.warn(code, msg, path))

  for (const side of ['A', 'B'] as const) {
    const squad = side === 'A' ? sheet.squadA : sheet.squadB
    if (!squad) continue
    if (new Set(squad).size !== squad.length) c.error('SQUAD_DUPLICATE', `${labels[side]}: a player is listed twice in the squad.`)
    if (squad.length < rules.squad_min || squad.length > rules.squad_max) {
      c.error('SQUAD_SIZE', `${labels[side]}: the squad must have ${rules.squad_min}–${rules.squad_max} players (has ${squad.length}).`)
    }
  }

  const rubbers = Array.isArray(sheet.rubbers) ? sheet.rubbers : []
  if (rubbers.length === 0) {
    c.error('NO_RUBBERS', 'Enter at least one match (rubber) of the tie.')
    return c.result()
  }
  if (rubbers.length > rules.rubbers.length) {
    c.error('TOO_MANY_RUBBERS', `This tie has at most ${rules.rubbers.length} matches (${rubbers.length} entered).`)
  }

  const won = { A: 0, B: 0 }
  let decided: Side | null = null
  const slotMap: Record<Side, Map<string, string>> = { A: new Map(), B: new Map() }
  const singlesCount: Record<Side, Map<string, number>> = { A: new Map(), B: new Map() }
  const played = new Map<string, RubberSheet>()

  rubbers.forEach((r, i) => {
    const def = rules.rubbers[i]
    const path = `rubbers[${i}]`
    if (!def) return
    if (r.key !== def.key) {
      c.error('RUBBER_ORDER', `Match ${i + 1} should be ${def.label} (got "${r.key}"). KSLU order: ${rules.rubbers.map((d) => d.label).join(', ')}.`, path)
      return
    }
    if (decided && !rules.play_all) {
      c.error('RUBBER_AFTER_DECIDED', `${def.label} cannot be played: ${labels[decided]} already won the tie ${won.A}–${won.B}.`, path)
      return
    }

    const size = def.kind === 'singles' ? 1 : 2
    for (const side of ['A', 'B'] as const) {
      const players = (side === 'A' ? r.playersA : r.playersB) ?? []
      const squad = side === 'A' ? sheet.squadA : sheet.squadB
      if (players.length !== size) {
        c.error('RUBBER_PLAYERS', `${def.label}: ${labels[side]} needs ${size} player${size > 1 ? 's' : ''} (has ${players.length}).`, path)
        continue
      }
      if (new Set(players).size !== players.length) c.error('RUBBER_SAME_PLAYER', `${def.label}: the same player is listed twice.`, path)
      if (squad) {
        for (const p of players) if (!squad.includes(p)) c.error('NOT_IN_SQUAD', `${def.label}: ${p} is not in ${labels[side]}'s squad.`, path)
      }
      // Line-up letter slots (table tennis A/B/C vs X/Y/Z).
      const slots = side === 'A' ? def.slotsA : def.slotsB
      if (slots && players.length === size) checkSlots(slots, players, slotMap[side], def.label, labels[side], pairing, path)
      // Singles limit (badminton): reverse rubbers are excluded.
      if (def.kind === 'singles' && !def.reverse && rules.max_singles_per_player) {
        const p = players[0]
        const n = (singlesCount[side].get(p) ?? 0) + 1
        singlesCount[side].set(p, n)
        if (n > rules.max_singles_per_player) {
          pairing('SINGLES_LIMIT', `${def.label}: ${p} already played a singles match in this tie.`, path)
        }
      }
    }

    if (def.not_repeat_of) {
      const prev = played.get(def.not_repeat_of)
      if (prev && same(prev.playersA, r.playersA) && same(prev.playersB, r.playersB)) {
        pairing('REVERSE_REPEAT', `${def.label} repeats the same pairing as ${rules.rubbers.find((d) => d.key === def.not_repeat_of)?.label}.`, path)
      }
    }
    played.set(r.key, r)

    const sub = new Checker()
    const outcome = checkRallyMatch({ sets: r.sets, special: r.special }, rules.match, sub, labels)
    c.absorb(sub, path)
    if (outcome?.winner) {
      won[outcome.winner]++
      if (!decided && won[outcome.winner] === rules.tie_win) decided = outcome.winner
    }
  })

  if (c.hasErrors) return c.result()
  if (!decided) {
    c.error('TIE_UNFINISHED', `A team needs ${rules.tie_win} wins to take the tie (currently ${won.A}–${won.B}).`)
    return c.result()
  }
  const w: Side = decided
  return c.result({
    winner: w,
    summary: `${labels[w]} won the tie ${won[w]}–${won[other(w)]}`,
    detail: { rubbersA: won.A, rubbersB: won.B },
  })
}

function same(a: string[] = [], b: string[] = []) {
  return a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|')
}

function checkSlots(
  slots: string[],
  players: string[],
  map: Map<string, string>,
  label: string,
  team: string,
  report: (code: string, msg: string, path?: string) => void,
  path: string,
) {
  slots.forEach((slot, idx) => {
    const p = players[idx]
    if (!p) return
    const options = slot.split('|')
    if (options.length > 1) {
      // Flexible slot: player must already hold one of these letters, if those letters are known.
      const known = options.map((o) => map.get(o)).filter(Boolean)
      if (known.length === options.length && !known.includes(p)) {
        report('LINEUP_SLOT', `${label}: ${p} is not one of ${team}'s players ${options.join('/')}.`, path)
      }
      return
    }
    const letter = options[0]
    const holder = map.get(letter)
    if (holder && holder !== p) {
      report('LINEUP_SLOT', `${label}: player ${letter} for ${team} was ${holder} earlier, not ${p}.`, path)
      return
    }
    for (const [l, name] of map) {
      if (name === p && l !== letter) {
        report('LINEUP_SLOT', `${label}: ${p} is already ${team}'s player ${l}, so cannot also be ${letter}.`, path)
        return
      }
    }
    map.set(letter, p)
  })
}
