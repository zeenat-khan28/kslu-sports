import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { validateBasketball, validateFootball, validateKabaddi, isPossibleShootout, possibleShootoutScores, type KabaddiBreakdown } from '../timed'
import { defaultsForEvent } from '../profiles'

const codes = (r: { errors: { code: string }[] }) => r.errors.map((e) => e.code)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rulesOf = (code: string): any => (defaultsForEvent(code)!.profile as { rules: unknown }).rules

describe('basketball (KSLU 2.7 + FIBA)', () => {
  const rules = rulesOf('BASKETBALL-M')

  test('normal win, quarters add up', () => {
    const r = validateBasketball({ periods: [[12, 10], [8, 9], [14, 11], [10, 6]], final: [44, 36] }, rules, { A: 'SDM', B: 'KLE' })
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.summary, 'SDM won 44–36')
  })
  test('PRD #5: tied with no overtime is blocked', () => {
    assert.deepEqual(codes(validateBasketball({ periods: [[10, 10], [10, 10], [10, 10], [10, 10]] }, rules)), ['DRAW_NOT_ALLOWED'])
  })
  test('overtime until a winner', () => {
    const r = validateBasketball({ periods: [[10, 10], [10, 10], [10, 10], [10, 10]], overtimes: [[5, 5], [7, 4]] }, rules)
    assert.ok(r.ok)
    assert.match(r.outcome!.summary, /after 2 overtimes/)
  })
  test('overtime when not level is blocked; extra overtime after a winner is blocked', () => {
    assert.deepEqual(codes(validateBasketball({ periods: [[10, 8], [10, 10], [10, 10], [10, 10]], overtimes: [[5, 3]] }, rules)), ['OT_NOT_NEEDED'])
    assert.deepEqual(codes(validateBasketball({ periods: [[10, 10], [10, 10], [10, 10], [10, 10]], overtimes: [[7, 4], [2, 2]] }, rules)), ['OT_NOT_NEEDED'])
  })
  test('final not matching the quarters is blocked; missing quarter is blocked', () => {
    assert.deepEqual(codes(validateBasketball({ periods: [[12, 10], [8, 9], [14, 11], [10, 6]], final: [45, 36] }, rules)), ['TOTAL_MISMATCH'])
    assert.deepEqual(codes(validateBasketball({ periods: [[12, 10], [8, 9], [14, 11]] }, rules)), ['PERIOD_COUNT'])
  })
  test('negative score blocked; very high quarter only warns', () => {
    assert.deepEqual(codes(validateBasketball({ periods: [[-1, 10], [8, 9], [14, 11], [10, 6]] }, rules)), ['BAD_SCORE'])
    const r = validateBasketball({ periods: [[35, 10], [8, 9], [14, 11], [10, 6]] }, rules)
    assert.ok(r.ok)
    assert.ok(r.warnings.some((w) => w.code === 'HIGH_PERIOD'))
  })
  test('forfeit is recorded as 20–0 (FIBA)', () => {
    const r = validateBasketball({ periods: [], special: { type: 'forfeit', winner: 'B', reason: 'Fewer than 5 players' } }, rules)
    assert.ok(r.ok)
    assert.deepEqual((r.outcome!.detail as { score: number[] }).score, [0, 20])
  })
})

describe('football penalty shoot-out (IFAB Law 10)', () => {
  test('possible scores', () => {
    for (const [a, b] of [[3, 0], [0, 3], [4, 1], [4, 2], [4, 3], [5, 4], [5, 3], [3, 2], [7, 6], [1, 0], [10, 9]]) {
      assert.ok(isPossibleShootout(a, b), `${a}-${b} should be possible`)
    }
  })
  test('impossible scores', () => {
    for (const [a, b] of [[5, 1], [6, 4], [5, 0], [4, 0], [7, 5], [3, 3]]) {
      assert.equal(isPossibleShootout(a, b), false, `${a}-${b} should be impossible`)
    }
  })
  test('every regulation result is at most 5 goals', () => {
    for (const s of possibleShootoutScores(5)) {
      const [a, b] = s.split('-').map(Number)
      assert.ok(a <= 5 && b <= 5)
    }
  })
})

