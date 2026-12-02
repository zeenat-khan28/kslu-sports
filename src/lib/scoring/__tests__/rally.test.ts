import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { Checker } from '../types'
import { checkSet, validateRallyMatch, validateTie, type RubberSheet } from '../rally'
import { defaultsForEvent, subCompetitionProfile, BADMINTON_15, BADMINTON_21 } from '../profiles'

const codes = (r: { errors: { code: string }[] }) => r.errors.map((e) => e.code)

function set(score: [number, number], target: number, winBy: number, cap: number | null) {
  const c = new Checker()
  const w = checkSet(score, target, winBy, cap, c, 's')
  return { w, codes: c.errors.map((e) => e.code) }
}

const profileOf = (code: string) => {
  const d = defaultsForEvent(code)
  assert.ok(d, code)
  return d.profile
}

describe('set rules', () => {
  test('volleyball sets to 25, win by 2, no cap (FIVB 6.2)', () => {
    for (const ok of [[25, 23], [25, 0], [26, 24], [27, 25], [40, 38], [23, 25], [24, 26]] as [number, number][]) {
      assert.ok(set(ok, 25, 2, null).w, `${ok} should be valid`)
    }
    assert.deepEqual(set([25, 24], 25, 2, null).codes, ['SET_NOT_DECIDED'])
    assert.deepEqual(set([26, 23], 25, 2, null).codes, ['SET_OVERRUN'])
    assert.deepEqual(set([27, 24], 25, 2, null).codes, ['SET_OVERRUN'])
    assert.deepEqual(set([24, 22], 25, 2, null).codes, ['SET_UNFINISHED'])
    assert.deepEqual(set([25, 25], 25, 2, null).codes, ['SET_TIED'])
    assert.deepEqual(set([25, -1], 25, 2, null).codes, ['SET_NOT_NUMBERS'])
    assert.deepEqual(set([25.5, 20], 25, 2, null).codes, ['SET_NOT_NUMBERS'])
  })

  test('badminton 21 points, cap 30 (BWF)', () => {
    for (const ok of [[21, 19], [21, 0], [22, 20], [29, 27], [30, 28], [30, 29], [29, 30]] as [number, number][]) {
      assert.ok(set(ok, 21, 2, 30).w, `${ok} should be valid`)
    }
    assert.deepEqual(set([21, 20], 21, 2, 30).codes, ['SET_NOT_DECIDED'])
    assert.deepEqual(set([23, 20], 21, 2, 30).codes, ['SET_OVERRUN'])
    assert.deepEqual(set([31, 29], 21, 2, 30).codes, ['SET_OVER_CAP'])
    assert.deepEqual(set([30, 27], 21, 2, 30).codes, ['SET_OVERRUN'])
  })

  test('badminton 15-point option, cap 21', () => {
    assert.ok(set([15, 13], 15, 2, 21).w)
    assert.ok(set([21, 20], 15, 2, 21).w)
    assert.deepEqual(set([22, 20], 15, 2, 21).codes, ['SET_OVER_CAP'])
  })

  test('table tennis 11 points, win by 2, no cap (ITTF)', () => {
    for (const ok of [[11, 9], [11, 0], [12, 10], [15, 13]] as [number, number][]) assert.ok(set(ok, 11, 2, null).w, `${ok}`)
    assert.deepEqual(set([11, 10], 11, 2, null).codes, ['SET_NOT_DECIDED'])
    assert.deepEqual(set([13, 10], 11, 2, null).codes, ['SET_OVERRUN'])
    assert.deepEqual(set([12, 9], 11, 2, null).codes, ['SET_OVERRUN'])
  })

  test('tennikoit 11 points, cap 12', () => {
    assert.ok(set([12, 11], 11, 2, 12).w)
    assert.ok(set([12, 10], 11, 2, 12).w)
    assert.deepEqual(set([13, 11], 11, 2, 12).codes, ['SET_OVER_CAP'])
    assert.deepEqual(set([12, 9], 11, 2, 12).codes, ['SET_OVERRUN'])
  })
})

