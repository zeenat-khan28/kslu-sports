/**
 * DEMO DATA for presenting the portal (scores, fixtures, points, Master Chart, AI assistant).
 *
 *   npx tsx scripts/demo-seed.ts           → load the demo data
 *   npx tsx scripts/demo-seed.ts --reset   → remove ALL demo data and restore event settings
 *
 * Everything is clearly marked: 8 colleges with codes DEMO01–DEMO08 named "Demo Law College, …",
 * draws with codes "DEMO-…", and a "2024-25" demo season (only if that season did not exist).
 * Real colleges and their data are never touched. Event settings changed for the demo
 * (points for places) are backed up and restored by --reset.
 *
 * It uses the portal's own rules engine and recalculation code, so the data is exactly what the
 * app would produce. Scenario: see docs/DEMO_GUIDE.md.
 */
import * as nodeModule from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import dotenv from 'dotenv'

/* eslint-disable @typescript-eslint/no-explicit-any */

// The app's server modules start with `import 'server-only'` (resolved by Next.js); stub it here.
// registerHooks exists in Node 22.15+ (the installed @types/node is older).
;(nodeModule as any).registerHooks({
  resolve(specifier: string, context: unknown, nextResolve: (s: string, c: unknown) => unknown) {
    if (specifier === 'server-only') return { url: pathToFileURL(path.join(__dirname, 'server-only-stub.mjs')).href, format: 'module', shortCircuit: true }
    return nextResolve(specifier, context)
  },
})
dotenv.config({ path: '.env.local', quiet: true })

const COLLEGES: [code: string, name: string, region: string][] = [
  ['DEMO01', 'Demo Law College, Hubballi', 'Hubballi'],
  ['DEMO02', 'Demo Law College, Dharwad', 'Hubballi'],
  ['DEMO03', 'Demo Law College, Mangaluru', 'Mangalore'],
  ['DEMO04', 'Demo Law College, Mysuru', 'Mysore'],
  ['DEMO05', 'Demo Law College, Belagavi', 'Hubballi'],
  ['DEMO06', 'Demo Law College, Kalaburagi', 'Kalburgi'],
  ['DEMO07', 'Demo Law College, Bengaluru North', 'Bangalore North'],
  ['DEMO08', 'Demo Law College, Bengaluru South', 'Bangalore South'],
]
const MAIN = COLLEGES.slice(0, 7).map((c) => c[0]) // DEMO08 is debarred (sanctions demo)
const EVENTS = ['VOLLEYBALL-M', 'KABADDI-M', 'FOOTBALL-M', 'BASKETBALL-M', 'CRICKET-M', 'CHESS-M', 'CC-M', 'ATH-INT-M']
const DEMO_POINTS = { first: 25, second: 15, third: 10, fourth: 5, participation: 0 }
const PREV_SEASON = '2024-25'
const BACKUP_KEY = 'demo_seed_backup'

const log = (...a: unknown[]) => console.log(...a)
function must(res: { data: any; error: { message: string } | null }, what: string): any {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data
}

async function main() {
  const { createAdminClient } = await import('../src/lib/supabase/admin')
  const db = createAdminClient()
  if (process.argv.includes('--reset')) return reset(db)
  return seed(db)
}

// ---------------------------------------------------------------------------
// SEED
// ---------------------------------------------------------------------------