describe('football (KSLU 2.9: extra time + penalties in knockouts)', () => {
  const rules = rulesOf('FOOTBALL-M')

  test('PRD #4: knockout 1–1 without tie-break is blocked; with ET 1–1 and 4–3 pens is accepted', () => {
    assert.deepEqual(codes(validateFootball({ full_time: [1, 1] }, rules, { knockout: true })), ['ET_REQUIRED'])
    const r = validateFootball({ half_time: [0, 1], full_time: [1, 1], extra_time: [1, 1], penalties: [4, 3] }, rules, { knockout: true }, { A: 'SDM', B: 'JSS' })
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.winner, 'A')
    assert.equal(r.outcome?.summary, 'SDM won 1–1, 4–3 on penalties')
  })
  test('level after ET needs penalties', () => {
    assert.deepEqual(codes(validateFootball({ full_time: [2, 2], extra_time: [2, 2] }, rules, { knockout: true })), ['PENS_REQUIRED'])
  })
  test('winner in extra time', () => {
    const r = validateFootball({ full_time: [0, 0], extra_time: [0, 1] }, rules, { knockout: true }, { A: 'X', B: 'Y' })
    assert.ok(r.ok)
    assert.equal(r.outcome?.summary, 'Y won 1–0 after extra time')
  })
  test('impossible shoot-out score is blocked', () => {
    assert.deepEqual(codes(validateFootball({ full_time: [1, 1], extra_time: [1, 1], penalties: [5, 1] }, rules, { knockout: true })), ['PENS_IMPOSSIBLE'])
    assert.deepEqual(codes(validateFootball({ full_time: [1, 1], extra_time: [1, 1], penalties: [4, 4] }, rules, { knockout: true })), ['PENS_LEVEL'])
  })
  test('extra time / penalties when not level are blocked', () => {
    assert.deepEqual(codes(validateFootball({ full_time: [2, 1], extra_time: [2, 1] }, rules, { knockout: true })), ['ET_NOT_NEEDED'])
    assert.deepEqual(codes(validateFootball({ full_time: [1, 1], extra_time: [2, 1], penalties: [4, 3] }, rules, { knockout: true })), ['PENS_NOT_NEEDED'])
  })
  test('extra-time score lower than full time is blocked; half time above full time is blocked', () => {
    assert.deepEqual(codes(validateFootball({ full_time: [1, 1], extra_time: [1, 0], penalties: [3, 0] }, rules, { knockout: true })), ['ET_LT_FT'])
    assert.deepEqual(codes(validateFootball({ half_time: [2, 0], full_time: [1, 1], extra_time: [2, 1] }, rules, { knockout: true })), ['HT_GT_FT'])
  })
  test('league allows a draw but no ET/penalties', () => {
    const r = validateFootball({ full_time: [2, 2] }, rules, { knockout: false })
    assert.ok(r.ok)
    assert.equal(r.outcome?.winner, null)
    assert.deepEqual(codes(validateFootball({ full_time: [2, 2], penalties: [4, 3] }, rules, { knockout: false })), ['NO_TIEBREAK_IN_LEAGUE'])
  })
  test('more than 5 substitutions blocked (KSLU)', () => {
    assert.deepEqual(codes(validateFootball({ full_time: [2, 0], substitutions: [6, 3] }, rules, { knockout: true })), ['TOO_MANY_SUBS'])
  })
})

describe('kabaddi (KSLU 2.4 + AKFI)', () => {
  const rules = rulesOf('KABADDI-W')
  const bd = (raid: number, bonus: number, tackle: number, super_tackle: number, all_out: number, technical = 0): KabaddiBreakdown => ({ raid, bonus, tackle, super_tackle, all_out, technical })

  test('breakdown adds up → valid', () => {
    const r = validateKabaddi({ half_time: [12, 10], full_time: [25, 20], breakdown: { A: bd(12, 3, 4, 2, 4), B: bd(10, 2, 6, 0, 2) } }, rules, { knockout: true }, { A: 'SDM', B: 'KLE' })
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.summary, 'SDM won 25–20')
  })
  test('breakdown not adding up is blocked', () => {
    assert.deepEqual(codes(validateKabaddi({ full_time: [25, 20], breakdown: { A: bd(12, 3, 4, 2, 2), B: bd(10, 2, 6, 0, 2) } }, rules, { knockout: true })), ['BREAKDOWN_MISMATCH'])
  })
  test('all-out and super-tackle points must be multiples of 2 (KSLU)', () => {
    const r = validateKabaddi({ full_time: [25, 20], breakdown: { A: bd(12, 4, 4, 2, 3), B: bd(10, 2, 6, 1, 1) } }, rules, { knockout: true })
    assert.deepEqual(codes(r).sort(), ['ALL_OUT_POINTS', 'ALL_OUT_POINTS', 'SUPER_TACKLE_POINTS'].sort())
  })
  test('knockout tie: extra time → 5 raids → golden raid, in order', () => {
    assert.deepEqual(codes(validateKabaddi({ full_time: [20, 20] }, rules, { knockout: true })), ['TIEBREAK_REQUIRED'])
    assert.ok(validateKabaddi({ full_time: [20, 20], extra_time: [4, 2] }, rules, { knockout: true }).ok)
    assert.deepEqual(codes(validateKabaddi({ full_time: [20, 20], extra_time: [3, 3] }, rules, { knockout: true })), ['TIEBREAK_REQUIRED'])
    const r = validateKabaddi({ full_time: [20, 20], extra_time: [3, 3], five_raids: [4, 4], golden_raid: 'B' }, rules, { knockout: true }, { A: 'X', B: 'Y' })
    assert.ok(r.ok)
    assert.equal(r.outcome?.summary, 'Y won (golden raid) after a 20–20 tie')
  })
  test('tie-break stage when not level is blocked', () => {
    assert.deepEqual(codes(validateKabaddi({ full_time: [21, 20], extra_time: [3, 3] }, rules, { knockout: true })), ['TIEBREAK_NOT_NEEDED'])
    assert.deepEqual(codes(validateKabaddi({ full_time: [20, 20], extra_time: [4, 3], five_raids: [2, 1] }, rules, { knockout: true })), ['TIEBREAK_NOT_NEEDED'])
  })
  test('more than 5 raids per team in the 5-raid stage is blocked', () => {
    assert.deepEqual(codes(validateKabaddi({ full_time: [20, 20], extra_time: [3, 3], five_raids: [4, 3], five_raids_count: [6, 5] }, rules, { knockout: true })), ['TOO_MANY_RAIDS'])
  })
  test('league tie allowed', () => {
    const r = validateKabaddi({ full_time: [18, 18] }, rules, { knockout: false })
    assert.ok(r.ok)
    assert.equal(r.outcome?.winner, null)
  })
  test('half time above full time blocked', () => {
    assert.deepEqual(codes(validateKabaddi({ half_time: [20, 5], full_time: [18, 10] }, rules, { knockout: true })), ['HT_GT_FT'])
  })
})