describe('volleyball match (KSLU 2.5: best of 3, third set to 15)', () => {
  const p = profileOf('VOLLEYBALL-M')
  assert.equal(p.kind, 'volleyball')
  const rules = (p as { match: import('../rally').SetRules }).match

  test('PRD #1: 25–23, 23–25, 15–12 → A wins 2–1', () => {
    const r = validateRallyMatch({ sets: [[25, 23], [23, 25], [15, 12]] }, rules, { A: 'SDM', B: 'JSS' })
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.winner, 'A')
    assert.equal(r.outcome?.summary, 'SDM won 2–1 (25–23, 23–25, 15–12)')
  })
  test('PRD #2: a 26–23 set is blocked', () => {
    assert.deepEqual(codes(validateRallyMatch({ sets: [[26, 23], [25, 20]] }, rules)), ['SET_OVERRUN'])
  })
  test('third set of 25–20 is blocked: the deciding set ends at 15', () => {
    assert.deepEqual(codes(validateRallyMatch({ sets: [[25, 20], [20, 25], [25, 20]] }, rules)), ['SET_OVERRUN'])
  })
  test('third set of 25–23 is legal: a long deuce from 14–14 (win by 2, no cap)', () => {
    assert.ok(validateRallyMatch({ sets: [[25, 20], [20, 25], [25, 23]] }, rules).ok)
  })
  test('third set after 2–0 is blocked', () => {
    assert.deepEqual(codes(validateRallyMatch({ sets: [[25, 20], [25, 18], [15, 10]] }, rules)), ['MATCH_ALREADY_DECIDED'])
  })
  test('unfinished match is blocked', () => {
    assert.deepEqual(codes(validateRallyMatch({ sets: [[25, 20], [20, 25]] }, rules)), ['MATCH_UNFINISHED'])
  })
  test('one-sided set gives a warning, not an error', () => {
    const r = validateRallyMatch({ sets: [[25, 3], [25, 20]] }, rules)
    assert.ok(r.ok)
    assert.deepEqual(r.warnings.map((w) => w.code), ['LOPSIDED_SET'])
  })
  test('walkover needs a reason and a winner', () => {
    assert.deepEqual(codes(validateRallyMatch({ sets: [], special: { type: 'walkover', winner: 'A', reason: '' } }, rules)), ['REASON_REQUIRED'])
    const r = validateRallyMatch({ sets: [], special: { type: 'walkover', winner: 'B', reason: 'Did not report within 30 minutes', did_not_report: true } }, rules, { A: 'X', B: 'Y' })
    assert.ok(r.ok)
    assert.equal(r.outcome?.winner, 'B')
  })
  test('empty sheet is blocked', () => {
    assert.deepEqual(codes(validateRallyMatch({ sets: [] }, rules)), ['NO_SETS'])
  })
})

describe('throwball (KSLU 2.11)', () => {
  const p = subCompetitionProfile('throwball')!
  test('21-point sets, best of 3', () => {
    assert.equal(p.kind, 'throwball')
    const rules = (p as { match: import('../rally').SetRules }).match
    assert.ok(validateRallyMatch({ sets: [[21, 15], [18, 21], [21, 19]] }, rules).ok)
    assert.deepEqual(codes(validateRallyMatch({ sets: [[21, 20], [21, 10]] }, rules)), ['SET_NOT_DECIDED'])
  })
  test('15-point option works by changing the setting only', () => {
    const rules = { ...(p as { match: import('../rally').SetRules }).match, target: 15 }
    assert.ok(validateRallyMatch({ sets: [[15, 10], [15, 13]] }, rules).ok)
  })
})

// ---------------------------------------------------------------------------
// Team ties
// ---------------------------------------------------------------------------

const rubber = (key: string, a: string[], b: string[], sets: [number, number][]): RubberSheet => ({ key, playersA: a, playersB: b, sets })
const WIN: [number, number][] = [[21, 15], [21, 18]]
const LOSE: [number, number][] = [[15, 21], [18, 21]]

