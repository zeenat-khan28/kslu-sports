import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  seedOrder,
  nextPowerOfTwo,
  roundName,
  makeKnockoutDraw,
  makeLeague,
  seededShuffle,
  newDrawCode,
  advanceUpdates,
  knockoutPlaces,
  type BracketFixture,
  type PlannedFixture,
} from '../bracket'

const teams = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, name: `College ${i + 1}` }))

describe('bracket shape', () => {
  test('power of two', () => {
    assert.equal(nextPowerOfTwo(2), 2)
    assert.equal(nextPowerOfTwo(5), 8)
    assert.equal(nextPowerOfTwo(16), 16)
    assert.equal(nextPowerOfTwo(17), 32)
    assert.equal(nextPowerOfTwo(138), 256)
  })
  test('standard seed order: 1 top, 2 bottom, 3 and 4 in the other quarters', () => {
    assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6])
    const o = seedOrder(16)
    assert.equal(o[0], 1)
    assert.equal(o.indexOf(2) >= 8, true) // opposite half
    const quarter = (seed: number) => Math.floor(o.indexOf(seed) / 4)
    assert.equal(new Set([1, 2, 3, 4].map(quarter)).size, 4) // all four in different quarters
  })
  test('KSLU round names', () => {
    assert.equal(roundName(2, 3), 'Final')
    assert.equal(roundName(4, 2), 'Semi-Final')
    assert.equal(roundName(8, 1), 'Quarter-Final')
    assert.equal(roundName(16, 1), 'Preliminary Round')
    assert.equal(roundName(16, 2), 'Pre-Quarter-Final')
    assert.equal(roundName(32, 1), 'Preliminary Round')
  })
})

