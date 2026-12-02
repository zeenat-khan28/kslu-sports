import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { FunctionDeclaration } from './gemini'

/**
 * Agent tools.
 *
 * READ tools query live data and return compact JSON for Gemini.
 * PROPOSAL tools validate and resolve arguments but never write: they return a
 * ProposalDraft which the admin must confirm (see proposals.ts).
 *
 * Privacy: no tool reads or returns player personal data (detailed_players).
 */

type Db = ReturnType<typeof createAdminClient>
type Json = Record<string, unknown>

export const IST = 'Asia/Kolkata'

export type EventInfo = {
  id: string
  code: string
  name: string
  sport: string
  gender: string
  maxPlayers: number | null
}

export type CollegeInfo = {
  id: string
  code: string | null
  name: string
  region: string | null
}

export type Change = { field: string; from: string; to: string }

export type ProposalKind =
  | 'schedule_event'
  | 'update_portal_window'
  | 'extend_college_deadline'
  | 'post_announcement'

export type ProposalDraft = {
  kind: ProposalKind
  title: string
  changes: Change[]
  warnings: string[]
  params: Json
}

export type ToolOutcome = { result: Json; proposal?: ProposalDraft }

// ---------------------------------------------------------------------------
// Context: per-request cache of reference data
// ---------------------------------------------------------------------------

export class AgentContext {
  private eventsCache?: EventInfo[]
  private collegesCache?: CollegeInfo[]
  private submittedCache?: Map<string, string>

  constructor(public db: Db) {}

  async events(): Promise<EventInfo[]> {
    if (this.eventsCache) return this.eventsCache
    const { data, error } = await this.db
      .from('sport_events')
      .select('id, code, display_name, gender, max_players, is_active, display_order, sports(name, display_order, is_active)')
      .eq('is_active', true)
    if (error) throw new Error(`Could not load events: ${error.message}`)

    type Row = {
      id: string
      code: string
      display_name: string | null
      gender: string
      max_players: number | null
      display_order: number | null
      sports: { name: string; display_order: number; is_active: boolean } | null
    }
    const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.sports?.is_active !== false)
    rows.sort(
      (a, b) =>
        (a.sports?.display_order ?? 999) - (b.sports?.display_order ?? 999) ||
        (a.display_order ?? 999) - (b.display_order ?? 999) ||
        a.gender.localeCompare(b.gender),
    )
    this.eventsCache = rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.display_name || `${r.sports?.name ?? 'Event'} - ${r.gender}`,
      sport: r.sports?.name ?? '',
      gender: r.gender,
      maxPlayers: r.max_players,
    }))
    return this.eventsCache
  }

  async colleges(): Promise<CollegeInfo[]> {
    if (this.collegesCache) return this.collegesCache
    const rows = await fetchAll<CollegeInfo & { is_active: boolean }>((from, to) =>
      this.db.from('colleges').select('id, code, name, region, is_active').order('name').range(from, to),
    )
    this.collegesCache = rows.filter((r) => r.is_active !== false)
    return this.collegesCache
  }

  /** college_id -> latest initial submission time (only colleges that clicked final Submit). */
  async initialSubmissions(): Promise<Map<string, string>> {
    if (this.submittedCache) return this.submittedCache
    const rows = await fetchAll<{ college_id: string; submitted_at: string }>((from, to) =>
      this.db.from('initial_submissions').select('college_id, submitted_at').range(from, to),
    )
    const map = new Map<string, string>()
    for (const r of rows) {
      const prev = map.get(r.college_id)
      if (!prev || r.submitted_at > prev) map.set(r.college_id, r.submitted_at)
    }
    this.submittedCache = map
    return map
  }

  async eventByCode(code: unknown): Promise<EventInfo | null> {
    if (typeof code !== 'string' || !code.trim()) return null
    const wanted = code.trim().toUpperCase()
    return (await this.events()).find((e) => e.code.toUpperCase() === wanted) ?? null
  }

  async collegeName(id: string | null | undefined): Promise<string | null> {
    if (!id) return null
    return (await this.colleges()).find((c) => c.id === id)?.name ?? null
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Supabase returns at most 1000 rows per request; page through everything. */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = []
  const size = 1000
  for (let from = 0; ; from += size) {
    const { data, error } = await build(from, from + size - 1)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < size) break
  }
  return out
}

export function todayIST(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date())
}