describe('badminton men tie (KSLU 2.2: S1, S2, D1, RS, RD; first to 3)', () => {
  const p = profileOf('BADMINTON-M') as { kind: 'badminton'; tie: import('../rally').TieRules }

  test('3–1 win stops after the 4th rubber', () => {
    const r = validateTie(
      {
        squadA: ['a1', 'a2', 'a3', 'a4'],
        squadB: ['b1', 'b2', 'b3'],
        rubbers: [
          rubber('S1', ['a1'], ['b1'], WIN),
          rubber('S2', ['a2'], ['b2'], LOSE),
          rubber('D1', ['a3', 'a4'], ['b2', 'b3'], WIN),
          rubber('RS', ['a1'], ['b2'], WIN),
        ],
      },
      p.tie,
      { A: 'SDM', B: 'KLE' },
    )
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.summary, 'SDM won the tie 3–1')
  })
  test('PRD #3: a game of 30–29 is accepted; 31–29 is blocked', () => {
    const base = [rubber('S1', ['a1'], ['b1'], [[30, 29], [21, 10]]), rubber('S2', ['a2'], ['b2'], WIN), rubber('D1', ['a1', 'a2'], ['b1', 'b2'], WIN)]
    assert.ok(validateTie({ rubbers: base }, p.tie).ok)
    const bad = [rubber('S1', ['a1'], ['b1'], [[31, 29], [21, 10]]), ...base.slice(1)]
    assert.ok(codes(validateTie({ rubbers: bad }, p.tie)).includes('SET_OVER_CAP'))
  })
  test('a rubber after the tie is decided is blocked', () => {
    const r = validateTie(
      {
        rubbers: [
          rubber('S1', ['a1'], ['b1'], WIN),
          rubber('S2', ['a2'], ['b2'], WIN),
          rubber('D1', ['a3', 'a4'], ['b1', 'b2'], WIN),
          rubber('RS', ['a1'], ['b2'], WIN),
        ],
      },
      p.tie,
    )
    assert.ok(codes(r).includes('RUBBER_AFTER_DECIDED'))
  })
  test('rubbers out of KSLU order are blocked', () => {
    assert.ok(codes(validateTie({ rubbers: [rubber('D1', ['a1', 'a2'], ['b1', 'b2'], WIN)] }, p.tie)).includes('RUBBER_ORDER'))
  })
  test('doubles needs two players; squad over 5 is blocked', () => {
    assert.ok(codes(validateTie({ rubbers: [rubber('S1', ['a1'], ['b1'], WIN), rubber('S2', ['a2'], ['b2'], WIN), rubber('D1', ['a3'], ['b1', 'b2'], WIN)] }, p.tie)).includes('RUBBER_PLAYERS'))
    assert.ok(codes(validateTie({ squadA: ['1', '2', '3', '4', '5', '6'], rubbers: [rubber('S1', ['1'], ['b'], WIN)] }, p.tie)).includes('SQUAD_SIZE'))
  })
  test('player not in squad is blocked', () => {
    assert.ok(codes(validateTie({ squadA: ['a1', 'a2', 'a3'], rubbers: [rubber('S1', ['zz'], ['b1'], WIN)] }, p.tie)).includes('NOT_IN_SQUAD'))
  })
  test('doubtful pairings only WARN until KSLU confirms (strict_pairing false)', () => {
    const r = validateTie(
      {
        rubbers: [
          rubber('S1', ['a1'], ['b1'], WIN),
          rubber('S2', ['a1'], ['b2'], LOSE), // same player in two singles
          rubber('D1', ['a2', 'a3'], ['b1', 'b2'], WIN),
          rubber('RS', ['a1'], ['b1'], WIN), // repeats S1 pairing
        ],
      },
      p.tie,
    )
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.deepEqual(r.warnings.map((w) => w.code).sort(), ['REVERSE_REPEAT', 'SINGLES_LIMIT'])
  })
  test('same checks become errors once strict_pairing is switched on', () => {
    const r = validateTie({ rubbers: [rubber('S1', ['a1'], ['b1'], WIN), rubber('S2', ['a1'], ['b2'], WIN)] }, { ...p.tie, strict_pairing: true })
    assert.ok(codes(r).includes('SINGLES_LIMIT'))
  })
  test('15-point games by setting only', () => {
    const tie = { ...p.tie, match: BADMINTON_15 }
    const W15: [number, number][] = [[15, 10], [15, 12]]
    assert.ok(validateTie({ rubbers: [rubber('S1', ['a'], ['b'], W15), rubber('S2', ['c'], ['d'], W15), rubber('D1', ['a', 'c'], ['b', 'd'], W15)] }, tie).ok)
    assert.notEqual(tie.match, BADMINTON_21)
  })
})

