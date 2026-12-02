import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { resolveEventRules, defaultsForEvent, applyOverrides, PENDING_KSLU } from '../profiles'
import { validateScore, type ScoreSheet } from '../index'

const ALL_CODES = [
  'CHESS-M', 'CHESS-W', 'BADMINTON-M', 'BADMINTON-W', 'CC-M', 'CC-W', 'KABADDI-M', 'KABADDI-W',
  'VOLLEYBALL-M', 'VOLLEYBALL-W', 'TT-M', 'TT-W', 'BASKETBALL-M', 'BASKETBALL-W', 'CRICKET-M',
  'FOOTBALL-M', 'YOGA-M', 'YOGA-W', 'THROWBALL-W',
  'ATH-HUB-M', 'ATH-HUB-W', 'ATH-MAN-M', 'ATH-MAN-W', 'ATH-BN-M', 'ATH-BN-W', 'ATH-BS-M', 'ATH-BS-W',
  'ATH-KAL-M', 'ATH-KAL-W', 'ATH-MYS-M', 'ATH-MYS-W', 'ATH-INT-M', 'ATH-INT-W',
]

describe('rule profiles for every portal event', () => {
  test('all 33 event codes in the portal have KSLU defaults', () => {
    assert.equal(ALL_CODES.length, 33)
    for (const code of ALL_CODES) assert.ok(defaultsForEvent(code), `${code} has no defaults`)
  })
  test('unknown code returns null', () => {
    assert.equal(defaultsForEvent('HOCKEY-M'), null)
  })
  test('throwball event resolves to two sub-competitions', () => {
    assert.equal(resolveEventRules({ code: 'THROWBALL-W', sub_competition: 'throwball' })!.profile.kind, 'throwball')
    assert.equal(resolveEventRules({ code: 'THROWBALL-W', sub_competition: 'tennikoit' })!.profile.kind, 'tennikoit')
  })
})

describe('per-event overrides (KSLU: formats may be reduced)', () => {
  test('volleyball switched to best of 5 by data only', () => {
    const r = resolveEventRules({ code: 'VOLLEYBALL-M', rule_overrides: { match: { best_of: 5 } } })!
    const m = (r.profile as { match: { best_of: number; target: number } }).match
    assert.equal(m.best_of, 5)
    assert.equal(m.target, 25) // untouched values are kept
    assert.ok(validateScore(r.profile, { sets: [[25, 20], [20, 25], [25, 22], [25, 23]] }).ok)
  })
  test('throwball 15-point sets by data only', () => {
    const r = resolveEventRules({ code: 'THROWBALL-W', sub_competition: 'throwball', rule_overrides: { match: { target: 15 } } })!
    assert.ok(validateScore(r.profile, { sets: [[15, 10], [15, 12]] }).ok)
  })
  test('cricket 12 overs switches the bowler-limit default to 3, unless set explicitly', () => {
    const r = resolveEventRules({ code: 'CRICKET-M', rule_overrides: { rules: { max_overs: 12 } } })!
    assert.equal((r.profile as { rules: { max_overs_per_bowler: number } }).rules.max_overs_per_bowler, 3)
    const own = resolveEventRules({ code: 'CRICKET-M', rule_overrides: { rules: { max_overs: 12, max_overs_per_bowler: 4 } } })!
    assert.equal((own.profile as { rules: { max_overs_per_bowler: number } }).rules.max_overs_per_bowler, 4)
  })
  test('the sport kind can never be overridden', () => {
    assert.equal(resolveEventRules({ code: 'VOLLEYBALL-M', rule_overrides: { kind: 'cricket' } })!.profile.kind, 'volleyball')
  })
  test('arrays are replaced, objects merged', () => {
    assert.deepEqual(applyOverrides({ a: [1, 2], b: { c: 1, d: 2 } }, { a: [3], b: { d: 5 } }), { a: [3], b: { c: 1, d: 5 } })
    assert.deepEqual(applyOverrides({ a: 1 }, null), { a: 1 })
  })
})

describe('pending KSLU decisions never block scoring and are filled in later by data', () => {
  test('points and third-place match pending until set', () => {
    const r = resolveEventRules({ code: 'KABADDI-M' })!
    assert.ok(r.pending.includes(PENDING_KSLU.points))
    assert.ok(r.pending.includes(PENDING_KSLU.third_place_match))
    const later = resolveEventRules({
      code: 'KABADDI-M',
      settings: { points: { first: 10, second: 7, third: 5, fourth: 3, participation: 0 }, third_place_match: true },
    })!
    assert.deepEqual(later.pending, [])
  })
  test('zonal athletics trials: earns-points pending; inter-zonal earns points', () => {
    assert.ok(resolveEventRules({ code: 'ATH-HUB-M' })!.pending.includes(PENDING_KSLU.athletics_trials_points))
    assert.ok(!resolveEventRules({ code: 'ATH-INT-M' })!.pending.includes(PENDING_KSLU.athletics_trials_points))
  })
  test('throwball/tennikoit points split pending', () => {
    assert.ok(resolveEventRules({ code: 'THROWBALL-W', sub_competition: 'tennikoit' })!.pending.includes(PENDING_KSLU.sub_competition_points))
  })
  test('scoring works while decisions are pending', () => {
    const r = resolveEventRules({ code: 'KABADDI-M' })!
    assert.ok(r.pending.length > 0)
    assert.ok(validateScore(r.profile, { full_time: [30, 22] }, { knockout: true }).ok)
  })
})

describe('dispatcher safety', () => {
  test('malformed sheet never crashes or passes', () => {
    const p = resolveEventRules({ code: 'BASKETBALL-M' })!.profile
    assert.equal(validateScore(p, { periods: 'nonsense' } as unknown as ScoreSheet).ok, false)
    assert.equal(validateScore(p, null as unknown as ScoreSheet).ok, false)
  })
})
