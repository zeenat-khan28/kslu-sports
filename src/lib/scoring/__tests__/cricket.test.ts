import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { validateCricket, oversToBalls, type Innings } from '../cricket'
import { defaultsForEvent, CRICKET_12 } from '../profiles'
import type { CricketRules } from '../cricket'

const codes = (r: { errors: { code: string }[] }) => r.errors.map((e) => e.code)
const rules = (defaultsForEvent('CRICKET-M')!.profile as { rules: CricketRules }).rules
const L = { A: 'SDM', B: 'KLE' }
const inn = (batting: 'A' | 'B', runs: number, wickets: number, overs: string, extra: Partial<Innings> = {}): Innings => ({ batting, runs, wickets, overs, ...extra })

describe('overs notation', () => {
  test('x.y with y 0–5', () => {
    assert.equal(oversToBalls('19.4'), 118)
    assert.equal(oversToBalls('20'), 120)
    assert.equal(oversToBalls(12.5), 77)
    assert.equal(oversToBalls('19.6'), null)
    assert.equal(oversToBalls('19.7'), null)
    assert.equal(oversToBalls('abc'), null)
  })
})

describe('cricket (KSLU 2.8: 20 overs, 4 overs per bowler, tie → Super Over)', () => {
  test('chasing side wins by wickets', () => {
    const r = validateCricket({ innings: [inn('A', 150, 7, '20'), inn('B', 151, 4, '18.3')] }, rules, L)
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.winner, 'B')
    assert.match(r.outcome!.summary, /^KLE won by 6 wickets/)
  })
  test('side batting first wins by runs', () => {
    const r = validateCricket({ innings: [inn('A', 160, 8, '20'), inn('B', 140, 10, '19.2')] }, rules, L)
    assert.ok(r.ok)
    assert.match(r.outcome!.summary, /^SDM won by 20 runs/)
  })
  test('PRD #6: overs 19.7 and 11 wickets are blocked', () => {
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 7, '19.7'), inn('B', 151, 4, '18.3')] }, rules)).includes('BAD_OVERS'))
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 11, '20'), inn('B', 151, 4, '18.3')] }, rules)).includes('TOO_MANY_WICKETS'))
  })
  test('overs above the limit are blocked', () => {
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 7, '21'), inn('B', 151, 4, '18')] }, rules)).includes('TOO_MANY_OVERS'))
  })
  test('unfinished first innings needs a reason', () => {
    assert.ok(codes(validateCricket({ innings: [inn('A', 120, 5, '15'), inn('B', 121, 2, '12')] }, rules)).includes('FIRST_INNINGS_UNFINISHED'))
    const r = validateCricket({ innings: [inn('A', 120, 5, '15', { closed_reason: 'Rain' }), inn('B', 121, 2, '12')], revised_target: 121 }, rules)
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.ok(r.warnings.some((w) => w.code === 'REVISED_TARGET'))
  })
  test('chase still in progress recorded as finished is blocked', () => {
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 7, '20'), inn('B', 120, 5, '15')] }, rules)).includes('CHASE_UNFINISHED'))
  })
  test('a team cannot win after losing all 10 wickets', () => {
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 7, '20'), inn('B', 151, 10, '19')] }, rules)).includes('WON_ALL_OUT'))
  })
  test('passing the target by a lot only warns', () => {
    const r = validateCricket({ innings: [inn('A', 150, 7, '20'), inn('B', 160, 4, '19')] }, rules)
    assert.ok(r.ok)
    assert.ok(r.warnings.some((w) => w.code === 'BIG_OVERSHOOT'))
  })
  test('same batting side twice is blocked', () => {
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 7, '20'), inn('A', 151, 4, '18')] }, rules)).includes('BATTING_ORDER'))
  })
  test('bowler over 4 overs is blocked; bowling not matching the innings is blocked', () => {
    const bowling = [{ bowler: 'x', overs: '5' }, { bowler: 'y', overs: '4' }, { bowler: 'z', overs: '4' }, { bowler: 'w', overs: '4' }, { bowler: 'v', overs: '3' }]
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 7, '20', { bowling }), inn('B', 151, 4, '18')] }, rules)).includes('BOWLER_LIMIT'))
    const short = [{ bowler: 'x', overs: '4' }, { bowler: 'y', overs: '4' }]
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 7, '20', { bowling: short }), inn('B', 151, 4, '18')] }, rules)).includes('BOWLING_MISMATCH'))
  })
  test('tie requires a Super Over; Super Over decides', () => {
    assert.ok(codes(validateCricket({ innings: [inn('A', 150, 7, '20'), inn('B', 150, 9, '20')] }, rules)).includes('SUPER_OVER_REQUIRED'))
    const r = validateCricket(
      { innings: [inn('A', 150, 7, '20'), inn('B', 150, 9, '20')], super_overs: [[inn('B', 12, 1, '1'), inn('A', 9, 2, '0.5')]] },
      rules,
      L,
    )
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.winner, 'B')
  })
  test('Super Over over 1 over or 2 wickets is blocked; tied Super Over needs another', () => {
    assert.ok(
      codes(validateCricket({ innings: [inn('A', 150, 7, '20'), inn('B', 150, 9, '20')], super_overs: [[inn('B', 12, 3, '1'), inn('A', 9, 1, '1')]] }, rules)).includes('TOO_MANY_WICKETS'),
    )
    assert.ok(
      codes(validateCricket({ innings: [inn('A', 150, 7, '20'), inn('B', 150, 9, '20')], super_overs: [[inn('B', 10, 1, '1'), inn('A', 10, 1, '1')]] }, rules)).includes('SUPER_OVER_TIED'),
    )
  })
  test('tie on run rate when the event uses it', () => {
    const rr = { ...rules, tie_breaker: 'run_rate' as const }
    const r = validateCricket({ innings: [inn('A', 150, 10, '18'), inn('B', 150, 6, '20')] }, rr, L)
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.outcome?.winner, 'A')
  })
  test('12-over matches: limit and 3-over bowler default', () => {
    assert.ok(codes(validateCricket({ innings: [inn('A', 100, 5, '13'), inn('B', 90, 10, '11')] }, CRICKET_12)).includes('TOO_MANY_OVERS'))
    assert.ok(validateCricket({ innings: [inn('A', 100, 5, '12'), inn('B', 101, 3, '11.2')] }, CRICKET_12).ok)
  })
  test('no result needs a reason', () => {
    assert.ok(codes(validateCricket({ innings: [], no_result: ' ' }, rules)).includes('REASON_REQUIRED'))
    assert.ok(validateCricket({ innings: [], no_result: 'Rain, no play possible' }, rules).ok)
  })
})