describe('knockout draw (KSLU §1.6)', () => {
  test('same draw code → same draw; different code → different draw', () => {
    const a = makeKnockoutDraw({ entrants: teams(12), seeds: [], drawCode: 'KSLU-AAAA-1111', thirdPlace: false })
    const b = makeKnockoutDraw({ entrants: teams(12), seeds: [], drawCode: 'KSLU-AAAA-1111', thirdPlace: false })
    const c = makeKnockoutDraw({ entrants: teams(12), seeds: [], drawCode: 'KSLU-BBBB-2222', thirdPlace: false })
    assert.deepEqual(a.lines, b.lines)
    assert.notDeepEqual(a.lines, c.lines)
  })
  test('entrant order does not change the draw (server and browser agree)', () => {
    const t = teams(10)
    const a = makeKnockoutDraw({ entrants: t, seeds: ['c3'], drawCode: 'X', thirdPlace: false })
    const b = makeKnockoutDraw({ entrants: [...t].reverse(), seeds: ['c3'], drawCode: 'X', thirdPlace: false })
    assert.deepEqual(a.lines, b.lines)
    assert.equal(a.lines[0], 'c3')
  })
  test('6 teams, 4 seeds: 2 byes go to seeds 1 and 2; 1 and 2 in opposite halves', () => {
    const r = makeKnockoutDraw({ entrants: teams(6), seeds: ['c1', 'c2', 'c3', 'c4'], drawCode: 'K', thirdPlace: false })
    assert.deepEqual(r.errors, [])
    assert.equal(r.size, 8)
    assert.equal(r.byes, 2)
    assert.equal(r.lines[0], 'c1')
    assert.equal(r.lines[1], null) // seed 1 gets a bye
    assert.equal(r.lines[4], 'c2')
    assert.equal(r.lines[5], null) // seed 2 gets a bye
    const halfOf = (id: string) => (r.lines.indexOf(id) < 4 ? 'top' : 'bottom')
    assert.notEqual(halfOf('c1'), halfOf('c2'))
    assert.notEqual(halfOf('c3'), halfOf('c4'))
    // Bye matches are marked and the seeds already sit in round 2.
    const r1 = r.fixtures.filter((f) => f.round_no === 1)
    assert.equal(r1.filter((f) => f.status === 'bye').length, 2)
    const sf = r.fixtures.filter((f) => f.round_no === 2)
    assert.ok(sf.some((f) => f.side_a === 'c1'))
    assert.ok(sf.some((f) => f.side_a === 'c2'))
  })
  test('no match has two byes; every team appears exactly once', () => {
    for (const n of [2, 3, 5, 7, 9, 13, 17, 33, 100, 138]) {
      const r = makeKnockoutDraw({ entrants: teams(n), seeds: ['c1', 'c2'], drawCode: `D${n}`, thirdPlace: true })
      assert.deepEqual(r.errors, [])
      const placed = r.lines.filter(Boolean)
      assert.equal(placed.length, n)
      assert.equal(new Set(placed).size, n)
      for (let i = 0; i < r.size; i += 2) assert.ok(r.lines[i] || r.lines[i + 1], `two byes in one match (n=${n})`)
      const matches = r.fixtures.filter((f) => !f.is_third_place).length
      assert.equal(matches, r.size - 1)
    }
  })
  test('rounds link to the next match correctly', () => {
    const r = makeKnockoutDraw({ entrants: teams(8), seeds: [], drawCode: 'L', thirdPlace: false })
    const byKey = new Map(r.fixtures.map((f) => [f.key, f]))
    assert.equal(byKey.get('R1-M1')!.next_key, 'R2-M1')
    assert.equal(byKey.get('R1-M1')!.next_slot, 'A')
    assert.equal(byKey.get('R1-M2')!.next_slot, 'B')
    assert.equal(byKey.get('R2-M2')!.next_key, 'R3-M1')
    assert.equal(byKey.get('R3-M1')!.round_name, 'Final')
    assert.equal(byKey.get('R3-M1')!.next_key, null)
  })
  test('third-place match receives both semi-final losers', () => {
    const r = makeKnockoutDraw({ entrants: teams(8), seeds: [], drawCode: 'T', thirdPlace: true })
    const third = r.fixtures.find((f) => f.is_third_place)!
    assert.equal(third.round_name, 'Third Place')
    const semis = r.fixtures.filter((f) => f.round_no === 2)
    assert.deepEqual(semis.map((s) => [s.loser_next_key, s.loser_next_slot]), [[third.key, 'A'], [third.key, 'B']])
  })
  test('validation errors', () => {
    assert.ok(makeKnockoutDraw({ entrants: teams(1), seeds: [], drawCode: 'x', thirdPlace: false }).errors.length)
    assert.ok(makeKnockoutDraw({ entrants: teams(8), seeds: ['c1', 'c2', 'c3', 'c4', 'c5'], drawCode: 'x', thirdPlace: false }).errors.some((e) => e.includes('at most 4')))
    assert.ok(makeKnockoutDraw({ entrants: teams(8), seeds: ['zz'], drawCode: 'x', thirdPlace: false }).errors.length)
    assert.ok(makeKnockoutDraw({ entrants: [...teams(3), { id: 'c1', name: 'dup' }], seeds: [], drawCode: 'x', thirdPlace: false }).errors.length)
  })
  test('manual placement (physical draw) may move unseeded teams only', () => {
    const base = makeKnockoutDraw({ entrants: teams(6), seeds: ['c1', 'c2'], drawCode: 'M', thirdPlace: false })
    const swapped = [...base.lines]
    // swap two unseeded, non-bye lines
    const free = swapped.map((v, i) => (v && v !== 'c1' && v !== 'c2' ? i : -1)).filter((i) => i >= 0)
    ;[swapped[free[0]], swapped[free[1]]] = [swapped[free[1]], swapped[free[0]]]
    const ok = makeKnockoutDraw({ entrants: teams(6), seeds: ['c1', 'c2'], drawCode: 'M', thirdPlace: false, manualLines: swapped })
    assert.deepEqual(ok.errors, [])
    assert.deepEqual(ok.lines, swapped)
    // moving a seed is refused
    const badSeed = [...base.lines]
    const i1 = badSeed.indexOf('c1')
    ;[badSeed[i1], badSeed[free[0]]] = [badSeed[free[0]], badSeed[i1]]
    assert.ok(makeKnockoutDraw({ entrants: teams(6), seeds: ['c1', 'c2'], drawCode: 'M', thirdPlace: false, manualLines: badSeed }).errors.some((e) => e.includes('Seeded')))
  })
})

