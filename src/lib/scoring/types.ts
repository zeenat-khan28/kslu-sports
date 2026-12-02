/**
 * Shared types for the KSLU scoring rules engine.
 *
 * The engine is pure TypeScript (no database, no network) so the exact same checks
 * run on the server before saving and in the automated tests. It never decides
 * anything with AI.
 */

export type Side = 'A' | 'B'

export type IssueLevel = 'error' | 'warning'

export type Issue = {
  level: IssueLevel
  /** Stable machine code, e.g. "SET_OVERRUN". */
  code: string
  /** Plain-language explanation shown to the scorer. */
  message: string
  /** Where in the score sheet, e.g. "sets[2]" or "rubbers[1].games[0]". */
  path?: string
}

export type Outcome = {
  /** null = draw / tie (only where the format allows it). */
  winner: Side | null
  /** Human summary, e.g. "A won 2–1 (25–20, 23–25, 15–12)". */
  summary: string
  /** Sport-specific totals, e.g. { setsA: 2, setsB: 1 }. */
  detail?: Record<string, unknown>
}

export type ValidationResult = {
  ok: boolean
  errors: Issue[]
  warnings: Issue[]
  /** Present only when there are no errors. */
  outcome?: Outcome
}

/** How a match ended when it was not played out normally. */
export type SpecialResult =
  | { type: 'walkover'; winner: Side; reason: string; did_not_report?: boolean }
  | { type: 'forfeit'; winner: Side; reason: string }
  | { type: 'abandoned'; reason: string }
  | { type: 'retired'; winner: Side; reason: string }

/** Collects issues while a validator runs. */
export class Checker {
  readonly errors: Issue[] = []
  readonly warnings: Issue[] = []

  error(code: string, message: string, path?: string) {
    this.errors.push({ level: 'error', code, message, path })
  }

  warn(code: string, message: string, path?: string) {
    this.warnings.push({ level: 'warning', code, message, path })
  }

  /** Copies another checker's issues in, prefixing their paths. */
  absorb(other: Checker, prefix: string) {
    for (const e of other.errors) this.errors.push({ ...e, path: e.path ? `${prefix}.${e.path}` : prefix })
    for (const w of other.warnings) this.warnings.push({ ...w, path: w.path ? `${prefix}.${w.path}` : prefix })
  }

  get hasErrors() {
    return this.errors.length > 0
  }

  result(outcome?: Outcome): ValidationResult {
    return {
      ok: this.errors.length === 0,
      errors: this.errors,
      warnings: this.warnings,
      outcome: this.errors.length === 0 ? outcome : undefined,
    }
  }
}

export function isNonNegInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0
}

export function other(side: Side): Side {
  return side === 'A' ? 'B' : 'A'
}

/** Handles a walkover / forfeit / abandoned / retired result that every sport shares. */
export function checkSpecial(special: SpecialResult, c: Checker, label: { A: string; B: string }): Outcome | null {
  if (!special.reason || !special.reason.trim()) {
    c.error('REASON_REQUIRED', `A ${special.type} needs a written reason.`)
    return null
  }
  if (special.type === 'abandoned') {
    return { winner: null, summary: `Abandoned: ${special.reason}`, detail: { special: special.type } }
  }
  if (special.winner !== 'A' && special.winner !== 'B') {
    c.error('WINNER_REQUIRED', `A ${special.type} must name the winning side.`)
    return null
  }
  const what = special.type === 'walkover' ? (special.did_not_report ? 'walkover (opponent did not report)' : 'walkover') : special.type
  return {
    winner: special.winner,
    summary: `${label[special.winner]} won by ${what}`,
    detail: { special: special.type },
  }
}
