/**
 * Chess (KSLU 2.1 + AICF / FIDE): Swiss system, Win 1 / Draw ½ / Loss 0,
 * tie-breaks Buchholz Cut 1 → Sonneborn-Berger → Direct encounter.
 *
 * Pairings are made in FIDE-approved software (as KSLU requires). The portal
 * records each round, checks it, and calculates standings + tie-breaks itself
 * to cross-check the software.
 */
import { Checker, type ValidationResult } from './types'

export type GameResult = '1-0' | '0-1' | '½-½' | '1F-0F' | '0F-1F' | '0F-0F'

export type ChessRules = {
  /** 'individual' = one game per pairing; 'team' = several boards per pairing. */
  mode: 'individual' | 'team'
  boards: number
  /** Registered players per team (KSLU: 4 + 1 reserve = 5). */
  team_max_players: number
  points: { win: number; draw: number; loss: number }
  /** Points for a pairing-allocated bye (Swiss convention: a win). */
  bye_points: number
  /** Team Swiss: rank by total game points (KSLU text) or by match points. */
  team_rank_by: 'game_points' | 'match_points'
  match_points: { win: number; draw: number; loss: number }
  rounds: number | null
}

export type Pairing = {
  /** Entrant ids (player or team). black/teamB null = bye. */
  white: string
  black: string | null
  /** Individual mode. */
  result?: GameResult
  /** Team mode: one result per board, from white-team's perspective, plus optional names. */
  boards?: { result: GameResult; playerA?: string; playerB?: string }[]
}

export type ChessRound = { pairings: Pairing[] }

export type ChessSheet = { entrants: string[]; rounds: ChessRound[] }

const RESULTS: GameResult[] = ['1-0', '0-1', '½-½', '1F-0F', '0F-1F', '0F-0F']

/** Points [white, black] for a game, as fractions of a win. */
function gamePoints(r: GameResult): [number, number] {
  switch (r) {
    case '1-0':
    case '1F-0F':
      return [1, 0]
    case '0-1':
    case '0F-1F':
      return [0, 1]
    case '½-½':
      return [0.5, 0.5]
    case '0F-0F':
      return [0, 0]
  }
}

/** frac = the result as a fraction of a win (1, ½, 0), used for Sonneborn-Berger. */
type Game = { opp: string | null; scored: number; frac: number; played: boolean }

export type StandingRow = {
  entrant: string
  rank: number
  points: number
  game_points: number
  buchholz_cut1: number
  sonneborn_berger: number
  direct_encounter: number | null
  /** True when even the last tie-break could not separate this entrant (decided by lots). */
  tied: boolean
}

export function validateChessEvent(sheet: ChessSheet, rules: ChessRules): ValidationResult & { standings?: StandingRow[] } {
  const c = new Checker()
  const entrants = new Set(sheet.entrants ?? [])
  if (entrants.size < 2) {
    c.error('TOO_FEW_ENTRANTS', 'A chess event needs at least two entrants.')
    return c.result()
  }
  if (rules.rounds !== null && sheet.rounds.length > rules.rounds) {
    c.error('TOO_MANY_ROUNDS', `This event has ${rules.rounds} rounds (${sheet.rounds.length} entered).`)
  }

  const history = new Map<string, Game[]>([...entrants].map((e) => [e, []]))
  const metBefore = new Set<string>()
  const byes = new Map<string, number>()
  const teamGamePoints = new Map<string, number>([...entrants].map((e) => [e, 0]))

  sheet.rounds.forEach((round, ri) => {
    const seen = new Set<string>()
    round.pairings.forEach((p, pi) => {
      const path = `rounds[${ri}].pairings[${pi}]`
      for (const id of [p.white, p.black]) {
        if (id === null) continue
        if (!entrants.has(id)) c.error('UNKNOWN_ENTRANT', `Round ${ri + 1}: "${id}" is not an entrant.`, path)
        if (seen.has(id)) c.error('DOUBLE_PAIRED', `Round ${ri + 1}: ${id} is paired twice.`, path)
        seen.add(id)
      }

      if (p.black === null) {
        const n = (byes.get(p.white) ?? 0) + 1
        byes.set(p.white, n)
        if (n > 1) c.error('SECOND_BYE', `Round ${ri + 1}: ${p.white} already had a bye. An entrant gets at most one bye.`, path)
        history.get(p.white)?.push({ opp: null, scored: rules.bye_points, frac: 1, played: false })
        if (rules.mode === 'team') teamGamePoints.set(p.white, (teamGamePoints.get(p.white) ?? 0) + rules.boards * rules.bye_points)
        return
      }

      const key = [p.white, p.black].sort().join('|')
      if (metBefore.has(key)) c.error('REPEAT_PAIRING', `Round ${ri + 1}: ${p.white} and ${p.black} already played each other. In a Swiss event they cannot meet twice.`, path)
      metBefore.add(key)

      let w = 0
      let b = 0
      if (rules.mode === 'individual') {
        if (!p.result || !RESULTS.includes(p.result)) {
          c.error('BAD_RESULT', `Round ${ri + 1}: ${p.white} vs ${p.black} needs a result (1-0, ½-½, 0-1, or a forfeit).`, path)
          return
        }
        ;[w, b] = gamePoints(p.result)
      } else {
        const boards = p.boards ?? []
        if (boards.length !== rules.boards) {
          c.error('BOARD_COUNT', `Round ${ri + 1}: a team match is played on ${rules.boards} boards (${boards.length} entered).`, path)
          return
        }
        const namesA = new Set<string>()
        const namesB = new Set<string>()
        let bad = false
        boards.forEach((bd, bi) => {
          if (!RESULTS.includes(bd.result)) {
            c.error('BAD_RESULT', `Round ${ri + 1}, board ${bi + 1}: invalid result "${bd.result}".`, `${path}.boards[${bi}]`)
            bad = true
            return
          }
          if (bd.playerA) {
            if (namesA.has(bd.playerA)) c.error('PLAYER_TWO_BOARDS', `Round ${ri + 1}: ${bd.playerA} cannot play on two boards.`, `${path}.boards[${bi}]`)
            namesA.add(bd.playerA)
          }
          if (bd.playerB) {
            if (namesB.has(bd.playerB)) c.error('PLAYER_TWO_BOARDS', `Round ${ri + 1}: ${bd.playerB} cannot play on two boards.`, `${path}.boards[${bi}]`)
            namesB.add(bd.playerB)
          }
          const [x, y] = gamePoints(bd.result)
          w += x
          b += y
        })
        if (bad) return
        teamGamePoints.set(p.white, (teamGamePoints.get(p.white) ?? 0) + w)
        teamGamePoints.set(p.black, (teamGamePoints.get(p.black) ?? 0) + b)
        if (rules.team_rank_by === 'match_points') {
          const mp = rules.match_points
          ;[w, b] = w > b ? [mp.win, mp.loss] : w < b ? [mp.loss, mp.win] : [mp.draw, mp.draw]
        }
      }
      const forfeit = rules.mode === 'individual' && !!p.result?.includes('F')
      const fracW = w > b ? 1 : w < b ? 0 : 0.5
      history.get(p.white)?.push({ opp: p.black, scored: w, frac: fracW, played: !forfeit })
      history.get(p.black)?.push({ opp: p.white, scored: b, frac: 1 - fracW, played: !forfeit })
    })

    // Every entrant should appear in every round (paired, bye, or explicitly absent via a forfeit).
    for (const e of entrants) {
      if (!seen.has(e)) c.warn('NOT_IN_ROUND', `Round ${ri + 1}: ${e} has no pairing (withdrawn?).`, `rounds[${ri}]`)
    }
  })

  if (c.hasErrors) return c.result()
  const standings = chessStandings(history)
  for (const row of standings) row.game_points = rules.mode === 'team' ? teamGamePoints.get(row.entrant) ?? 0 : row.points
  const top = standings[0]
  return {
    ...c.result({
      winner: null,
      summary: `Leader: ${top.entrant} with ${top.points} point${top.points === 1 ? '' : 's'}`,
      detail: { places: standings.slice(0, 4).map((s) => s.entrant) },
    }),
    standings,
  }
}