export function nowISTLabel(): string {
  return new Date().toLocaleString('en-IN', {
    timeZone: IST,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

function fmtDate(d: string | null | undefined): string {
  if (!d) return 'TBA'
  const dt = new Date(`${d}T00:00:00Z`)
  if (isNaN(dt.getTime())) return d
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function fmtRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start && !end) return 'TBA'
  if (!end || start === end) return fmtDate(start)
  return `${fmtDate(start)} – ${fmtDate(end)}`
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return 'not set'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return (
    d.toLocaleString('en-IN', {
      timeZone: IST,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  )
}

function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** Parses an ISO date/date-time. Missing time -> start/end of day; missing zone -> IST. */
function parseDateTime(value: unknown, endOfDay: boolean): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  let v = value.trim().replace(' ', 'T')
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) v += endOfDay ? 'T23:59:00' : 'T00:00:00'
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(v)) v += '+05:30'
  const t = Date.parse(v)
  return isNaN(t) ? null : new Date(t).toISOString()
}

function str(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  return t ? t : undefined
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  return String(v)
}

type WindowRow = {
  phase: 'initial' | 'detailed'
  opens_at: string | null
  closes_at: string | null
  manual_override: 'auto' | 'force_open' | 'force_close' | null
  instructions: string | null
  updated_at: string | null
}

function windowState(w: WindowRow | undefined, now = new Date()): string {
  if (!w) return 'NOT CONFIGURED'
  if (w.manual_override === 'force_open') return 'OPEN (forced open by admin)'
  if (w.manual_override === 'force_close') return 'CLOSED (forced closed by admin)'
  if (!w.opens_at || !w.closes_at) return 'NOT CONFIGURED'
  if (now < new Date(w.opens_at)) return 'NOT YET OPEN'
  if (now <= new Date(w.closes_at)) return 'OPEN'
  return 'CLOSED'
}

// --- College name matching --------------------------------------------------

const CITY_ALIASES: Record<string, string> = {
  hubli: 'hubballi',
  bangalore: 'bengaluru',
  banglore: 'bengaluru',
  blr: 'bengaluru',
  mangalore: 'mangaluru',
  mysore: 'mysuru',
  gulbarga: 'kalaburagi',
  kalburgi: 'kalaburagi',
  kalburagi: 'kalaburagi',
  belgaum: 'belagavi',
  belgavi: 'belagavi',
  dharwar: 'dharwad',
  bijapur: 'vijayapura',
  shimoga: 'shivamogga',
  tumkur: 'tumakuru',
  bellary: 'ballari',
  davangere: 'davanagere',
  hospet: 'hosapete',
  chikmagalur: 'chikkamagaluru',
}

const NAME_STOPWORDS = new Set(['law', 'college', 'of', 'the', 'and', 'for', 'in', 'at', 'institute', 'school', 'llb', 'clg', 'coll'])

function nameTokens(s: string): string[] {
  const raw = s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  // Merge runs of initials so "S. D. M." / "J S S" become "sdm" / "jss".
  const merged: string[] = []
  let initials = ''
  for (const t of raw) {
    if (/^[a-z]$/.test(t)) {
      initials += t
      continue
    }
    if (initials) merged.push(initials)
    initials = ''
    merged.push(t)
  }
  if (initials) merged.push(initials)
  return merged.map((t) => CITY_ALIASES[t] ?? t)
}

type CollegeMatch =
  | { status: 'unique'; college: CollegeInfo }
  | { status: 'ambiguous'; candidates: CollegeInfo[] }
  | { status: 'none' }

export function matchCollege(query: string, colleges: CollegeInfo[]): CollegeMatch {
  const q = query.trim().toLowerCase()
  if (!q) return { status: 'none' }

  const byCode = colleges.filter((c) => c.code && c.code.toLowerCase() === q)
  if (byCode.length === 1) return { status: 'unique', college: byCode[0] }

  const qAll = nameTokens(q)
  const qKey = qAll.join(' ')
  const exact = colleges.filter((c) => nameTokens(c.name).join(' ') === qKey)
  if (exact.length === 1) return { status: 'unique', college: exact[0] }

  let qTokens = qAll.filter((t) => !NAME_STOPWORDS.has(t))
  if (qTokens.length === 0) qTokens = qAll
  if (qTokens.length === 0) return { status: 'none' }

  const scored = colleges
    .map((c) => {
      const tokens = nameTokens(`${c.name} ${c.region ?? ''}`)
      const hits = qTokens.filter((t) =>
        tokens.some((n) => n === t || (t.length >= 3 && n.startsWith(t)) || (n.length >= 4 && t.startsWith(n))),
      ).length
      return { c, score: hits / qTokens.length }
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name))

  if (scored.length === 0) return { status: 'none' }
  const full = scored.filter((s) => s.score === 1)
  if (full.length === 1) return { status: 'unique', college: full[0].c }
  const pool = full.length > 1 ? full : scored.filter((s) => s.score >= 0.5)
  if (pool.length === 0) return { status: 'none' }
  return { status: 'ambiguous', candidates: pool.slice(0, 8).map((s) => s.c) }
}

function collegeLabel(c: CollegeInfo): string {
  return c.code ? `${c.name} (code ${c.code})` : c.name
}

async function resolveCollegeOrError(ctx: AgentContext, query: unknown): Promise<CollegeInfo | Json> {
  const q = str(query)
  if (!q) return { error: 'A college name or code is required.' }
  const match = matchCollege(q, await ctx.colleges())
  if (match.status === 'unique') return match.college
  if (match.status === 'ambiguous') {
    return {
      error: `More than one college matches "${q}". Ask the admin which one they mean.`,
      candidates: match.candidates.map(collegeLabel),
    }
  }
  return { error: `No active college matches "${q}". Ask the admin to check the name, or use find_college.` }
}

function isCollege(v: CollegeInfo | Json): v is CollegeInfo {
  return typeof (v as CollegeInfo).id === 'string' && typeof (v as CollegeInfo).name === 'string'
}

async function unknownEvent(ctx: AgentContext, code: unknown): Promise<Json> {
  return {
    error: `Unknown event code "${String(code ?? '')}". Use one of the codes from the event list.`,
    valid_codes: (await ctx.events()).map((e) => e.code),
  }
}

// ---------------------------------------------------------------------------
// Tool declarations (what Gemini sees)
// ---------------------------------------------------------------------------

const EVENT_CODE = {
  type: 'string',
  description: 'Event code from the event list in the instructions, e.g. KABADDI-W or CHESS-M.',
}

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_event_schedule',
    description:
      'Schedule, venue, host college, status and contact for one event or for all events. Use only_unscheduled=true to list events still TBA.',
    parameters: {
      type: 'object',
      properties: {
        event_code: { ...EVENT_CODE, description: 'Optional. Omit to get every event.' },
        only_unscheduled: { type: 'boolean', description: 'Only return events without dates or with status TBA.' },
      },
    },
  },
  {
    name: 'get_participation',
    description:
      'Participation from SUBMITTED initial confirmations. With event_code: counts and the list of participating colleges for that event. Without: Yes/No counts for every event.',
    parameters: { type: 'object', properties: { event_code: { ...EVENT_CODE, description: 'Optional.' } } },
  },
  {
    name: 'list_pending_colleges',
    description:
      'Colleges that still owe a submission. phase=initial: active colleges that have not submitted the initial confirmation. phase=detailed: colleges that confirmed Yes for an event but have not submitted its detailed proforma (optionally for one event).',
    parameters: {
      type: 'object',
      properties: {
        phase: { type: 'string', enum: ['initial', 'detailed'] },
        event_code: { ...EVENT_CODE, description: 'Optional, only for phase=detailed.' },
      },
      required: ['phase'],
    },
  },
  {
    name: 'get_portal_windows',
    description:
      'Opening/closing times, manual override and current open/closed state of the initial and detailed submission windows, plus active per-college extensions.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'find_college',
    description: 'Search colleges by name, city or code. Returns matches with their submission status.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Part of the college name, city or college code.' } },
      required: ['query'],
    },
  },
  {
    name: 'get_dashboard_summary',
    description: 'Overall numbers: colleges, submissions, detailed forms, scheduled events and window status.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'list_announcements',
    description: 'Most recent announcements.',
    parameters: {
      type: 'object',
      properties: { limit: { type: 'integer', description: 'How many to return (1-20, default 5).' } },
    },
  },
  {
    name: 'schedule_event',
    description:
      'PROPOSE scheduling or updating an event (dates, venue, host, status, contact). Only pass fields that should change. Does NOT save: the admin must click Confirm on the card.',
    parameters: {
      type: 'object',
      properties: {
        event_code: EVENT_CODE,
        start_date: { type: 'string', description: 'YYYY-MM-DD' },
        end_date: { type: 'string', description: 'YYYY-MM-DD. Same as start_date for a one-day event.' },
        venue: { type: 'string', description: 'Venue description, e.g. "JSS Law College Ground, Dharwad".' },
        location: { type: 'string', description: 'City / town.' },
        host_college: { type: 'string', description: 'Host college name or code. Use "none" to clear.' },
        status: { type: 'string', enum: ['tba', 'confirmed', 'postponed', 'cancelled'] },
        contact_name: { type: 'string' },
        contact_phone: { type: 'string' },
        remarks: { type: 'string' },
      },
      required: ['event_code'],
    },
  },
  {
    name: 'update_portal_window',
    description:
      'PROPOSE changing a submission window: open/close time and/or manual override (auto = follow the dates, force_open, force_close). Does NOT save: the admin must click Confirm.',
    parameters: {
      type: 'object',
      properties: {
        phase: { type: 'string', enum: ['initial', 'detailed'] },
        opens_at: { type: 'string', description: 'ISO 8601 date-time in IST, e.g. 2026-12-01T10:00:00+05:30' },
        closes_at: { type: 'string', description: 'ISO 8601 date-time in IST, e.g. 2026-12-05T18:00:00+05:30' },
        manual_override: { type: 'string', enum: ['auto', 'force_open', 'force_close'] },
      },
      required: ['phase'],
    },
  },
  {
    name: 'extend_college_deadline',
    description:
      'PROPOSE giving one college extra time for a phase, until a date-time. Replaces any existing extension for that college and phase. Does NOT save: the admin must click Confirm.',
    parameters: {
      type: 'object',
      properties: {
        college: { type: 'string', description: 'College name or code.' },
        phase: { type: 'string', enum: ['initial', 'detailed'] },
        extended_until: { type: 'string', description: 'ISO 8601 date-time in IST, e.g. 2026-12-08T18:00:00+05:30' },
        reason: { type: 'string' },
      },
      required: ['college', 'phase', 'extended_until'],
    },
  },
  {
    name: 'post_announcement',
    description:
      'PROPOSE an announcement. Write a clear, formal title and body. Does NOT publish: the admin must click Confirm.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        body: { type: 'string' },
        audience: { type: 'string', enum: ['public', 'all_colleges', 'one_college'] },
        college: { type: 'string', description: 'Required when audience is one_college.' },
        pinned: { type: 'boolean' },
        expires_at: { type: 'string', description: 'Optional ISO 8601 date-time in IST.' },
      },
      required: ['title', 'body'],
    },
  },
]

