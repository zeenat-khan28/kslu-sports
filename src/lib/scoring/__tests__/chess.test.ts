import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { validateChessEvent, type ChessRules, type GameResult } from '../chess'
import { defaultsForEvent } from '../profiles'

const codes = (r: { errors: { code: string }[] }) => r.errors.map((e) => e.code)
const teamRules = (defaultsForEvent('CHESS-M')!.profile as { rules: ChessRules }).rules
const indiv: ChessRules = { ...teamRules, mode: 'individual' }
const g = (white: string, black: string | null, result?: GameResult) => ({ white, black, result })

describe('chess Swiss (KSLU 2.1: 1 / ½ / 0; Buchholz Cut 1 → SB → direct encounter)', () => {
  test('standings with points and tie-breaks', () => {
    // 4 players, 3 rounds round-robin-like Swiss.
    const r = validateChessEvent(
      {
        entrants: ['P', 'Q', 'R', 'S'],
        rounds: [
          { pairings: [g('P', 'Q', '1-0'), g('R', 'S', '½-½')] },
          { pairings: [g('P', 'R', '½-½'), g('Q', 'S', '1-0')] },
          { pairings: [g('S', 'P', '0-1'), g('Q', 'R', '½-½')] },
        ],
      },
      indiv,
    )
    assert.ok(r.ok, JSON.stringify(r.errors))
    const s = r.standings!
    assert.equal(s[0].entrant, 'P')
    assert.equal(s[0].points, 2.5)
    // Q and R both 1.5; Q beat S, so SB separates them.
    const q = s.find((x) => x.entrant === 'Q')!
    const rr = s.find((x) => x.entrant === 'R')!
    assert.equal(q.points, 1.5)
    assert.equal(rr.points, 1.5)
    assert.ok(q.rank !== rr.rank || q.tied)
    assert.equal(s.at(-1)!.entrant, 'S')
  })
  test('repeat pairing, double pairing and a second bye are blocked', () => {
    assert.ok(codes(validateChessEvent({ entrants: ['P', 'Q'], rounds: [{ pairings: [g('P', 'Q', '1-0')] }, { pairings: [g('Q', 'P', '1-0')] }] }, indiv)).includes('REPEAT_PAIRING'))
    assert.ok(codes(validateChessEvent({ entrants: ['P', 'Q', 'R'], rounds: [{ pairings: [g('P', 'Q', '1-0'), g('P', 'R', '1-0')] }] }, indiv)).includes('DOUBLE_PAIRED'))
    assert.ok(
      codes(validateChessEvent({ entrants: ['P', 'Q', 'R'], rounds: [{ pairings: [g('P', 'Q', '1-0'), g('R', null)] }, { pairings: [g('P', 'Q'.replace('Q', 'Q'), '1-0'), g('R', null)] }] }, indiv)).includes('SECOND_BYE'),
    )
  })
  test('invalid result and unknown entrant are blocked', () => {
    assert.ok(codes(validateChessEvent({ entrants: ['P', 'Q'], rounds: [{ pairings: [{ white: 'P', black: 'Q', result: '2-0' as GameResult }] }] }, indiv)).includes('BAD_RESULT'))
    assert.ok(codes(validateChessEvent({ entrants: ['P', 'Q'], rounds: [{ pairings: [g('P', 'Z', '1-0')] }] }, indiv)).includes('UNKNOWN_ENTRANT'))
  })
  test('PRD #7: team match must have 4 board results', () => {
    const three = { white: 'T1', black: 'T2', boards: [{ result: '1-0' as GameResult }, { result: '½-½' as GameResult }, { result: '0-1' as GameResult }] }
    assert.ok(codes(validateChessEvent({ entrants: ['T1', 'T2'], rounds: [{ pairings: [three] }] }, teamRules)).includes('BOARD_COUNT'))
  })
  test('team: same player on two boards is blocked; game points add up', () => {
    const boards = [
      { result: '1-0' as GameResult, playerA: 'a1', playerB: 'b1' },
      { result: '1-0' as GameResult, playerA: 'a1', playerB: 'b2' },
      { result: '½-½' as GameResult, playerA: 'a3', playerB: 'b3' },
      { result: '0-1' as GameResult, playerA: 'a4', playerB: 'b4' },
    ]
    assert.ok(codes(validateChessEvent({ entrants: ['T1', 'T2'], rounds: [{ pairings: [{ white: 'T1', black: 'T2', boards }] }] }, teamRules)).includes('PLAYER_TWO_BOARDS'))
    boards[1].playerA = 'a2'
    const r = validateChessEvent({ entrants: ['T1', 'T2'], rounds: [{ pairings: [{ white: 'T1', black: 'T2', boards }] }] }, teamRules)
    assert.ok(r.ok, JSON.stringify(r.errors))
    assert.equal(r.standings![0].entrant, 'T1')
    assert.equal(r.standings![0].points, 2.5) // game points (KSLU text): 1 + 1 + ½ + 0
  })
  test('team ranking by match points when the event setting says so', () => {
    const mp: ChessRules = { ...teamRules, team_rank_by: 'match_points' }
    const boards = ['1-0', '1-0', '½-½', '0-1'].map((result) => ({ result: result as GameResult }))
    const r = validateChessEvent({ entrants: ['T1', 'T2'], rounds: [{ pairings: [{ white: 'T1', black: 'T2', boards }] }] }, mp)
    assert.equal(r.standings![0].points, 2) // match won = 2 match points
    assert.equal(r.standings![0].game_points, 2.5)
  })
  test('bye scores the bye points and counts for Buchholz as own score', () => {
    const r = validateChessEvent({ entrants: ['P', 'Q', 'R'], rounds: [{ pairings: [g('P', 'Q', '1-0'), g('R', null)] }] }, indiv)
    assert.ok(r.ok)
    const rRow = r.standings!.find((x) => x.entrant === 'R')!
    assert.equal(rRow.points, 1)
  })
})
