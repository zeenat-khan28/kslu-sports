import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { validateAthleticsEvent, validateCrossCountry, crossCountryTeams, findOverlaps, KSLU_ATHLETICS_EVENTS, type AthleteResult, type AthleticsRules, type CrossCountryRules } from '../athletics'
import { validateYoga, asanaScore, type YogaRules } from '../yoga'
import { defaultsForEvent } from '../profiles'
import { validateScore } from '../index'

const codes = (r: { errors: { code: string }[] }) => r.errors.map((e) => e.code)
const athRules = (defaultsForEvent('ATH-INT-M')!.profile as { rules: AthleticsRules }).rules
const ccRules = (defaultsForEvent('CC-M')!.profile as { rules: CrossCountryRules }).rules
const yogaRules = (defaultsForEvent('YOGA-W')!.profile as { rules: YogaRules }).rules
const ev = (key: string) => KSLU_ATHLETICS_EVENTS.find((e) => e.key === key)!
const res = (athlete: string, college: string, place: number | null, mark: number | null, extra: Partial<AthleteResult> = {}): AthleteResult => ({ athlete, college, place, mark, ...extra })

describe('athletics (KSLU 2.13 + World Athletics)', () => {
  test('all 14 KSLU events are defined', () => {
    assert.equal(KSLU_ATHLETICS_EVENTS.length, 14)
  })
  test('valid 100 m with a shared place (1, 2, 2, 4)', () => {
    const r = validateAthleticsEvent(ev('100m'), [res('a', 'C1', 1, 11.2), res('b', 'C2', 2, 11.35), res('c', 'C3', 2, 11.35), res('d', 'C1', 4, 11.6)], athRules, { gender: 'Men' })
    assert.ok(r.ok, JSON.stringify(r.errors))
  })
  test('PRD #8: a faster time placed below a slower one is blocked', () => {
    assert.ok(codes(validateAthleticsEvent(ev('100m'), [res('a', 'C1', 1, 11.5), res('b', 'C2', 2, 11.2)], athRules, { gender: 'Men' })).includes('PLACE_MARK_ORDER'))
  })
  test('places out of sequence (1, 2, 2, 3) are blocked', () => {
    assert.ok(codes(validateAthleticsEvent(ev('100m'), [res('a', 'C1', 1, 11.2), res('b', 'C2', 2, 11.3), res('c', 'C3', 2, 11.3), res('d', 'C1', 3, 11.6)], athRules, { gender: 'Men' })).includes('PLACE_SEQUENCE'))
  })
  test('shared place with different marks is blocked', () => {
    assert.ok(codes(validateAthleticsEvent(ev('200m'), [res('a', 'C1', 1, 23.1), res('b', 'C2', 1, 23.2)], athRules, { gender: 'Men' })).includes('SHARED_PLACE_DIFFERENT_MARKS'))
  })
  test('field: longer throw ranked lower is blocked; count-back separates equal marks', () => {
    assert.ok(codes(validateAthleticsEvent(ev('javelin'), [res('a', 'C1', 1, 50.1), res('b', 'C2', 2, 55.0)], athRules, { gender: 'Men' })).includes('PLACE_MARK_ORDER'))
    const ok = validateAthleticsEvent(ev('long_jump'), [res('a', 'C1', 1, 6.5, { series: [6.5, 6.4] }), res('b', 'C2', 2, 6.5, { series: [6.5, 6.2] })], athRules, { gender: 'Men' })
    assert.ok(ok.ok, JSON.stringify(ok.errors))
    const bad = validateAthleticsEvent(ev('long_jump'), [res('a', 'C1', 1, 6.5, { series: [6.5, 6.2] }), res('b', 'C2', 2, 6.5, { series: [6.5, 6.4] })], athRules, { gender: 'Men' })
    assert.ok(codes(bad).includes('COUNT_BACK'))
  })
  test('faster than the world record is blocked; near it only warns', () => {
    assert.ok(codes(validateAthleticsEvent(ev('100m'), [res('a', 'C1', 1, 9.2)], athRules, { gender: 'Men' })).includes('BEYOND_WORLD_RECORD'))
    const r = validateAthleticsEvent(ev('100m'), [res('a', 'C1', 1, 9.7)], athRules, { gender: 'Men' })
    assert.ok(r.ok)
    assert.ok(r.warnings.some((w) => w.code === 'ELITE_MARK'))
  })
  test('athlete not in the submitted proforma is blocked', () => {
    const r = validateAthleticsEvent(ev('400m'), [res('a', 'C1', 1, 52.1), res('x', 'C2', 2, 53.0)], athRules, { gender: 'Men', eligible: { C1: ['a'], C2: ['b'] } })
    assert.deepEqual(codes(r), ['NOT_ELIGIBLE'])
  })
  test('per-athlete event limit', () => {
    const r = validateAthleticsEvent(ev('800m'), [res('a', 'C1', 1, 120)], athRules, { gender: 'Men', eventsEntered: { a: 2 } })
    assert.deepEqual(codes(r), ['EVENT_LIMIT'])
  })
  test('relay: 4 runners from one college', () => {
    const ok = validateAthleticsEvent(ev('4x100m'), [res('C1 team', 'C1', 1, 44.0, { members: ['a', 'b', 'c', 'd'] })], athRules, { gender: 'Men', athleteCollege: { a: 'C1', b: 'C1', c: 'C1', d: 'C1' } })
    assert.ok(ok.ok, JSON.stringify(ok.errors))
    const three = validateAthleticsEvent(ev('4x100m'), [res('C1 team', 'C1', 1, 44.0, { members: ['a', 'b', 'c'] })], athRules, { gender: 'Men' })
    assert.ok(codes(three).includes('RELAY_SIZE'))
    const mixed = validateAthleticsEvent(ev('4x100m'), [res('C1 team', 'C1', 1, 44.0, { members: ['a', 'b', 'c', 'z'] })], athRules, { gender: 'Men', athleteCollege: { a: 'C1', b: 'C1', c: 'C1', z: 'C9' } })
    assert.ok(codes(mixed).includes('RELAY_COLLEGE'))
  })
  test('DNF has no place; duplicate athlete blocked', () => {
    assert.ok(validateAthleticsEvent(ev('5000m'), [res('a', 'C1', 1, 960), res('b', 'C2', null, null, { status: 'DNF' })], athRules, { gender: 'Men' }).ok)
    assert.ok(codes(validateAthleticsEvent(ev('5000m'), [res('a', 'C1', 1, 960), res('a', 'C1', 2, 970)], athRules, { gender: 'Men' })).includes('DUPLICATE_ATHLETE'))
  })
  test('dispatcher rejects an unknown event', () => {
    const p = defaultsForEvent('ATH-HUB-W')!.profile
    assert.ok(codes(validateScore(p, { event: 'hammer', results: [] })).includes('UNKNOWN_EVENT'))
  })
})