// ---------------------------------------------------------------------------
// Read tools
// ---------------------------------------------------------------------------

type VenueRow = {
  id: string
  sport_event_id: string
  host_college_id: string | null
  venue_text: string | null
  location: string | null
  start_date: string | null
  end_date: string | null
  status: 'tba' | 'confirmed' | 'postponed' | 'cancelled' | null
  contact_name: string | null
  contact_phone: string | null
  remarks: string | null
  updated_at: string | null
}

const VENUE_COLUMNS =
  'id, sport_event_id, host_college_id, venue_text, location, start_date, end_date, status, contact_name, contact_phone, remarks, updated_at'

async function getEventSchedule(ctx: AgentContext, args: Json): Promise<Json> {
  let events = await ctx.events()
  if (args.event_code) {
    const ev = await ctx.eventByCode(args.event_code)
    if (!ev) return unknownEvent(ctx, args.event_code)
    events = [ev]
  }
  const { data, error } = await ctx.db.from('event_venues').select(VENUE_COLUMNS)
  if (error) throw new Error(error.message)
  const venues = new Map(((data ?? []) as VenueRow[]).map((v) => [v.sport_event_id, v]))

  const rows: Json[] = []
  for (const ev of events) {
    const v = venues.get(ev.id)
    const unscheduled = !v || !v.start_date || (v.status ?? 'tba') === 'tba'
    if (args.only_unscheduled && !unscheduled) continue
    rows.push({
      event: ev.name,
      code: ev.code,
      status: (v?.status ?? 'tba').toUpperCase(),
      dates: fmtRange(v?.start_date, v?.end_date),
      venue: v?.venue_text ?? null,
      location: v?.location ?? null,
      host_college: await ctx.collegeName(v?.host_college_id),
      contact: [v?.contact_name, v?.contact_phone].filter(Boolean).join(', ') || null,
      remarks: v?.remarks ?? null,
    })
  }
  return { count: rows.length, events: rows }
}