describe('badminton women tie (KSLU: S1, D1, RS; first to 2)', () => {
  const p = profileOf('BADMINTON-W') as { kind: 'badminton'; tie: import('../rally').TieRules }
  test('2–0 win', () => {
    const r = validateTie({ rubbers: [rubber('S1', ['a1'], ['b1'], WIN), rubber('D1', ['a1', 'a2'], ['b1', 'b2'], WIN)] }, p.tie)
    assert.ok(r.ok)
    assert.equal(r.outcome?.winner, 'A')
  })
  test('squad of 4 is blocked (max 3)', () => {
    assert.ok(codes(validateTie({ squadA: ['1', '2', '3', '4'], rubbers: [rubber('S1', ['1'], ['b'], WIN)] }, p.tie)).includes('SQUAD_SIZE'))
  })
})

describe('table tennis men tie (KSLU 2.6: A–X, B–Y, C–Z, A–Y, B–X; best of 5 games)', () => {
  const p = profileOf('TT-M') as { kind: 'table_tennis'; tie: import('../rally').TieRules }
  const W5: [number, number][] = [[11, 7], [9, 11], [11, 8], [11, 9]]
  const L5: [number, number][] = [[7, 11], [11, 9], [8, 11], [9, 11]]

  test('valid 3–2 tie with consistent letters', () => {
    const r = validateTie(
      {
        rubbers: [
          rubber('AX', ['p1'], ['q1'], W5),
          rubber('BY', ['p2'], ['q2'], L5),
          rubber('CZ', ['p3'], ['q3'], W5),
          rubber('AY', ['p1'], ['q2'], L5),
          rubber('BX', ['p2'], ['q1'], W5),
        ],
      },
      p.tie,
    )
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.summary, 'A won the tie 3–2')
  })
  test('player letters must stay consistent (A is the same person in rubbers 1 and 4)', () => {
    const r = validateTie(
      { rubbers: [rubber('AX', ['p1'], ['q1'], W5), rubber('BY', ['p2'], ['q2'], L5), rubber('CZ', ['p3'], ['q3'], W5), rubber('AY', ['p9'], ['q2'], W5)] },
      p.tie,
    )
    assert.ok(codes(r).includes('LINEUP_SLOT'))
  })
  test('one player cannot hold two letters', () => {
    const r = validateTie({ rubbers: [rubber('AX', ['p1'], ['q1'], W5), rubber('BY', ['p1'], ['q2'], W5)] }, p.tie)
    assert.ok(codes(r).includes('LINEUP_SLOT'))
  })
  test('a 6th game is impossible in best of 5; 11–10 is impossible', () => {
    assert.ok(codes(validateTie({ rubbers: [rubber('AX', ['p1'], ['q1'], [[11, 7], [11, 8], [11, 9], [11, 5]])] }, p.tie)).includes('MATCH_ALREADY_DECIDED'))
    assert.ok(codes(validateTie({ rubbers: [rubber('AX', ['p1'], ['q1'], [[11, 10], [11, 8], [11, 9]])] }, p.tie)).includes('SET_NOT_DECIDED'))
  })
})

describe('table tennis women (best of 3 games; 3rd rubber flexible)', () => {
  const p = profileOf('TT-W') as { kind: 'table_tennis'; tie: import('../rally').TieRules }
  test('best of 3 games', () => {
    const r = validateTie({ rubbers: [rubber('AX', ['a'], ['x'], [[11, 5], [11, 6]]), rubber('BY', ['b'], ['y'], [[11, 5], [11, 6]])] }, p.tie)
    assert.ok(r.ok)
    assert.ok(codes(validateTie({ rubbers: [rubber('AX', ['a'], ['x'], [[11, 5], [11, 6], [11, 3]])] }, p.tie)).includes('MATCH_ALREADY_DECIDED'))
  })
})

describe('tennikoit tie (KSLU 2.12: Singles, Doubles, Reverse Singles; 11 points)', () => {
  const p = subCompetitionProfile('tennikoit') as { kind: 'tennikoit'; tie: import('../rally').TieRules }
  test('2–1 win', () => {
    const r = validateTie(
      {
        rubbers: [
          rubber('S1', ['a1'], ['b1'], [[11, 6], [11, 8]]),
          rubber('D1', ['a1', 'a2'], ['b1', 'b2'], [[6, 11], [11, 9], [9, 11]]),
          rubber('RS', ['a2'], ['b2'], [[12, 11], [11, 4]]),
        ],
      },
      p.tie,
    )
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.winner, 'A')
  })
})
