import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { makeKnockoutDraw, makeLeague } from '../../fixtures/bracket'
import { rebuildBracket, knockoutPlacesAfter, conflictsIfApplied, leagueTable, pointsForPlaces, denseRank, isValidPointsSetting, type FixtureState, type ActiveOutcome } from '../compute'

const teams = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, name: `C${i + 1}` }))

function bracket(n: number, third = true): FixtureState[] {
  const d = makeKnockoutDraw({ entrants: teams(n), seeds: ['c1', 'c2'], drawCode: 'R', thirdPlace: third })
  return d.fixtures.map((f) => ({
    id: f.key,
    round_no: f.round_no,
    match_no: f.match_no,
    side_a_college_id: f.side_a,
    side_b_college_id: f.side_b,
    status: f.status,
    winner_side: f.winner_side,
    next_fixture_id: f.next_key,
    next_slot: f.next_slot,
    loser_next_fixture_id: f.loser_next_key,
    loser_next_slot: f.loser_next_slot,
    is_third_place: f.is_third_place,
  }))
}

/** Plays a match: records an outcome for the teams currently in it, then rebuilds. */
function play(fx: FixtureState[], outcomes: Map<string, ActiveOutcome>, id: string, winner: 'A' | 'B') {
  const { after } = rebuildBracket(fx, outcomes)
  const f = after.find((x) => x.id === id)!
  outcomes.set(id, { winner, sides: { A: f.side_a, B: f.side_b } })
}

describe('rebuildBracket', () => {
  test('winners advance and places 1–4 come out with a third-place match', () => {
    const fx = bracket(4)
    const o = new Map<string, ActiveOutcome>()
    play(fx, o, 'R1-M1', 'A')
    play(fx, o, 'R1-M2', 'B')
    play(fx, o, 'R2-M1', 'A')
    play(fx, o, 'R2-M2', 'B') // third place
    const { after, stale } = rebuildBracket(fx, o)
    assert.deepEqual(stale, [])
    const places = knockoutPlacesAfter(after)!
    assert.deepEqual(places.map((p) => p.place), [1, 2, 3, 4])
  })
  test('byes advance on their own', () => {
    const fx = bracket(5)
    const { after } = rebuildBracket(fx, new Map())
    const r2 = after.filter((f) => f.round_no === 2)
    assert.ok(r2.some((f) => f.side_a === 'c1'))
  })
  test('correcting an early result makes the later recorded match stale (not silently wrong)', () => {
    const fx = bracket(4, false)
    const o = new Map<string, ActiveOutcome>()
    play(fx, o, 'R1-M1', 'A')
    play(fx, o, 'R1-M2', 'A')
    play(fx, o, 'R2-M1', 'A')
    // Conflict check before applying a correction to R1-M1:
    const f = rebuildBracket(fx, o).after.find((x) => x.id === 'R1-M1')!
    const conflicts = conflictsIfApplied(fx, o, 'R1-M1', { winner: 'B', sides: { A: f.side_a, B: f.side_b } })
    assert.deepEqual(conflicts, ['R2-M1'])
    // If forced anyway, the final is reported stale and has no winner.
    o.set('R1-M1', { winner: 'B', sides: { A: f.side_a, B: f.side_b } })
    const r = rebuildBracket(fx, o)
    assert.deepEqual(r.stale, ['R2-M1'])
    assert.equal(r.after.find((x) => x.id === 'R2-M1')!.winner_side, null)
    assert.equal(knockoutPlacesAfter(r.after), null)
  })
  test('revoking a result clears the next round', () => {
    const fx = bracket(4, false)
    const o = new Map<string, ActiveOutcome>()
    play(fx, o, 'R1-M1', 'A')
    o.delete('R1-M1')
    const { after } = rebuildBracket(fx, o)
    assert.equal(after.find((x) => x.id === 'R2-M1')!.side_a, null)
  })
  test('walkover status is kept', () => {
    const fx = bracket(2, false)
    const o = new Map<string, ActiveOutcome>([['R1-M1', { winner: 'B', sides: { A: fx[0].side_a_college_id, B: fx[0].side_b_college_id }, special: 'walkover' }]])
    const { changes } = rebuildBracket(fx, o)
    assert.equal(changes[0].status, 'walkover')
    assert.equal(changes[0].winner_side, 'B')
  })
})

describe('league table', () => {
  test('points, goal difference and places', () => {
    const lg = makeLeague(['a', 'b', 'c'], 'x')
    const fx: FixtureState[] = lg.fixtures.map((f, i) => ({
      id: `L${i}`, round_no: f.round_no, match_no: f.match_no, side_a_college_id: f.side_a, side_b_college_id: f.side_b, status: 'scheduled', winner_side: null,
      next_fixture_id: null, next_slot: null, loser_next_fixture_id: null, loser_next_slot: null, is_third_place: false,
    }))
    const o = new Map<string, ActiveOutcome>()
    for (const f of fx) {
      // 'a' beats everyone 2–0; b and c draw 1–1.
      const A = f.side_a_college_id!, B = f.side_b_college_id!
      if (A === 'a' || B === 'a') o.set(f.id, { winner: A === 'a' ? 'A' : 'B', sides: { A, B }, score: A === 'a' ? [2, 0] : [0, 2] })
      else o.set(f.id, { winner: null, sides: { A, B }, score: [1, 1] })
    }
    const t = leagueTable(fx, o)
    assert.equal(t[0].college_id, 'a')
    assert.equal(t[0].points, 4)
    assert.equal(t[1].points, 1)
    assert.equal(t[1].place, 2)
    assert.equal(t[2].place, 2) // b and c level on everything
  })
})

describe('points (Master Chart)', () => {
  const setting = { first: 25, second: 15, third: 10, fourth: 5, participation: 2 }
  test('places to points, participation for the rest', () => {
    const r = pointsForPlaces([{ college_id: 'a', place: 1 }, { college_id: 'b', place: 2 }, { college_id: 'c', place: 3 }, { college_id: 'd', place: 3 }], setting, ['a', 'b', 'c', 'd', 'e'])
    assert.deepEqual(r.map((x) => [x.college_id, x.points]), [['a', 25], ['b', 15], ['c', 10], ['d', 10], ['e', 2]])
  })
  test('no participation points when zero', () => {
    const r = pointsForPlaces([{ college_id: 'a', place: 1 }], { ...setting, participation: 0 }, ['a', 'z'])
    assert.deepEqual(r.map((x) => x.college_id), ['a'])
  })
  test('settings validation', () => {
    assert.ok(isValidPointsSetting(setting))
    assert.ok(!isValidPointsSetting({ ...setting, first: -1 }))
    assert.ok(!isValidPointsSetting({ first: 1 }))
  })
  test('dense rank: equal totals share a rank (official chart: two colleges on 360 both rank 24)', () => {
    const r = denseRank([{ id: 'x', total: 360 }, { id: 'y', total: 2005 }, { id: 'z', total: 360 }, { id: 'w', total: 100 }])
    assert.deepEqual(r.map((x) => [x.id, x.rank]), [['y', 1], ['x', 2], ['z', 2], ['w', 3]])
  })
})