async function submittedResponses(ctx: AgentContext) {
  const submitted = await ctx.initialSubmissions()
  const rows = await fetchAll<{ college_id: string; sport_event_id: string; participating: boolean | null }>(
    (from, to) =>
      ctx.db
        .from('initial_responses')
        .select('college_id, sport_event_id, participating')
        .is('deleted_at', null)
        .range(from, to),
  )
  return { submitted, rows: rows.filter((r) => submitted.has(r.college_id)) }
}

async function getParticipation(ctx: AgentContext, args: Json): Promise<Json> {
  const { submitted, rows } = await submittedResponses(ctx)
  const activeColleges = await ctx.colleges()

  if (args.event_code) {
    const ev = await ctx.eventByCode(args.event_code)
    if (!ev) return unknownEvent(ctx, args.event_code)
    const forEvent = rows.filter((r) => r.sport_event_id === ev.id)
    const yes = forEvent.filter((r) => r.participating === true)
    const names = (await Promise.all(yes.map((r) => ctx.collegeName(r.college_id))))
      .filter((n): n is string => Boolean(n))
      .sort()
    return {
      event: ev.name,
      code: ev.code,
      participating: yes.length,
      not_participating: forEvent.filter((r) => r.participating === false).length,
      colleges_submitted_initial_form: submitted.size,
      colleges_not_yet_submitted: Math.max(activeColleges.length - submitted.size, 0),
      participating_colleges: names,
    }
  }

  const events = await ctx.events()
  return {
    colleges_submitted_initial_form: submitted.size,
    colleges_not_yet_submitted: Math.max(activeColleges.length - submitted.size, 0),
    events: events.map((ev) => {
      const forEvent = rows.filter((r) => r.sport_event_id === ev.id)
      return {
        event: ev.name,
        code: ev.code,
        participating: forEvent.filter((r) => r.participating === true).length,
        not_participating: forEvent.filter((r) => r.participating === false).length,
      }
    }),
  }
}

async function listPendingColleges(ctx: AgentContext, args: Json): Promise<Json> {
  const phase = args.phase
  const colleges = await ctx.colleges()

  if (phase === 'initial') {
    const submitted = await ctx.initialSubmissions()
    const pending = colleges.filter((c) => !submitted.has(c.id))
    return {
      phase: 'initial',
      total_active_colleges: colleges.length,
      pending_count: pending.length,
      pending_colleges: pending.slice(0, 150).map(collegeLabel),
      truncated: pending.length > 150,
    }
  }

  if (phase !== 'detailed') return { error: 'phase must be "initial" or "detailed".' }

  let eventFilter: EventInfo | null = null
  if (args.event_code) {
    eventFilter = await ctx.eventByCode(args.event_code)
    if (!eventFilter) return unknownEvent(ctx, args.event_code)
  }
  const { rows } = await submittedResponses(ctx)
  const confirmed = rows.filter(
    (r) => r.participating === true && (!eventFilter || r.sport_event_id === eventFilter.id),
  )
  const forms = await fetchAll<{ college_id: string; sport_event_id: string; status: string }>((from, to) =>
    ctx.db
      .from('detailed_forms')
      .select('college_id, sport_event_id, status')
      .is('deleted_at', null)
      .range(from, to),
  )
  const formMap = new Map(forms.map((f) => [`${f.college_id}:${f.sport_event_id}`, f.status]))
  const events = new Map((await ctx.events()).map((e) => [e.id, e]))

  const pending: Json[] = []
  for (const r of confirmed) {
    const status = formMap.get(`${r.college_id}:${r.sport_event_id}`)
    if (status === 'submitted') continue
    const ev = events.get(r.sport_event_id)
    if (!ev) continue
    pending.push({
      college: (await ctx.collegeName(r.college_id)) ?? 'Unknown college',
      event: ev.name,
      state: status === 'draft' ? 'draft saved, not submitted' : status === 'unlocked' ? 'unlocked for editing' : 'not started',
    })
  }
  pending.sort((a, b) => String(a.college).localeCompare(String(b.college)))
  return {
    phase: 'detailed',
    event: eventFilter?.name ?? 'all events',
    confirmed_entries: confirmed.length,
    pending_count: pending.length,
    pending: pending.slice(0, 150),
    truncated: pending.length > 150,
  }
}