describe('cross country (KSLU 2.3: 10 km, top 5 score, lowest wins)', () => {
  const runners: AthleteResult[] = []
  // C1 takes places 1,3,5,7,9 (=25); C2 takes 2,4,6,8,10 (=30); C3 only 2 finishers.
  for (let p = 1; p <= 10; p++) runners.push(res(`r${p}`, p % 2 ? 'C1' : 'C2', p, 2000 + p * 10))
  runners.push(res('r11', 'C3', 11, 2200), res('r12', 'C3', 12, 2210))

  test('team scoring and incomplete teams', () => {
    const t = crossCountryTeams(runners, ccRules)
    assert.deepEqual(t.ranked.map((x) => [x.college, x.total]), [['C1', 25], ['C2', 30]])
    assert.deepEqual(t.unranked, ['C3'])
    const r = validateCrossCountry(runners, ccRules, { gender: 'Men' })
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.ok(r.warnings.some((w) => w.code === 'TEAM_INCOMPLETE'))
  })
  test('team tie: last scorer closer to first wins', () => {
    // Both total 15: C1 places 1,2,3,4,5? Build explicitly.
    const rs = [1, 2, 3, 4, 8, 5, 6, 7, 9, 10].map((p, i) => res(`x${i}`, i < 5 ? 'T1' : 'T2', p, 2000 + p))
    // T1 = 1+2+3+4+8 = 18 (last scorer 8); T2 = 5+6+7+9+10 = 37
    const t = crossCountryTeams(rs, ccRules)
    assert.equal(t.ranked[0].college, 'T1')
  })
  test('impossible 10 km time blocked', () => {
    assert.ok(codes(validateCrossCountry([res('a', 'C1', 1, 1200)], ccRules, { gender: 'Men' })).includes('IMPOSSIBLE_TIME'))
  })
})

