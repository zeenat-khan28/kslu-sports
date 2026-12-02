/**
 * Fixture generation following KSLU Rules & Regulations §1.6:
 *  - knockout by default; Preliminary → Quarter-Final → Semi-Final → Final
 *  - byes in the preliminary round when entries are not a power of two,
 *    with preference to seeded teams
 *  - seeds = last year's 1st–4th; 1st and 2nd in opposite halves; 3rd and 4th
 *    kept away from the top seeds in the early rounds
 *  - remaining teams placed by a transparent draw of lots (seeded random draw
 *    that anyone can re-run from the recorded draw code)
 *
 * Pure functions, no database: the server and the browser preview produce
 * exactly the same bracket from the same inputs.
 */

export type Entrant = { id: string; name: string }

export type DrawInput = {
  /** All participating colleges (order does not matter). */
  entrants: Entrant[]
  /** Seeded college ids in seed order (seed 1 first), at most 4 (KSLU). */
  seeds: string[]
  /** Recorded draw code: the same code always gives the same draw. */
  drawCode: string
  /** Add a 3rd/4th place match between the losing semi-finalists. */
  thirdPlace: boolean
  /** Optional manual placement (physical draw): line index → entrant id, overriding the random draw for unseeded lines. */
  manualLines?: (string | null)[]
}

export type PlannedFixture = {
  /** Stable key within the draw, e.g. "R1-M3". */
  key: string
  round_no: number
  round_name: string
  match_no: number
  side_a: string | null
  side_b: string | null
  seed_a: number | null
  seed_b: number | null
  /** 'bye' = one side has no opponent and advances automatically. */
  status: 'scheduled' | 'bye'
  winner_side: 'A' | 'B' | null
  next_key: string | null
  next_slot: 'A' | 'B' | null
  loser_next_key: string | null
  loser_next_slot: 'A' | 'B' | null
  is_third_place: boolean
}

export type DrawResult = {
  size: number
  byes: number
  /** Bracket lines top to bottom (null = bye). */
  lines: (string | null)[]
  fixtures: PlannedFixture[]
  errors: string[]
}

export const MAX_SEEDS = 4

// ---------------------------------------------------------------------------
// Deterministic random draw
// ---------------------------------------------------------------------------

/** 32-bit hash of a string (cyrb53-style), used to seed the draw. */
function hashString(s: string): number {
  let h1 = 0xdeadbeef ^ s.length
  let h2 = 0x41c6ce57 ^ s.length
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h1 ^ h2) >>> 0
}

/** mulberry32 pseudo-random generator. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Fisher–Yates shuffle driven by the draw code. */
export function seededShuffle<T>(items: T[], drawCode: string): T[] {
  const out = [...items]
  const rand = rng(hashString(drawCode))
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** A short, readable draw code (e.g. "KSLU-7Q4M-2KX9"). */
export function newDrawCode(random: () => number = Math.random): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const part = () => Array.from({ length: 4 }, () => alphabet[Math.floor(random() * alphabet.length)]).join('')
  return `KSLU-${part()}-${part()}`
}

// ---------------------------------------------------------------------------
// Bracket shape
// ---------------------------------------------------------------------------

export function nextPowerOfTwo(n: number): number {
  let s = 1
  while (s < n) s *= 2
  return s
}

/**
 * Standard seeding order for a bracket of `size` lines: seedOrder(8) =
 * [1, 8, 4, 5, 2, 7, 3, 6]. Seed 1 is at the top, seed 2 at the bottom (opposite
 * halves), seeds 3 and 4 in the other two quarters, and the highest numbers
 * (used for byes) face the top seeds first.
 */
export function seedOrder(size: number): number[] {
  let order = [1]
  while (order.length < size) {
    const n = order.length * 2
    order = order.flatMap((s) => [s, n + 1 - s])
  }
  return order
}

/** KSLU round names. `teams` = number of slots in that round. */
export function roundName(teams: number, roundNo: number): string {
  if (teams === 2) return 'Final'
  if (teams === 4) return 'Semi-Final'
  if (teams === 8) return 'Quarter-Final'
  if (teams === 16) return roundNo === 1 ? 'Preliminary Round' : 'Pre-Quarter-Final'
  return roundNo === 1 ? 'Preliminary Round' : `Round ${roundNo}`
}

// ---------------------------------------------------------------------------
// Knockout draw
// ---------------------------------------------------------------------------