async function loadWindows(ctx: AgentContext): Promise<Map<string, WindowRow>> {
  const { data, error } = await ctx.db
    .from('portal_windows')
    .select('phase, opens_at, closes_at, manual_override, instructions, updated_at')
  if (error) throw new Error(error.message)
  return new Map(((data ?? []) as WindowRow[]).map((w) => [w.phase, w]))
}

async function getPortalWindows(ctx: AgentContext): Promise<Json> {
  const windows = await loadWindows(ctx)
  const nowIso = new Date().toISOString()
  const { data: ext, error } = await ctx.db
    .from('college_window_extensions')
    .select('college_id, phase, extended_until, reason')
    .gt('extended_until', nowIso)
    .order('extended_until')
  if (error) throw new Error(error.message)

  const extensions: Json[] = []
  for (const e of (ext ?? []) as { college_id: string; phase: string; extended_until: string; reason: string | null }[]) {
    extensions.push({
      college: (await ctx.collegeName(e.college_id)) ?? 'Unknown college',
      phase: e.phase,
      until: fmtDateTime(e.extended_until),
      reason: e.reason,
    })
  }

  return {
    now: fmtDateTime(nowIso),
    windows: (['initial', 'detailed'] as const).map((phase) => {
      const w = windows.get(phase)
      return {
        phase,
        state: windowState(w),
        opens_at: fmtDateTime(w?.opens_at),
        closes_at: fmtDateTime(w?.closes_at),
        opens_at_iso: w?.opens_at ?? null,
        closes_at_iso: w?.closes_at ?? null,
        manual_override: w?.manual_override ?? 'auto',
      }
    }),
    active_college_extensions: extensions,
  }
}

async function findCollege(ctx: AgentContext, args: Json): Promise<Json> {
  const q = str(args.query)
  if (!q) return { error: 'query is required.' }
  const colleges = await ctx.colleges()
  const match = matchCollege(q, colleges)
  const list =
    match.status === 'unique' ? [match.college] : match.status === 'ambiguous' ? match.candidates : []
  if (list.length === 0) return { matches: [], note: `No active college matches "${q}".` }

  const submitted = await ctx.initialSubmissions()
  const ids = list.map((c) => c.id)
  const [{ data: responses }, { data: forms }] = await Promise.all([
    ctx.db
      .from('initial_responses')
      .select('college_id, participating')
      .in('college_id', ids)
      .eq('participating', true)
      .is('deleted_at', null),
    ctx.db.from('detailed_forms').select('college_id, status').in('college_id', ids).is('deleted_at', null),
  ])

  return {
    matches: list.map((c) => {
      const yes = (responses ?? []).filter((r) => r.college_id === c.id).length
      const f = (forms ?? []).filter((r) => r.college_id === c.id)
      return {
        name: c.name,
        code: c.code,
        region: c.region,
        initial_form: submitted.has(c.id) ? `submitted on ${fmtDateTime(submitted.get(c.id))}` : 'not submitted',
        events_confirmed_yes: submitted.has(c.id) ? yes : 0,
        detailed_forms_submitted: f.filter((x) => x.status === 'submitted').length,
        detailed_forms_draft: f.filter((x) => x.status !== 'submitted').length,
      }
    }),
    exact: match.status === 'unique',
  }
}

async function getDashboardSummary(ctx: AgentContext): Promise<Json> {
  const [colleges, submitted, events, windows] = await Promise.all([
    ctx.colleges(),
    ctx.initialSubmissions(),
    ctx.events(),
    loadWindows(ctx),
  ])
  const [{ data: forms }, { data: venues }] = await Promise.all([
    ctx.db.from('detailed_forms').select('status').is('deleted_at', null),
    ctx.db.from('event_venues').select('sport_event_id, status, start_date'),
  ])
  const scheduled = (venues ?? []).filter((v) => v.start_date && v.status !== 'tba').length
  return {
    today: nowISTLabel(),
    active_colleges: colleges.length,
    initial_forms_submitted: submitted.size,
    initial_forms_pending: Math.max(colleges.length - submitted.size, 0),
    detailed_forms_submitted: (forms ?? []).filter((f) => f.status === 'submitted').length,
    detailed_forms_in_draft: (forms ?? []).filter((f) => f.status !== 'submitted').length,
    events_total: events.length,
    events_scheduled: scheduled,
    events_unscheduled: Math.max(events.length - scheduled, 0),
    initial_window: windowState(windows.get('initial')),
    detailed_window: windowState(windows.get('detailed')),
  }
}