describe('Throwball / Tennikoit overlap (KSLU 2.11 / 2.12)', () => {
  test('same player in both on the same day and venue is found', () => {
    const o = findOverlaps([
      { event: 'Throwball', date: '2026-12-10', venue: 'KLE Hubballi', players: ['p1', 'p2'] },
      { event: 'Tennikoit', date: '2026-12-10', venue: 'kle hubballi ', players: ['p2', 'p3'] },
    ])
    assert.deepEqual(o.map((x) => x.player), ['p2'])
    assert.equal(findOverlaps([
      { event: 'Throwball', date: '2026-12-10', venue: 'A', players: ['p1'] },
      { event: 'Tennikoit', date: '2026-12-11', venue: 'A', players: ['p1'] },
    ]).length, 0)
  })
})

describe('yoga (KSLU 2.10: judges out of 10, drop high & low)', () => {
  const asana = (name: string, marks: number[], optional = false) => ({ name, marks, optional })

  test('drop high and low then average', () => {
    assert.equal(asanaScore([7, 8, 8.5, 9, 10], true), 8.5)
    assert.equal(asanaScore([7, 8, 9], false), 8)
  })
  test('ranking, tie broken by optional asanas', () => {
    const r = validateYoga(
      [
        { id: 'y1', college: 'C1', asanas: [asana('A', [8, 8, 8, 8, 8]), asana('Opt', [7, 7, 7, 7, 7], true)] },
        { id: 'y2', college: 'C2', asanas: [asana('A', [7, 7, 7, 7, 7]), asana('Opt', [8, 8, 8, 8, 8], true)] },
      ],
      yogaRules,
    )
    assert.ok(r.ok, JSON.stringify(r.errors))
    // Both total 15; y2 has more optional marks → 1st.
    assert.equal(r.ranking![0].id, 'y2')
    assert.equal(r.ranking![1].place, 2)
  })
  test('mark out of range, wrong judge count and wrong place are blocked', () => {
    assert.ok(codes(validateYoga([{ id: 'y1', college: 'C1', asanas: [asana('A', [8, 8, 11, 8, 8])] }], yogaRules)).includes('BAD_MARK'))
    assert.ok(codes(validateYoga([{ id: 'y1', college: 'C1', asanas: [asana('A', [8, 8, 8])] }], yogaRules)).includes('JUDGE_COUNT'))
    assert.ok(
      codes(validateYoga([
        { id: 'y1', college: 'C1', asanas: [asana('A', [9, 9, 9, 9, 9])], place: 2 },
        { id: 'y2', college: 'C2', asanas: [asana('A', [8, 8, 8, 8, 8])], place: 1 },
      ], yogaRules)).includes('PLACE_MISMATCH'),
    )
  })
  test('one-decimal marks are accepted (no floating-point false alarms)', () => {
    assert.ok(validateYoga([{ id: 'y1', college: 'C1', asanas: [asana('A', [1.1, 7.3, 8.7, 9.9, 0.3])] }], yogaRules).ok)
    assert.ok(codes(validateYoga([{ id: 'y1', college: 'C1', asanas: [asana('A', [8.25, 8, 8, 8, 8])] }], yogaRules)).includes('BAD_MARK'))
  })
  test('team size 3–5 enforced; judge spread warns', () => {
    const one = [{ id: 'y1', college: 'C1', asanas: [asana('A', [8, 8, 8, 8, 8])] }]
    assert.ok(codes(validateYoga(one, yogaRules, { team: true })).includes('TEAM_SIZE'))
    const three = ['a', 'b', 'c'].map((id) => ({ id, college: 'C1', asanas: [asana('A', [5, 9, 8, 8, 8])] }))
    const r = validateYoga(three, yogaRules, { team: true })
    assert.ok(r.ok)
    assert.equal(r.teams![0].college, 'C1')
    assert.ok(r.warnings.some((w) => w.code === 'JUDGE_SPREAD'))
  })
})