export function makeKnockoutDraw(input: DrawInput): DrawResult {
  const errors: string[] = []
  const ids = input.entrants.map((e) => e.id)
  const unique = new Set(ids)
  if (unique.size !== ids.length) errors.push('A college is listed twice.')
  if (ids.length < 2) errors.push('A knockout needs at least 2 teams.')

  const seeds = input.seeds.filter(Boolean)
  if (seeds.length > MAX_SEEDS) errors.push(`KSLU seeds at most ${MAX_SEEDS} teams (last year's 1st–4th).`)
  if (new Set(seeds).size !== seeds.length) errors.push('A college is seeded twice.')
  for (const s of seeds) if (!unique.has(s)) errors.push('A seeded college is not among this year’s participants.')
  if (!input.drawCode.trim()) errors.push('A draw code is required.')
  if (errors.length) return { size: 0, byes: 0, lines: [], fixtures: [], errors }

  const n = ids.length
  const size = nextPowerOfTwo(n)
  const byes = size - n
  const order = seedOrder(size)

  // Line positions by seed number: numbers 1..k → seeds, k+1..n → drawn teams, n+1..size → byes.
  const k = seeds.length
  // Sorted first so the list order never changes the draw (browser preview = server).
  const unseeded = ids.filter((id) => !seeds.includes(id)).sort()
  const drawn = seededShuffle(unseeded, input.drawCode)

  const lines: (string | null)[] = order.map((seedNo) => {
    if (seedNo <= k) return seeds[seedNo - 1]
    if (seedNo <= n) return drawn[seedNo - k - 1]
    return null
  })

  // Manual placement (physical draw of lots) may rearrange unseeded teams only.
  if (input.manualLines) {
    const m = input.manualLines
    if (m.length !== size) {
      errors.push(`Manual placement must list all ${size} lines.`)
    } else {
      const placed = m.filter((x): x is string => !!x)
      const seededLinesOk = order.every((seedNo, i) => (seedNo <= k ? m[i] === seeds[seedNo - 1] : true))
      const byeLinesOk = order.every((seedNo, i) => (seedNo > n ? m[i] === null : m[i] !== null))
      if (!seededLinesOk) errors.push('Seeded teams must stay in their seeded positions.')
      if (!byeLinesOk) errors.push('Byes must stay in their positions (opposite the top seeds).')
      if (new Set(placed).size !== placed.length || placed.length !== n || placed.some((p) => !unique.has(p))) {
        errors.push('Each participating college must appear exactly once.')
      }
      if (!errors.length) m.forEach((v, i) => (lines[i] = v))
    }
    if (errors.length) return { size, byes, lines: [], fixtures: [], errors }
  }

  const seedOf = (id: string | null) => (id && seeds.includes(id) ? seeds.indexOf(id) + 1 : null)
  const rounds = Math.log2(size)
  const fixtures: PlannedFixture[] = []

  for (let r = 1; r <= rounds; r++) {
    const matches = size / 2 ** r
    const name = roundName(matches * 2, r)
    for (let m = 1; m <= matches; m++) {
      const isFinal = r === rounds
      fixtures.push({
        key: `R${r}-M${m}`,
        round_no: r,
        round_name: name,
        match_no: m,
        side_a: null,
        side_b: null,
        seed_a: null,
        seed_b: null,
        status: 'scheduled',
        winner_side: null,
        next_key: isFinal ? null : `R${r + 1}-M${Math.ceil(m / 2)}`,
        next_slot: isFinal ? null : m % 2 === 1 ? 'A' : 'B',
        loser_next_key: null,
        loser_next_slot: null,
        is_third_place: false,
      })
    }
  }

  // Third-place match (KSLU awards 1st–4th) between the semi-final losers.
  if (input.thirdPlace && size >= 4) {
    const semis = fixtures.filter((f) => f.round_no === rounds - 1)
    fixtures.push({
      key: `R${rounds}-M2`,
      round_no: rounds,
      round_name: 'Third Place',
      match_no: 2,
      side_a: null,
      side_b: null,
      seed_a: null,
      seed_b: null,
      status: 'scheduled',
      winner_side: null,
      next_key: null,
      next_slot: null,
      loser_next_key: null,
      loser_next_slot: null,
      is_third_place: true,
    })
    semis.forEach((s, i) => {
      s.loser_next_key = `R${rounds}-M2`
      s.loser_next_slot = i === 0 ? 'A' : 'B'
    })
  }

  // Fill round 1 from the lines; byes advance immediately.
  const byKey = new Map(fixtures.map((f) => [f.key, f]))
  for (let m = 1; m <= size / 2; m++) {
    const f = byKey.get(`R1-M${m}`)!
    f.side_a = lines[2 * (m - 1)]
    f.side_b = lines[2 * (m - 1) + 1]
    f.seed_a = seedOf(f.side_a)
    f.seed_b = seedOf(f.side_b)
    if (!f.side_a || !f.side_b) {
      f.status = 'bye'
      f.winner_side = f.side_a ? 'A' : 'B'
      placeInto(byKey, f.next_key, f.next_slot, f.side_a ?? f.side_b, seedOf(f.side_a ?? f.side_b))
    }
  }

  return { size, byes, lines, fixtures, errors }
}

function placeInto(byKey: Map<string, PlannedFixture>, key: string | null, slot: 'A' | 'B' | null, id: string | null, seed: number | null) {
  if (!key || !slot) return
  const f = byKey.get(key)
  if (!f) return
  if (slot === 'A') {
    f.side_a = id
    f.seed_a = seed
  } else {
    f.side_b = id
    f.seed_b = seed
  }
}

// ---------------------------------------------------------------------------
// League (round robin, circle method)
// ---------------------------------------------------------------------------

export type LeagueFixture = { round_no: number; round_name: string; match_no: number; side_a: string; side_b: string }