/**
 * Standings with KSLU's tie-break order. For unplayed rounds (bye/forfeit), the
 * Buchholz "dummy opponent" counts the entrant's own score (FIDE C.07 approach).
 */
export function chessStandings(history: Map<string, Game[]>): StandingRow[] {
  const score = new Map<string, number>()
  for (const [id, games] of history) score.set(id, games.reduce((s, g) => s + g.scored, 0))

  const rows: StandingRow[] = [...history.entries()].map(([id, games]) => {
    const own = score.get(id) ?? 0
    const oppScores = games.map((g) => (g.opp && g.played ? score.get(g.opp) ?? 0 : own))
    const sorted = [...oppScores].sort((a, b) => a - b)
    const buchholz = oppScores.reduce((s, n) => s + n, 0)
    const cut1 = sorted.length > 1 ? buchholz - sorted[0] : buchholz
    const sb = games.reduce((s, g) => {
      if (!g.opp || !g.played) return s
      const o = score.get(g.opp) ?? 0
      return s + o * g.frac
    }, 0)
    return { entrant: id, rank: 0, points: own, game_points: own, buchholz_cut1: cut1, sonneborn_berger: sb, direct_encounter: null, tied: false }
  })

  rows.sort((a, b) => b.points - a.points || b.buchholz_cut1 - a.buchholz_cut1 || b.sonneborn_berger - a.sonneborn_berger)

  // Direct encounter within groups still tied after the first three criteria.
  let i = 0
  while (i < rows.length) {
    let j = i + 1
    while (j < rows.length && sameKey(rows[i], rows[j])) j++
    if (j - i > 1) {
      const group = rows.slice(i, j)
      const ids = new Set(group.map((r) => r.entrant))
      const allMet = group.every((r) => [...ids].every((o) => o === r.entrant || (history.get(r.entrant) ?? []).some((g) => g.opp === o)))
      if (allMet) {
        for (const r of group) {
          r.direct_encounter = (history.get(r.entrant) ?? []).filter((g) => g.opp && ids.has(g.opp)).reduce((s, g) => s + g.scored, 0)
        }
        group.sort((a, b) => (b.direct_encounter ?? 0) - (a.direct_encounter ?? 0))
        rows.splice(i, group.length, ...group)
      }
    }
    i = j
  }

  // Ranks: entrants equal on every criterion share a rank and are marked "tied" (lots decide).
  rows.forEach((r, idx) => {
    const prev = rows[idx - 1]
    if (prev && sameKey(prev, r) && prev.direct_encounter === r.direct_encounter) {
      r.rank = prev.rank
      r.tied = prev.tied = true
    } else {
      r.rank = idx + 1
    }
  })
  return rows
}

function sameKey(a: StandingRow, b: StandingRow) {
  return a.points === b.points && a.buchholz_cut1 === b.buchholz_cut1 && a.sonneborn_berger === b.sonneborn_berger
}