async function listAnnouncements(ctx: AgentContext, args: Json): Promise<Json> {
  const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 20)
  const { data, error } = await ctx.db
    .from('notifications')
    .select('title, body, audience, college_id, pinned, publish_at, expires_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error(error.message)
  const out: Json[] = []
  for (const n of data ?? []) {
    out.push({
      title: n.title,
      body: String(n.body ?? '').slice(0, 300),
      audience: n.audience,
      college: await ctx.collegeName(n.college_id),
      pinned: n.pinned,
      published: fmtDateTime(n.publish_at),
      expires: n.expires_at ? fmtDateTime(n.expires_at) : null,
    })
  }
  return { count: out.length, announcements: out }
}

// ---------------------------------------------------------------------------
// Proposal tools (validate only, never write)
// ---------------------------------------------------------------------------

const VENUE_STATUSES = ['tba', 'confirmed', 'postponed', 'cancelled'] as const

async function proposeScheduleEvent(ctx: AgentContext, args: Json): Promise<ToolOutcome> {
  const ev = await ctx.eventByCode(args.event_code)
  if (!ev) return { result: await unknownEvent(ctx, args.event_code) }

  const { data: existingData, error } = await ctx.db
    .from('event_venues')
    .select(VENUE_COLUMNS)
    .eq('sport_event_id', ev.id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  const existing = existingData as VenueRow | null

  const next = {
    host_college_id: existing?.host_college_id ?? null,
    venue_text: existing?.venue_text ?? null,
    location: existing?.location ?? null,
    start_date: existing?.start_date ?? null,
    end_date: existing?.end_date ?? null,
    status: (existing?.status ?? 'tba') as (typeof VENUE_STATUSES)[number],
    contact_name: existing?.contact_name ?? null,
    contact_phone: existing?.contact_phone ?? null,
    remarks: existing?.remarks ?? null,
  }
  const warnings: string[] = []

  // Dates
  const start = str(args.start_date)
  const end = str(args.end_date)
  if (start !== undefined && !isValidDate(start)) return { result: { error: `start_date "${start}" is not a valid YYYY-MM-DD date.` } }
  if (end !== undefined && !isValidDate(end)) return { result: { error: `end_date "${end}" is not a valid YYYY-MM-DD date.` } }
  if (start) {
    next.start_date = start
    if (!end && (!next.end_date || next.end_date < start)) next.end_date = start
  }
  if (end) next.end_date = end
  if (next.end_date && !next.start_date) return { result: { error: 'An end date needs a start date. Ask the admin for the start date.' } }
  if (next.start_date && next.end_date && next.end_date < next.start_date) {
    return { result: { error: `End date ${fmtDate(next.end_date)} is before start date ${fmtDate(next.start_date)}.` } }
  }
  if (start && start < todayIST()) warnings.push(`The start date ${fmtDate(start)} is in the past.`)

  // Host college
  let hostLabel: string | null = await ctx.collegeName(next.host_college_id)
  const hostArg = str(args.host_college)
  if (hostArg) {
    if (['none', 'null', 'clear', 'remove'].includes(hostArg.toLowerCase())) {
      next.host_college_id = null
      hostLabel = null
    } else {
      const college = await resolveCollegeOrError(ctx, hostArg)
      if (!isCollege(college)) return { result: college }
      next.host_college_id = college.id
      hostLabel = college.name
      if (!str(args.venue)) next.venue_text = college.name
    }
  }

  // Simple text fields
  const venue = str(args.venue)
  if (venue) next.venue_text = venue.slice(0, 300)
  const location = str(args.location)
  if (location) next.location = location.slice(0, 120)
  const contactName = str(args.contact_name)
  if (contactName) next.contact_name = contactName.slice(0, 120)
  const remarks = str(args.remarks)
  if (remarks) next.remarks = remarks.slice(0, 500)
  const phone = str(args.contact_phone)
  if (phone) {
    const digits = phone.replace(/\D/g, '')
    if (!/^[+\d\s()-]+$/.test(phone) || digits.length < 10 || digits.length > 13) {
      return { result: { error: `"${phone}" does not look like a valid phone number (10-13 digits).` } }
    }
    next.contact_phone = phone
  }

  // Status
  const status = str(args.status)?.toLowerCase()
  if (status) {
    if (!VENUE_STATUSES.includes(status as (typeof VENUE_STATUSES)[number])) {
      return { result: { error: `status must be one of ${VENUE_STATUSES.join(', ')}.` } }
    }
    next.status = status as (typeof VENUE_STATUSES)[number]
  } else if (start && next.status === 'tba') {
    next.status = 'confirmed'
  }

  const prevHost = await ctx.collegeName(existing?.host_college_id)
  const changes: Change[] = []
  const add = (field: string, from: unknown, to: unknown) => {
    if (show(from) !== show(to)) changes.push({ field, from: show(from), to: show(to) })
  }
  add('Dates', fmtRange(existing?.start_date, existing?.end_date), fmtRange(next.start_date, next.end_date))
  add('Venue', existing?.venue_text, next.venue_text)
  add('Location', existing?.location, next.location)
  add('Host college', prevHost, hostLabel)
  add('Status', (existing?.status ?? 'tba').toUpperCase(), next.status.toUpperCase())
  add('Contact name', existing?.contact_name, next.contact_name)
  add('Contact phone', existing?.contact_phone, next.contact_phone)
  add('Remarks', existing?.remarks, next.remarks)

  if (changes.length === 0) {
    return { result: { status: 'no_change', message: `${ev.name} already has these details. Nothing to change.` } }
  }

  return {
    result: {
      status: 'proposed',
      message: `A confirmation card for ${ev.name} is shown to the admin. NOT saved until they click Confirm.`,
      changes,
      warnings,
    },
    proposal: {
      kind: 'schedule_event',
      title: `${existing?.start_date || existing?.venue_text ? 'Update' : 'Schedule'} ${ev.name}`,
      changes,
      warnings,
      params: {
        sport_event_id: ev.id,
        event_name: ev.name,
        values: next,
        expected_updated_at: existing?.updated_at ?? null,
      },
    },
  }
}

async function proposeUpdatePortalWindow(ctx: AgentContext, args: Json): Promise<ToolOutcome> {
  const phase = args.phase
  if (phase !== 'initial' && phase !== 'detailed') return { result: { error: 'phase must be "initial" or "detailed".' } }
  const existing = (await loadWindows(ctx)).get(phase)

  const opensArg = args.opens_at
  const closesArg = args.closes_at
  const opens = opensArg ? parseDateTime(opensArg, false) : existing?.opens_at ?? null
  const closes = closesArg ? parseDateTime(closesArg, true) : existing?.closes_at ?? null
  if (opensArg && !opens) return { result: { error: `opens_at "${String(opensArg)}" is not a valid date-time.` } }
  if (closesArg && !closes) return { result: { error: `closes_at "${String(closesArg)}" is not a valid date-time.` } }
  if (!opens || !closes) {
    return { result: { error: `The ${phase} window has no dates yet. Ask the admin for both the opening and closing date-time.` } }
  }
  if (new Date(closes) <= new Date(opens)) {
    return { result: { error: `Closing time ${fmtDateTime(closes)} must be after opening time ${fmtDateTime(opens)}.` } }
  }

  let override = existing?.manual_override ?? 'auto'
  const overrideArg = str(args.manual_override)
  if (overrideArg) {
    if (!['auto', 'force_open', 'force_close'].includes(overrideArg)) {
      return { result: { error: 'manual_override must be auto, force_open or force_close.' } }
    }
    override = overrideArg as typeof override
  }

  const warnings: string[] = []
  if ((opensArg || closesArg) && override !== 'auto') {
    warnings.push(`Manual override is "${override}", so the new dates have no effect until it is set back to auto.`)
  }
  if (closesArg && new Date(closes) < new Date()) {
    // Moving the close time later but still into the past achieves nothing.
    if (existing?.closes_at && new Date(closes) > new Date(existing.closes_at)) {
      return {
        result: {
          error: `The new closing time ${fmtDateTime(closes)} is still in the past, so the window would stay closed. Ask the admin for a future closing date-time (or whether to force it open).`,
        },
      }
    }
    warnings.push('The new closing time is already in the past, so the window will be closed.')
  }

  const changes: Change[] = []
  const add = (field: string, from: string, to: string) => {
    if (from !== to) changes.push({ field, from, to })
  }
  add('Opens', fmtDateTime(existing?.opens_at), fmtDateTime(opens))
  add('Closes', fmtDateTime(existing?.closes_at), fmtDateTime(closes))
  add('Override', existing?.manual_override ?? 'auto', override)
  if (changes.length === 0) return { result: { status: 'no_change', message: `The ${phase} window already has these settings.` } }

  const after: WindowRow = { phase, opens_at: opens, closes_at: closes, manual_override: override, instructions: null, updated_at: null }
  changes.push({ field: 'State after change', from: windowState(existing), to: windowState(after) })

  return {
    result: { status: 'proposed', message: 'Confirmation card shown. NOT saved until the admin clicks Confirm.', changes, warnings },
    proposal: {
      kind: 'update_portal_window',
      title: `Update ${phase} submission window`,
      changes,
      warnings,
      params: {
        phase,
        values: { opens_at: opens, closes_at: closes, manual_override: override },
        expected_updated_at: existing?.updated_at ?? null,
      },
    },
  }
}

async function proposeExtendDeadline(ctx: AgentContext, args: Json): Promise<ToolOutcome> {
  const phase = args.phase
  if (phase !== 'initial' && phase !== 'detailed') return { result: { error: 'phase must be "initial" or "detailed".' } }
  const college = await resolveCollegeOrError(ctx, args.college)
  if (!isCollege(college)) return { result: college }

  const until = parseDateTime(args.extended_until, true)
  if (!until) return { result: { error: `extended_until "${String(args.extended_until ?? '')}" is not a valid date-time.` } }
  if (new Date(until) <= new Date()) return { result: { error: `${fmtDateTime(until)} is in the past. An extension must end in the future.` } }

  const { data: rows, error } = await ctx.db
    .from('college_window_extensions')
    .select('id, extended_until, reason')
    .eq('college_id', college.id)
    .eq('phase', phase)
    .order('extended_until', { ascending: false })
  if (error) throw new Error(error.message)
  const existing = (rows ?? []) as { id: string; extended_until: string; reason: string | null }[]

  const window = (await loadWindows(ctx)).get(phase)
  const warnings: string[] = []
  if (window?.manual_override === 'force_close') {
    warnings.push(`The ${phase} window is force-closed, which overrides extensions. The college cannot submit until the override is changed.`)
  }
  if (window?.closes_at && new Date(until) <= new Date(window.closes_at) && window.manual_override !== 'force_close') {
    warnings.push(`The general ${phase} window already stays open until ${fmtDateTime(window.closes_at)}, so this extension adds no extra time.`)
  }
  if (existing.length > 1) warnings.push('This college had several extension rows; all of them will be set to the new date.')

  const reason = str(args.reason)?.slice(0, 300) ?? null
  const changes: Change[] = [
    { field: 'College', from: collegeLabel(college), to: collegeLabel(college) },
    { field: 'Phase', from: phase, to: phase },
    { field: 'Extended until', from: existing[0] ? fmtDateTime(existing[0].extended_until) : 'no extension', to: fmtDateTime(until) },
  ]
  if (reason) changes.push({ field: 'Reason', from: show(existing[0]?.reason), to: reason })

  return {
    result: { status: 'proposed', message: 'Confirmation card shown. NOT saved until the admin clicks Confirm.', changes, warnings },
    proposal: {
      kind: 'extend_college_deadline',
      title: `Extend ${phase} deadline for ${college.name}`,
      changes,
      warnings,
      params: {
        college_id: college.id,
        college_name: college.name,
        phase,
        extended_until: until,
        reason,
        existing_ids: existing.map((e) => e.id),
      },
    },
  }
}

async function proposeAnnouncement(ctx: AgentContext, args: Json): Promise<ToolOutcome> {
  const title = str(args.title)
  const body = str(args.body)
  if (!title || !body) return { result: { error: 'An announcement needs a title and a body.' } }
  if (title.length > 150) return { result: { error: 'Title is too long (max 150 characters).' } }
  if (body.length > 3000) return { result: { error: 'Body is too long (max 3000 characters).' } }

  const audience = str(args.audience) ?? 'public'
  if (!['public', 'all_colleges', 'one_college'].includes(audience)) {
    return { result: { error: 'audience must be public, all_colleges or one_college.' } }
  }
  let collegeId: string | null = null
  let collegeName: string | null = null
  if (audience === 'one_college') {
    const college = await resolveCollegeOrError(ctx, args.college)
    if (!isCollege(college)) return { result: college }
    collegeId = college.id
    collegeName = college.name
  }

  let expires: string | null = null
  if (args.expires_at) {
    expires = parseDateTime(args.expires_at, true)
    if (!expires) return { result: { error: `expires_at "${String(args.expires_at)}" is not a valid date-time.` } }
    if (new Date(expires) <= new Date()) return { result: { error: 'expires_at must be in the future.' } }
  }
  const pinned = args.pinned === true

  const audienceLabel =
    audience === 'public' ? 'Public (everyone)' : audience === 'all_colleges' ? 'All colleges' : `Only ${collegeName}`
  const changes: Change[] = [
    { field: 'Title', from: '—', to: title },
    { field: 'Message', from: '—', to: body },
    { field: 'Audience', from: '—', to: audienceLabel },
    { field: 'Pinned', from: '—', to: pinned ? 'Yes' : 'No' },
  ]
  if (expires) changes.push({ field: 'Expires', from: '—', to: fmtDateTime(expires) })

  return {
    result: { status: 'proposed', message: 'Draft announcement shown. NOT published until the admin clicks Confirm.' },
    proposal: {
      kind: 'post_announcement',
      title: `Post announcement: ${title}`,
      changes,
      warnings: [],
      params: { values: { title, body, audience, college_id: collegeId, pinned, expires_at: expires, type: 'manual' } },
    },
  }
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

export async function runTool(ctx: AgentContext, name: string, rawArgs: unknown): Promise<ToolOutcome> {
  const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Json
  try {
    switch (name) {
      case 'get_event_schedule':
        return { result: await getEventSchedule(ctx, args) }
      case 'get_participation':
        return { result: await getParticipation(ctx, args) }
      case 'list_pending_colleges':
        return { result: await listPendingColleges(ctx, args) }
      case 'get_portal_windows':
        return { result: await getPortalWindows(ctx) }
      case 'find_college':
        return { result: await findCollege(ctx, args) }
      case 'get_dashboard_summary':
        return { result: await getDashboardSummary(ctx) }
      case 'list_announcements':
        return { result: await listAnnouncements(ctx, args) }
      case 'schedule_event':
        return await proposeScheduleEvent(ctx, args)
      case 'update_portal_window':
        return await proposeUpdatePortalWindow(ctx, args)
      case 'extend_college_deadline':
        return await proposeExtendDeadline(ctx, args)
      case 'post_announcement':
        return await proposeAnnouncement(ctx, args)
      default:
        return { result: { error: `Unknown tool "${name}".` } }
    }
  } catch (err) {
    console.error(`Agent tool ${name} failed`, err)
    return { result: { error: `The ${name} tool failed: ${err instanceof Error ? err.message : 'unknown error'}` } }
  }
}