export function makeLeague(entrantIds: string[], drawCode: string): { fixtures: LeagueFixture[]; byes: { round_no: number; id: string }[]; errors: string[] } {
  const errors: string[] = []
  if (new Set(entrantIds).size !== entrantIds.length) errors.push('A college is listed twice.')
  if (entrantIds.length < 2) errors.push('A league needs at least 2 teams.')
  if (errors.length) return { fixtures: [], byes: [], errors }

  const teams: (string | null)[] = seededShuffle([...entrantIds].sort(), drawCode)
  if (teams.length % 2 === 1) teams.push(null)
  const n = teams.length
  const fixtures: LeagueFixture[] = []
  const byes: { round_no: number; id: string }[] = []
  let ring = [...teams]

  for (let r = 1; r <= n - 1; r++) {
    let m = 0
    for (let i = 0; i < n / 2; i++) {
      const a = ring[i]
      const b = ring[n - 1 - i]
      if (!a || !b) {
        const sitting = a ?? b
        if (sitting) byes.push({ round_no: r, id: sitting })
        continue
      }
      m++
      // Alternate home/away so no side is always "A".
      const [x, y] = r % 2 === 0 ? [b, a] : [a, b]
      fixtures.push({ round_no: r, round_name: `League Round ${r}`, match_no: m, side_a: x, side_b: y })
    }
    // Rotate all but the first team.
    ring = [ring[0], ring[n - 1], ...ring.slice(1, n - 1)]
  }
  return { fixtures, byes, errors }
}

// ---------------------------------------------------------------------------
// Results: advancing winners and final places
// ---------------------------------------------------------------------------

export type BracketFixture = {
  id: string
  round_no: number
  match_no: number
  side_a: string | null
  side_b: string | null
  status: string
  winner_side: 'A' | 'B' | null
  next_fixture_id: string | null
  next_slot: 'A' | 'B' | null
  loser_next_fixture_id: string | null
  loser_next_slot: 'A' | 'B' | null
  is_third_place: boolean
}

export type SlotUpdate = { fixture_id: string; slot: 'A' | 'B'; college_id: string | null }

/**
 * Slot updates needed when a match result is recorded or corrected: the winner
 * goes to the next match, the loser (semi-finals) to the third-place match.
 * Refuses when a later match that depends on it already has a result, so a
 * correction cannot silently break a later round.
 */
export function advanceUpdates(all: BracketFixture[], fixtureId: string, winner: 'A' | 'B'): { updates: SlotUpdate[]; error?: string } {
  const f = all.find((x) => x.id === fixtureId)
  if (!f) return { updates: [], error: 'Match not found.' }
  if (!f.side_a || !f.side_b) return { updates: [], error: 'Both teams must be known before a result is recorded.' }
  const winnerId = winner === 'A' ? f.side_a : f.side_b
  const loserId = winner === 'A' ? f.side_b : f.side_a
  const updates: SlotUpdate[] = []

  for (const [nextId, slot, id] of [
    [f.next_fixture_id, f.next_slot, winnerId],
    [f.loser_next_fixture_id, f.loser_next_slot, loserId],
  ] as const) {
    if (!nextId || !slot) continue
    const next = all.find((x) => x.id === nextId)
    if (!next) continue
    const current = slot === 'A' ? next.side_a : next.side_b
    if (current !== id && next.winner_side) {
      return { updates: [], error: `Round ${next.round_no} match ${next.match_no} already has a result. Correct that match first.` }
    }
    if (current !== id) updates.push({ fixture_id: next.id, slot, college_id: id })
  }
  return { updates }
}

/** Final places 1–4 from a finished knockout (3rd/4th need the third-place match, else both semi-final losers share 3rd). */
export function knockoutPlaces(all: BracketFixture[]): { college_id: string; place: number }[] | null {
  const main = all.filter((f) => !f.is_third_place)
  if (!main.length) return null
  const lastRound = Math.max(...main.map((f) => f.round_no))
  const final = main.find((f) => f.round_no === lastRound)
  if (!final?.winner_side || !final.side_a || !final.side_b) return null
  const champ = final.winner_side === 'A' ? final.side_a : final.side_b
  const runner = final.winner_side === 'A' ? final.side_b : final.side_a
  const places = [
    { college_id: champ, place: 1 },
    { college_id: runner, place: 2 },
  ]
  const third = all.find((f) => f.is_third_place)
  if (third) {
    if (!third.winner_side || !third.side_a || !third.side_b) return places
    places.push({ college_id: third.winner_side === 'A' ? third.side_a : third.side_b, place: 3 })
    places.push({ college_id: third.winner_side === 'A' ? third.side_b : third.side_a, place: 4 })
  } else if (lastRound >= 2) {
    // No third-place match: both losing semi-finalists share 3rd place.
    for (const s of main.filter((f) => f.round_no === lastRound - 1)) {
      if (s.winner_side && s.side_a && s.side_b && s.status !== 'bye') {
        places.push({ college_id: s.winner_side === 'A' ? s.side_b : s.side_a, place: 3 })
      }
    }
  }
  return places
}