async function seed(db: any) {
  const S = await import('../src/lib/scoring')
  const B = await import('../src/lib/fixtures/bracket')
  const R = await import('../src/lib/results/server')
  const D = await import('../src/lib/fixtures/data')

  const existing = must(await db.from('colleges').select('id').like('code', 'DEMO%'), 'check demo colleges')
  if (existing.length) throw new Error('Demo data is already loaded. Run with --reset first to reload it.')
  if (!(await D.scoringReady(db))) throw new Error('Run supabase/migrations/0003_scoring.sql first.')
  const season = await D.currentSeason(db)
  if (!season || season.status === 'locked') throw new Error('Need an active (unlocked) season.')
  const admin = must(await db.from('admins').select('id').eq('is_active', true).order('role', { ascending: false }).limit(1), 'admin')[0]
  if (!admin) throw new Error('No active admin found.')
  log(`Season ${season.name}; seeding demo data…`)

  const backup: any = { formats: {}, created_prev_season: null }
  const saveBackup = async () => {
    must(await db.from('app_settings').upsert({ key: BACKUP_KEY, value: backup }), 'backup')
  }
  await saveBackup()

  // 1. Colleges + window extensions (the confirmation windows closed in October)
  const rows = must(
    // Fixed ids → the same draws and results every time the demo is loaded.
    await db.from('colleges').insert(COLLEGES.map(([code, name, region], i) => ({ id: `de000000-0000-4000-8000-0000000000${String(i + 1).padStart(2, '0')}`, code, name, region, is_active: true, status: 'active' }))).select('id, code'),
    'insert colleges',
  )
  const id: Record<string, string> = Object.fromEntries(rows.map((r: any) => [r.code, r.id]))
  const codeOf: Record<string, string> = Object.fromEntries(rows.map((r: any) => [r.id, r.code]))
  const until = new Date(Date.now() + 60 * 864e5).toISOString()
  must(
    await db.from('college_window_extensions').insert(
      rows.flatMap((r: any) => ['initial', 'detailed'].map((phase) => ({ college_id: r.id, phase, extended_until: until, reason: 'Demo data', granted_by: admin.id }))),
    ),
    'extensions',
  )
  log(`  ✓ ${rows.length} demo colleges (DEMO01–DEMO08) with window extensions`)

  // 2. Initial confirmations (submitted)
  const ev = must(await db.from('sport_events').select('id, code').in('code', EVENTS), 'events')
  const evId: Record<string, string> = Object.fromEntries(ev.map((e: any) => [e.code, e.id]))
  for (const code of EVENTS) if (!evId[code]) throw new Error(`Event ${code} not found.`)
  for (const [code] of COLLEGES) {
    const yes = code === 'DEMO08' ? ['VOLLEYBALL-M'] : EVENTS
    must(
      await db.from('initial_responses').upsert(
        EVENTS.map((e) => ({ college_id: id[code], sport_event_id: evId[e], participating: yes.includes(e), submitted_at: new Date().toISOString() })),
        { onConflict: 'college_id,sport_event_id' },
      ),
      `responses ${code}`,
    )
    must(
      await db.from('initial_submissions').insert({
        college_id: id[code],
        version: 1,
        submitted_by_email: `${code.toLowerCase()}@demo.invalid`,
        snapshot: Object.fromEntries(EVENTS.map((e) => [evId[e], yes.includes(e)])),
      }),
      `submission ${code}`,
    )
  }
  log('  ✓ initial confirmations submitted (7 colleges × 8 events; DEMO08 volleyball only)')

  // 3. Eligibility proformas (athletes for cross country and athletics)
  const athletes: Record<string, { id: string; college: string; name: string }[]> = { 'CC-M': [], 'ATH-INT-M': [] }
  for (const code of MAIN) {
    for (const [e, n] of [['CC-M', 5], ['ATH-INT-M', 3]] as const) {
      const form = must(
        await db
          .from('detailed_forms')
          .insert({
            college_id: id[code],
            sport_event_id: evId[e],
            reference_no: `DEMO-${code}-${e}`,
            status: 'submitted',
            pe_director_name: 'Demo PE Director',
            director_name: 'Demo Principal',
            form_date: '2026-11-20',
            certified: true,
            submitted_at: new Date().toISOString(),
          })
          .select('id')
          .single(),
        `form ${code} ${e}`,
      )
      const players = Array.from({ length: n }, (_, i) => ({
        detailed_form_id: form.id,
        serial_no: i + 1,
        full_name: `Demo Athlete ${code.slice(4)}-${e === 'CC-M' ? 'R' : 'S'}${i + 1}`,
        father_name: 'Demo Parent',
        date_of_birth: '2004-01-15',
        qualifying_exam_name: 'PUC',
        qualifying_exam_date_year: '2022',
        hall_ticket_or_fees_receipt_no: `DEMO-HT-${code}-${i + 1}`,
        present_class: 'II Year',
        present_course: 'BA LLB',
        course_duration: '5 years',
        first_admission_law_university: '2023-08-01',
        first_admission_present_course: '2023-08-01',
      }))
      const inserted = must(await db.from('detailed_players').insert(players).select('id, full_name'), `players ${code}`)
      for (const p of inserted) athletes[e].push({ id: p.id, college: id[code], name: p.full_name })
    }
  }
  log('  ✓ submitted eligibility proformas: 5 cross-country runners + 3 sprinters per college')

  // 4. Sanction (KSLU §1.7) → DEMO08 blocked from draws
  const today = new Date().toISOString().slice(0, 10)
  const nextYear = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10)
  must(
    await db.from('sanctions').insert({ college_id: id.DEMO08, reason: 'Fielded a non-bona fide student (demo)', from_date: today, to_date: nextYear, decided_by: 'Competent Authority (demo)', created_by: admin.id }),
    'sanction',
  )
  log('  ✓ DEMO08 debarred for one year (shows as blocked in the volleyball draw)')

  // 5. Previous season with final places → seeds for this year's draws
  const prevExists = must(await db.from('seasons').select('id').eq('name', PREV_SEASON), 'prev season')
  if (!prevExists.length && PREV_SEASON < season.name) {
    const prev = must(await db.from('seasons').insert({ name: PREV_SEASON, status: 'active' }).select('id').single(), 'prev season insert')
    backup.created_prev_season = prev.id
    await saveBackup()
    const prevPlaces: Record<string, string[]> = { 'VOLLEYBALL-M': ['DEMO03', 'DEMO01', 'DEMO05', 'DEMO02'], 'KABADDI-M': ['DEMO02', 'DEMO04', 'DEMO01', 'DEMO06'] }
    for (const [e, places] of Object.entries(prevPlaces)) {
      const kind = e.startsWith('VOLLEYBALL') ? 'volleyball' : 'kabaddi'
      const f = must(await db.from('event_formats').insert({ season_id: prev.id, sport_event_id: evId[e], sport_kind: kind, format: 'knockout' }).select('id').single(), 'prev format')
      must(await db.from('event_standings').insert(places.map((c, i) => ({ event_format_id: f.id, college_id: id[c], place: i + 1, source: 'auto', published: true }))), 'prev standings')
    }
    must(await db.from('seasons').update({ status: 'locked', locked_at: new Date().toISOString() }).eq('id', prev.id), 'lock prev')
    log(`  ✓ season ${PREV_SEASON} (locked) with last year's 1st–4th for Volleyball & Kabaddi → used as seeds`)
  } else {
    log(`  • season ${PREV_SEASON} already exists or is not before ${season.name}: no seeding history added`)
  }

  // 6. Event settings for the demo (backed up for --reset)
  const formats = must(
    await db.from('event_formats').select('id, settings, rule_overrides, sport_event_id').eq('season_id', season.id).is('sub_competition', null).in('sport_event_id', Object.values(evId)),
    'formats',
  )
  const fmtId: Record<string, string> = {}
  for (const f of formats) {
    const code = ev.find((e: any) => e.id === f.sport_event_id).code
    fmtId[code] = f.id
    backup.formats[f.id] = { settings: f.settings, rule_overrides: f.rule_overrides }
  }
  await saveBackup()
  for (const code of EVENTS) {
    const settings: any = { ...(backup.formats[fmtId[code]].settings ?? {}), points: DEMO_POINTS }
    if (['VOLLEYBALL-M', 'KABADDI-M', 'FOOTBALL-M', 'BASKETBALL-M', 'CRICKET-M'].includes(code)) settings.third_place_match = true
    if (code === 'CC-M') settings.results_final = true
    must(await db.from('event_formats').update({ settings }).eq('id', fmtId[code]), `settings ${code}`)
  }
  log('  ✓ demo points 25 / 15 / 10 / 5 set for the 8 demo events (restored by --reset)')

  // 7. Draws (same logic as the "Make draw" screen)
  const strength = (collegeId: string | null) => (collegeId ? MAIN.indexOf(codeOf[collegeId]) : 99)
  async function makeDraw(code: string, seeds: string[], startDay: string) {
    const entrants = MAIN.map((c) => ({ id: id[c], name: c }))
    const draw = B.makeKnockoutDraw({ entrants, seeds: seeds.map((c) => id[c]), drawCode: `DEMO-${code}`, thirdPlace: true })
    if (draw.errors.length) throw new Error(draw.errors.join(' '))
    const { randomUUID } = await import('node:crypto')
    const key = new Map(draw.fixtures.map((f) => [f.key, randomUUID()]))
    const base = Date.parse(`${startDay}T09:00:00+05:30`)
    must(
      await db.from('fixtures').insert(
        draw.fixtures.map((f) => ({
          id: key.get(f.key),
          season_id: season!.id,
          event_format_id: fmtId[code],
          round_no: f.round_no,
          round_name: f.round_name,
          match_no: f.match_no,
          side_a_college_id: f.side_a,
          side_b_college_id: f.side_b,
          seed_a: f.seed_a,
          seed_b: f.seed_b,
          status: f.status,
          winner_side: f.winner_side,
          next_fixture_id: f.next_key ? key.get(f.next_key) : null,
          next_slot: f.next_slot,
          loser_next_fixture_id: f.loser_next_key ? key.get(f.loser_next_key) : null,
          loser_next_slot: f.loser_next_slot,
          is_third_place: f.is_third_place,
          published: true,
          scheduled_at: new Date(base + (f.round_no - 1) * 864e5 + (f.match_no - 1) * 2 * 36e5).toISOString(),
          venue: 'Demo Sports Ground, Hubballi',
          draw_seed: `DEMO-${code}`,
          created_by: admin.id,
        })),
      ),
      `fixtures ${code}`,
    )
    must(
      await db.from('audit_log').insert({ actor_type: 'system', action: 'fixtures.draw_created', entity: 'event_formats', entity_id: fmtId[code], after: { draw_code: `DEMO-${code}`, demo: true } }),
      'audit',
    )
  }
  await makeDraw('KABADDI-M', ['DEMO02', 'DEMO04', 'DEMO01', 'DEMO06'], '2026-12-08')
  await makeDraw('FOOTBALL-M', [], '2026-12-02')
  await makeDraw('BASKETBALL-M', [], '2026-12-03')
  await makeDraw('CRICKET-M', [], '2026-12-15')
  log('  ✓ published draws: Kabaddi (seeded from last year), Football, Basketball, Cricket. Volleyball left for the live draw')

  // 8. Scores, played round by round through the real recalculation
  const swap = (p: [number, number]): [number, number] => [p[1], p[0]]
  type Plan = { sheet: any; status: 'verified' | 'published' | 'submitted' } | null
  async function play(code: string, plan: (f: any, winner: 'A' | 'B') => Plan, upsets: Set<string> = new Set()) {
    const formatId = fmtId[code]
    for (let guard = 0; guard < 10; guard++) {
      const data = (await R.loadScoringData(db, formatId))!
      const rules = data.detail.rules!
      const latest = R.latestBySlot(data.scores)
      const playable = data.detail.fixtures.filter((f) => f.status !== 'bye' && f.side_a_college_id && f.side_b_college_id && !latest.has(f.id))
      let inserted = 0
      for (const f of playable) {
        const tag = f.is_third_place ? 'third' : `R${f.round_no}-M${f.match_no}`
        let winner: 'A' | 'B' = strength(f.side_a_college_id) <= strength(f.side_b_college_id) ? 'A' : 'B'
        if (upsets.has(tag)) winner = winner === 'A' ? 'B' : 'A'
        const p = plan({ ...f, tag }, winner)
        if (!p) continue
        const v = S.validateScore(rules.profile, p.sheet, { knockout: true, labels: { A: codeOf[f.side_a_college_id!], B: codeOf[f.side_b_college_id!] } })
        if (!v.ok) throw new Error(`${code} ${tag}: ${v.errors.map((e) => e.message).join(' ')}`)
        const now = new Date().toISOString()
        must(
          await db.from('match_scores').insert({
            event_format_id: formatId,
            fixture_id: f.id,
            version: 1,
            status: p.status,
            sheet: p.sheet,
            rule_profile: rules.profile,
            validation: { errors: v.errors, warnings: v.warnings },
            outcome: { ...v.outcome, sides: { A: f.side_a_college_id, B: f.side_b_college_id } },
            entered_by: admin.id,
            submitted_at: now,
            verified_by: p.status === 'submitted' ? null : admin.id,
            verified_at: p.status === 'submitted' ? null : now,
            published_at: p.status === 'published' ? now : null,
          }),
          `score ${code} ${tag}`,
        )
        inserted++
      }
      await R.recomputeEvent(db, formatId)
      if (!inserted) break
    }
  }

  // Football: complete, with an extra-time win and a penalty shoot-out
  await play('FOOTBALL-M', (f, w) => {
    let s: any
    if (f.tag === 'R2-M1') s = { half_time: [0, 0], full_time: [1, 1], extra_time: [2, 1] }
    else if (f.tag === 'R3-M1') s = { half_time: [0, 1], full_time: [1, 1], extra_time: [1, 1], penalties: [4, 3] }
    else s = { half_time: [1, 0], full_time: [2 + (f.match_no % 2), 1] }
    if (w === 'B') for (const k of ['half_time', 'full_time', 'extra_time', 'penalties']) if (s[k]) s[k] = swap(s[k])
    return { sheet: s, status: 'published' }
  }, new Set(['R3-M1']))
  log('  ✓ Football: complete (extra-time win, final decided on penalties 4–3, an upset in the final)')

  // Basketball: complete, the final goes to overtime
  await play('BASKETBALL-M', (f, w) => {
    let s: any =
      f.tag === 'R3-M1'
        ? { periods: [[12, 12], [14, 14], [13, 13], [11, 11]], overtimes: [[8, 5]] }
        : { periods: [[14, 12], [13, 13], [15, 12], [12, 10 + (f.match_no % 3)]] }
    if (w === 'B') s = { periods: s.periods.map(swap), overtimes: s.overtimes?.map(swap) }
    if (!s.overtimes) delete s.overtimes
    return { sheet: s, status: 'published' }
  })
  log('  ✓ Basketball: complete (final won after overtime)')

  // Kabaddi: quarter-finals done, one semi verified, the other waiting for verification
  await play('KABADDI-M', (f, w) => {
    if (f.round_no >= 3) return null // final + third place: played live in the demo
    if (f.round_no === 2 && f.match_no === 2) {
      const s = { half_time: [14, 11], full_time: [29, 26] } as any
      if (w === 'B') { s.half_time = swap(s.half_time); s.full_time = swap(s.full_time) }
      return { sheet: s, status: 'submitted' }
    }
    const a = 30 + f.match_no
    const b = 22 + f.match_no
    const s: any = {
      half_time: [Math.floor(a / 2), Math.floor(b / 2)],
      full_time: [a, b],
      breakdown: { A: { raid: a - 10, bonus: 2, tackle: 4, super_tackle: 2, all_out: 2, technical: 0 }, B: { raid: b - 8, bonus: 2, tackle: 4, super_tackle: 0, all_out: 2, technical: 0 } },
    }
    if (w === 'B') { s.half_time = swap(s.half_time); s.full_time = swap(s.full_time); s.breakdown = { A: s.breakdown.B, B: s.breakdown.A } }
    return { sheet: s, status: f.round_no === 1 ? 'published' : 'verified' }
  })
  // A pending protest on one quarter-final (KSLU §1.5)
  const kab = (await R.loadScoringData(db, fmtId['KABADDI-M']))!
  const qf = kab.detail.fixtures.find((f) => f.round_no === 1 && f.match_no === 3 && f.status !== 'bye') ?? kab.detail.fixtures.find((f) => f.round_no === 1 && f.status === 'completed')!
  const loser = qf.winner_side === 'A' ? qf.side_b_college_id : qf.side_a_college_id
  const ended = Date.parse('2026-12-08T13:00:00+05:30')
  must(
    await db.from('protests').insert({
      fixture_id: qf.id,
      filed_by_college_id: loser,
      match_ended_at: new Date(ended).toISOString(),
      filed_at: new Date(ended + 20 * 60e3).toISOString(),
      fee_receipt_no: 'DEMO-RCPT-001',
      grounds: 'Raider stepped out of the boundary before the touch was counted (demo).',
      created_by: admin.id,
    }),
    'protest',
  )
  must(await db.from('match_scores').update({ under_protest: true }).eq('fixture_id', qf.id), 'under protest')
  await R.recomputeEvent(db, fmtId['KABADDI-M'])
  log('  ✓ Kabaddi: quarter-finals published, semi-final 1 verified, semi-final 2 awaiting verification, a pending protest')

  // Chess (Swiss, team of 4 boards): rounds 1–2 verified; round 3 + "results final" done live
  const chessRules = (S.resolveEventRules({ code: 'CHESS-M' })!.profile as any).rules
  const T = (c: string) => id[c]
  const boards = (...r: string[]) => r.map((result) => ({ result }))
  const rounds = [
    [
      { white: T('DEMO01'), black: T('DEMO05'), boards: boards('1-0', '1-0', '½-½', '0-1') },
      { white: T('DEMO02'), black: T('DEMO06'), boards: boards('1-0', '½-½', '½-½', '1-0') },
      { white: T('DEMO03'), black: T('DEMO07'), boards: boards('0-1', '½-½', '1-0', '0-1') },
      { white: T('DEMO04'), black: null },
    ],
    [
      { white: T('DEMO01'), black: T('DEMO02'), boards: boards('½-½', '1-0', '½-½', '½-½') },
      { white: T('DEMO04'), black: T('DEMO07'), boards: boards('1-0', '0-1', '1-0', '½-½') },
      { white: T('DEMO06'), black: T('DEMO03'), boards: boards('½-½', '½-½', '0-1', '1-0') },
      { white: T('DEMO05'), black: null },
    ],
  ]
  const chessData = (await R.loadScoringData(db, fmtId['CHESS-M']))!
  for (let r = 0; r < rounds.length; r++) {
    const v = S.validateChessEvent({ entrants: chessData.detail.confirmed.map((c) => c.id), rounds: rounds.slice(0, r + 1).map((p) => ({ pairings: p as any })) }, chessRules)
    if (!v.ok) throw new Error(`Chess round ${r + 1}: ${v.errors.map((e) => e.message).join(' ')}`)
    must(
      await db.from('match_scores').insert({
        event_format_id: fmtId['CHESS-M'],
        sub_event: `round-${r + 1}`,
        version: 1,
        status: 'verified',
        sheet: { pairings: rounds[r] },
        rule_profile: chessData.detail.rules!.profile,
        validation: { errors: [], warnings: v.warnings },
        outcome: v.outcome,
        entered_by: admin.id,
        verified_by: admin.id,
        verified_at: new Date().toISOString(),
      }),
      `chess round ${r + 1}`,
    )
  }
  log('  ✓ Chess: Swiss rounds 1–2 verified (round 3 left for the live demo)')

  // Cross country 10 km: race verified, team ranking from the top 5 (DEMO07 has only 4 finishers)
  const order = ['DEMO03', 'DEMO01', 'DEMO05', 'DEMO02', 'DEMO04', 'DEMO06', 'DEMO07']
  const runners = order.flatMap((c, ci) => athletes['CC-M'].filter((a) => a.college === id[c]).map((a, k) => ({ a, rank: k * 7 + ci })))
  runners.sort((x, y) => x.rank - y.rank)
  const ccResults = runners.map(({ a }, i) =>
    codeOf[a.college] === 'DEMO07' && a.name.endsWith('R5')
      ? { athlete: a.id, college: a.college, place: null, mark: null, status: 'DNF' }
      : { athlete: a.id, college: a.college, place: 0, mark: 1950 + i * 11 },
  )
  let p = 0
  for (const r of ccResults) if (!r.status) r.place = ++p
  await rankedResult('CC-M', 'race', { results: ccResults }, athletes['CC-M'])
  // Athletics 100 m (inter-zonal): verified; places for the Master Chart are set by hand in the demo
  const sprint = MAIN.map((c) => athletes['ATH-INT-M'].find((a) => a.college === id[c])!).map((a, i) => ({ athlete: a.id, college: a.college, place: i + 1, mark: Number((10.92 + i * 0.13).toFixed(2)) }))
  await rankedResult('ATH-INT-M', '100m', { event: '100m', results: sprint }, athletes['ATH-INT-M'])
  log('  ✓ Cross country 10 km race (team scoring) and Athletics 100 m verified')

  async function rankedResult(code: string, sub: string, sheet: any, people: { id: string; college: string }[]) {
    const data = (await R.loadScoringData(db, fmtId[code]))!
    const eligible: Record<string, string[]> = {}
    for (const a of people) (eligible[a.college] ??= []).push(a.id)
    const v = S.validateScore(data.detail.rules!.profile, sheet, { athletics: { gender: 'Men', eligible } })
    if (!v.ok) throw new Error(`${code}: ${v.errors.map((e) => e.message).join(' ')}`)
    must(
      await db.from('match_scores').insert({
        event_format_id: fmtId[code],
        sub_event: sub,
        version: 1,
        status: 'published',
        sheet,
        rule_profile: data.detail.rules!.profile,
        validation: { errors: [], warnings: v.warnings },
        outcome: v.outcome,
        entered_by: admin.id,
        verified_by: admin.id,
        verified_at: new Date().toISOString(),
        published_at: new Date().toISOString(),
      }),
      `${code} result`,
    )
    await R.recomputeEvent(db, fmtId[code])
  }

  // 9. A penalty in the Master Chart
  must(
    await db.from('point_entries').insert({ season_id: season.id, event_format_id: fmtId['FOOTBALL-M'], college_id: id.DEMO06, points: -10, source: 'penalty', reason: 'Walkover by choice in a league match (demo)', created_by: admin.id }),
    'penalty',
  )
  must(await db.from('event_standings').update({ published: true }).in('event_format_id', [fmtId['FOOTBALL-M'], fmtId['BASKETBALL-M'], fmtId['CC-M']]), 'publish standings')
  log('  ✓ −10 penalty for DEMO06')

  // Summary
  const totals = must(await db.from('college_totals').select('college_id, total, rank').eq('season_id', season.id).order('rank'), 'totals')
  log('\nMaster Chart (demo colleges):')
  for (const t of totals) if (codeOf[t.college_id]) log(`  #${t.rank}  ${codeOf[t.college_id]}  ${Number(t.total)} pts`)
  log('\nDone. Follow docs/DEMO_GUIDE.md. Remove everything with: npx tsx scripts/demo-seed.ts --reset')
}