describe('league (round robin)', () => {
  test('every pair meets exactly once', () => {
    for (const n of [2, 3, 4, 5, 8]) {
      const ids = teams(n).map((t) => t.id)
      const { fixtures, errors, byes } = makeLeague(ids, 'L')
      assert.deepEqual(errors, [])
      assert.equal(fixtures.length, (n * (n - 1)) / 2)
      const pairs = new Set(fixtures.map((f) => [f.side_a, f.side_b].sort().join('|')))
      assert.equal(pairs.size, fixtures.length)
      // Nobody plays twice in a round.
      for (const r of new Set(fixtures.map((f) => f.round_no))) {
        const inRound = fixtures.filter((f) => f.round_no === r).flatMap((f) => [f.side_a, f.side_b])
        assert.equal(new Set(inRound).size, inRound.length)
      }
      assert.equal(byes.length, n % 2 === 1 ? n : 0)
    }
  })
})

describe('helpers', () => {
  test('seeded shuffle keeps all items', () => {
    const s = seededShuffle([1, 2, 3, 4, 5], 'abc')
    assert.deepEqual([...s].sort(), [1, 2, 3, 4, 5])
  })
  test('draw code format', () => {
    assert.match(newDrawCode(), /^KSLU-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  })
})

// ---------------------------------------------------------------------------
// Advancing and places
// ---------------------------------------------------------------------------

function toDb(planned: PlannedFixture[]): BracketFixture[] {
  return planned.map((f) => ({
    id: f.key,
    round_no: f.round_no,
    match_no: f.match_no,
    side_a: f.side_a,
    side_b: f.side_b,
    status: f.status,
    winner_side: f.winner_side,
    next_fixture_id: f.next_key,
    next_slot: f.next_slot,
    loser_next_fixture_id: f.loser_next_key,
    loser_next_slot: f.loser_next_slot,
    is_third_place: f.is_third_place,
  }))
}

function play(all: BracketFixture[], id: string, winner: 'A' | 'B') {
  const { updates, error } = advanceUpdates(all, id, winner)
  assert.equal(error, undefined)
  const f = all.find((x) => x.id === id)!
  f.winner_side = winner
  f.status = 'completed'
  for (const u of updates) {
    const t = all.find((x) => x.id === u.fixture_id)!
    if (u.slot === 'A') t.side_a = u.college_id
    else t.side_b = u.college_id
  }
}

describe('advancing winners and final places', () => {
  test('full 4-team knockout with third-place match gives places 1–4', () => {
    const all = toDb(makeKnockoutDraw({ entrants: teams(4), seeds: ['c1', 'c2'], drawCode: 'P', thirdPlace: true }).fixtures)
    play(all, 'R1-M1', 'A')
    play(all, 'R1-M2', 'B')
    const final = all.find((f) => f.id === 'R2-M1')!
    const third = all.find((f) => f.is_third_place)!
    assert.ok(final.side_a && final.side_b)
    assert.ok(third.side_a && third.side_b)
    play(all, 'R2-M1', 'A')
    play(all, third.id, 'B')
    const places = knockoutPlaces(all)!
    assert.deepEqual(places.map((p) => p.place), [1, 2, 3, 4])
    assert.equal(new Set(places.map((p) => p.college_id)).size, 4)
  })
  test('without a third-place match, both semi-final losers share 3rd', () => {
    const all = toDb(makeKnockoutDraw({ entrants: teams(4), seeds: [], drawCode: 'Q', thirdPlace: false }).fixtures)
    play(all, 'R1-M1', 'A')
    play(all, 'R1-M2', 'A')
    play(all, 'R2-M1', 'B')
    const places = knockoutPlaces(all)!
    assert.deepEqual(places.map((p) => p.place), [1, 2, 3, 3])
  })
  test('unfinished final gives no places', () => {
    const all = toDb(makeKnockoutDraw({ entrants: teams(4), seeds: [], drawCode: 'Q', thirdPlace: false }).fixtures)
    assert.equal(knockoutPlaces(all), null)
  })
  test('correcting a result is refused once the next match has a result', () => {
    const all = toDb(makeKnockoutDraw({ entrants: teams(4), seeds: [], drawCode: 'Z', thirdPlace: false }).fixtures)
    play(all, 'R1-M1', 'A')
    play(all, 'R1-M2', 'A')
    play(all, 'R2-M1', 'A')
    const { error } = advanceUpdates(all, 'R1-M1', 'B')
    assert.match(error!, /already has a result/)
  })
  test('a result needs both teams', () => {
    const all = toDb(makeKnockoutDraw({ entrants: teams(4), seeds: [], drawCode: 'Z', thirdPlace: false }).fixtures)
    assert.match(advanceUpdates(all, 'R2-M1', 'A').error!, /Both teams/)
  })
})
