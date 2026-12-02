/**
 * Yoga (KSLU 2.10 + Yoga Federation of India / inter-university practice).
 * Judges mark each asana out of 10; the highest and lowest marks are dropped and
 * the rest averaged. Ties are broken by the optional asanas.
 */
import { Checker, type ValidationResult } from './types'

export type YogaRules = {
  judges: number
  max_mark: number
  drop_high_low: boolean
  /** Number of compulsory asanas each competitor performs (null = not checked). */
  compulsory_asanas: number | null
  team_min: number
  team_max: number
  /** Team score = sum of the best N members (null = all members). */
  team_best_of: number | null
  /** Warn when judges differ by more than this on one asana. */
  warn_judge_spread: number
}

export type YogaCompetitor = {
  id: string
  college: string
  asanas: { name: string; optional?: boolean; marks: number[] }[]
  /** Optional: places entered by the scorer, checked against the totals. */
  place?: number
}

export type YogaRow = { id: string; college: string; total: number; optional: number; place: number }
export type YogaTeamRow = { college: string; total: number; members: number; place: number }

const round2 = (n: number) => Math.round(n * 100) / 100

export function asanaScore(marks: number[], dropHighLow: boolean): number {
  const sorted = [...marks].sort((a, b) => a - b)
  const used = dropHighLow && sorted.length >= 3 ? sorted.slice(1, -1) : sorted
  return round2(used.reduce((s, n) => s + n, 0) / used.length)
}

export function validateYoga(
  competitors: YogaCompetitor[],
  rules: YogaRules,
  opts: { team?: boolean } = {},
): ValidationResult & { ranking?: YogaRow[]; teams?: YogaTeamRow[] } {
  const c = new Checker()
  if (!Array.isArray(competitors) || competitors.length === 0) {
    c.error('NO_COMPETITORS', 'Enter at least one competitor.')
    return c.result()
  }

  const rows: YogaRow[] = []
  const ids = new Set<string>()
  competitors.forEach((comp, ci) => {
    const path = `competitors[${ci}]`
    if (ids.has(comp.id)) c.error('DUPLICATE_COMPETITOR', `${comp.id} is listed twice.`, path)
    ids.add(comp.id)
    const compulsory = comp.asanas.filter((a) => !a.optional)
    if (rules.compulsory_asanas !== null && compulsory.length !== rules.compulsory_asanas) {
      c.error('ASANA_COUNT', `${comp.id}: ${rules.compulsory_asanas} compulsory asanas are required (${compulsory.length} entered).`, path)
    }
    let total = 0
    let optional = 0
    comp.asanas.forEach((a, ai) => {
      const ap = `${path}.asanas[${ai}]`
      if (a.marks.length !== rules.judges) {
        c.error('JUDGE_COUNT', `${comp.id} – ${a.name}: ${rules.judges} judges' marks are needed (${a.marks.length} entered).`, ap)
        return
      }
      if (a.marks.some((m) => typeof m !== 'number' || m < 0 || m > rules.max_mark || Math.abs(Math.round(m * 10) - m * 10) > 1e-9)) {
        c.error('BAD_MARK', `${comp.id} – ${a.name}: each mark must be between 0 and ${rules.max_mark} (one decimal place at most).`, ap)
        return
      }
      if (Math.max(...a.marks) - Math.min(...a.marks) > rules.warn_judge_spread) {
        c.warn('JUDGE_SPREAD', `${comp.id} – ${a.name}: the judges differ by more than ${rules.warn_judge_spread} marks (${a.marks.join(', ')}).`, ap)
      }
      const score = asanaScore(a.marks, rules.drop_high_low)
      total += score
      if (a.optional) optional += score
    })
    rows.push({ id: comp.id, college: comp.college, total: round2(total), optional: round2(optional), place: 0 })
  })
  if (c.hasErrors) return c.result()

  // Highest total first; tie → optional asanas; still level → shared place.
  rows.sort((a, b) => b.total - a.total || b.optional - a.optional)
  rows.forEach((r, i) => {
    const prev = rows[i - 1]
    r.place = prev && prev.total === r.total && prev.optional === r.optional ? prev.place : i + 1
  })

  competitors.forEach((comp, ci) => {
    if (comp.place === undefined) return
    const row = rows.find((r) => r.id === comp.id)
    if (row && row.place !== comp.place) {
      c.error('PLACE_MISMATCH', `${comp.id}: entered place ${comp.place}, but the marks give place ${row.place} (total ${row.total}).`, `competitors[${ci}]`)
    }
  })

  let teams: YogaTeamRow[] | undefined
  if (opts.team) {
    const byCollege = new Map<string, number[]>()
    rows.forEach((r) => byCollege.set(r.college, [...(byCollege.get(r.college) ?? []), r.total]))
    teams = []
    for (const [college, totals] of byCollege) {
      if (totals.length < rules.team_min || totals.length > rules.team_max) {
        c.error('TEAM_SIZE', `${college}: a yoga team has ${rules.team_min}–${rules.team_max} members (has ${totals.length}).`)
        continue
      }
      const counted = rules.team_best_of ? [...totals].sort((a, b) => b - a).slice(0, rules.team_best_of) : totals
      teams.push({ college, total: round2(counted.reduce((s, n) => s + n, 0)), members: totals.length, place: 0 })
    }
    teams.sort((a, b) => b.total - a.total)
    teams.forEach((t, i) => {
      const prev = teams![i - 1]
      t.place = prev && prev.total === t.total ? prev.place : i + 1
    })
  }
  if (c.hasErrors) return c.result()

  return {
    ...c.result({
      winner: null,
      summary: `1st: ${rows[0].id} (${rows[0].college}) with ${rows[0].total}`,
      detail: { ranking: rows, teams },
    }),
    ranking: rows,
    teams,
  }
}