// ---------------------------------------------------------------------------
// RESET
// ---------------------------------------------------------------------------

async function reset(db: any) {
  const R = await import('../src/lib/results/server')
  const demo = must(await db.from('colleges').select('id, code').like('code', 'DEMO%'), 'demo colleges')
  const ids = demo.map((c: any) => c.id)
  const backupRow = must(await db.from('app_settings').select('value').eq('key', BACKUP_KEY).maybeSingle(), 'backup')
  const backup = backupRow?.value ?? { formats: {}, created_prev_season: null }
  if (!ids.length && !backupRow) return log('No demo data found.')

  const locked = must(await db.from('seasons').select('id, name').eq('status', 'locked'), 'seasons')
  const blocking = locked.filter((s: any) => s.id !== backup.created_prev_season)
  if (blocking.length) throw new Error(`Season ${blocking.map((s: any) => s.name).join(', ')} is locked. Unlock it on the Master Chart page, then run --reset again.`)

  // Fixtures from demo draws (their scores and protests are deleted with them)
  must(await db.from('fixtures').delete().like('draw_seed', 'DEMO-%'), 'fixtures')
  // Chess / athletics / cross-country sheets that mention demo colleges or athletes
  if (ids.length) {
    const sheets = must(await db.from('match_scores').select('id, sheet').is('fixture_id', null), 'sheets')
    const players = must(await db.from('detailed_forms').select('detailed_players(id)').in('college_id', ids), 'players').flatMap((f: any) => (f.detailed_players ?? []).map((p: any) => p.id))
    const needles = [...ids, ...players]
    const doomed = sheets.filter((s: any) => {
      const txt = JSON.stringify(s.sheet)
      return needles.some((n: string) => txt.includes(n))
    })
    if (doomed.length) must(await db.from('match_scores').delete().in('id', doomed.map((s: any) => s.id)), 'ranked sheets')
  }
  // Demo previous season (created by the seed only)
  if (backup.created_prev_season) {
    must(await db.from('seasons').update({ status: 'active' }).eq('id', backup.created_prev_season), 'unlock prev')
    must(await db.from('seasons').delete().eq('id', backup.created_prev_season), 'delete prev')
  }
  // Colleges (cascades: confirmations, proformas, players, extensions, sanctions, standings, points, protests)
  if (ids.length) must(await db.from('colleges').delete().in('id', ids), 'colleges')
  // Restore event settings
  for (const [fid, v] of Object.entries<any>(backup.formats ?? {})) {
    must(await db.from('event_formats').update({ settings: v.settings ?? {}, rule_overrides: v.rule_overrides ?? {} }).eq('id', fid), 'restore settings')
    await R.recomputeEvent(db, fid)
  }
  must(await db.from('app_settings').delete().eq('key', BACKUP_KEY), 'backup delete')
  log(`Removed demo data (${ids.length} colleges) and restored ${Object.keys(backup.formats ?? {}).length} event settings.`)
}

main().catch((e) => {
  console.error('\n✗', e instanceof Error ? e.message : e)
  process.exit(1)
})
