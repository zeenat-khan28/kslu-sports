import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Info, TriangleAlert } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { scoringReady } from '@/lib/fixtures/data'
import { newDrawCode } from '@/lib/fixtures/bracket'
import { KSLU_ATHLETICS_EVENTS, defaultsForEvent, subCompetitionProfile } from '@/lib/scoring'
import { loadScoringData, latestBySlot, activeBySlot, outcomesFrom, fixtureStates } from '@/lib/results/server'
import { rebuildBracket, isValidPointsSetting } from '@/lib/results/compute'
import DrawSetup from './DrawSetup'
import FixturesView from './FixturesView'
import ResultsPanel, { type Slot, type SlotRow } from './ResultsPanel'
import StandingsPanel from './StandingsPanel'

export const dynamic = 'force-dynamic'

export default async function EventResultsPage({ params }: { params: Promise<{ formatId: string }> }) {
  const { formatId } = await params
  const db = createAdminClient()
  if (!(await scoringReady(db))) notFound()
  if (!/^[0-9a-f-]{36}$/i.test(formatId)) notFound()

  const data = await loadScoringData(db, formatId)
  if (!data) notFound()
  const { detail } = data

  const fmt = detail.format.format
  const drawable = fmt === 'knockout' || fmt === 'league'
  const locked = detail.season.status === 'locked'
  const thirdPlaceSetting = detail.format.settings.third_place_match
  const eligible = detail.confirmed.filter((c) => !detail.sanctioned[c.id])
  const names = detail.collegeNames
  const rules = detail.rules
  const kind = rules?.profile.kind

  // ---------------- Score slots ----------------
  const latest = latestBySlot(data.scores)
  const active = activeBySlot(data.scores)
  // Engine summaries for ranked/Swiss events refer to colleges and athletes by id; show names.
  const personName = Object.fromEntries(data.players.map((p) => [p.id, p.name]))
  const humanize = (text?: string) => text?.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (id) => names[id] ?? personName[id] ?? 'Unknown')
  const toRow = (r: (typeof data.scores)[number] | undefined): SlotRow | null =>
    r
      ? {
          id: r.id,
          version: r.version,
          status: r.status,
          sheet: r.sheet,
          validation: r.validation,
          outcome: r.outcome ? { ...r.outcome, summary: humanize(r.outcome.summary) } : null,
          under_protest: r.under_protest,
          rejection_reason: r.rejection_reason,
          correction_reason: r.correction_reason,
          entered_by: r.entered_by,
        }
      : null

  let slots: Slot[] = []
  if (drawable) {
    const stale = new Set(rebuildBracket(fixtureStates(detail.fixtures), outcomesFrom(data.scores)).stale)
    slots = detail.fixtures
      .filter((f) => f.status !== 'bye' && f.published && (f.side_a_college_id && f.side_b_college_id ? true : latest.has(f.id)))
      .sort((a, b) => a.round_no - b.round_no || Number(a.is_third_place) - Number(b.is_third_place) || a.match_no - b.match_no)
      .map((f) => {
        const A = names[f.side_a_college_id ?? ''] ?? 'TBD'
        const B = names[f.side_b_college_id ?? ''] ?? 'TBD'
        return {
          key: f.id,
          title: `${f.is_third_place ? 'Third place' : `${f.round_name ?? `Round ${f.round_no}`} · Match ${f.match_no}`}: ${A} vs ${B}`,
          fixtureId: f.id,
          subEvent: null,
          sides: { A, B, Aid: f.side_a_college_id ?? '', Bid: f.side_b_college_id ?? '' },
          latest: toRow(latest.get(f.id)),
          active: toRow(active.get(f.id)),
          stale: stale.has(f.id),
          protests: data.protests
            .filter((p) => p.fixture_id === f.id)
            .map((p) => ({ id: p.id, college: names[p.filed_by_college_id] ?? '', filed_at: p.filed_at, receipt: p.fee_receipt_no, grounds: p.grounds, status: p.status, decision: p.decision, decided_by: p.decided_by })),
        }
      })
  } else {
    const subs: { sub: string; title: string; subtitle?: string }[] =
      kind === 'athletics'
        ? KSLU_ATHLETICS_EVENTS.map((e) => ({ sub: e.key, title: e.label }))
        : kind === 'cross_country'
          ? [{ sub: 'race', title: 'Race result (10 km)', subtitle: 'Team score: top 5 finishers, lowest total wins' }]
          : kind === 'yoga'
            ? [
                { sub: 'individual', title: 'Individual event' },
                { sub: 'team', title: 'Team event (3–5 per college)' },
              ]
            : kind === 'chess'
              ? [...latest.keys()]
                  .filter((k) => k.startsWith('sub:round-'))
                  .map((k) => Number(k.slice(10)))
                  .sort((a, b) => a - b)
                  .map((n) => ({ sub: `round-${n}`, title: `Round ${n}` }))
              : []
    const roundNo = (sub: string) => (sub.startsWith('round-') ? Number(sub.slice(6)) : 0)
    const usable = (k: string) => {
      const r = latest.get(k)
      return r && r.status !== 'rejected' && r.status !== 'superseded' ? ((r.sheet.pairings ?? []) as unknown[]) : []
    }
    slots = subs.map((s) => ({
      priorRounds: kind === 'chess' ? Array.from({ length: roundNo(s.sub) - 1 }, (_, i) => usable(`sub:round-${i + 1}`)) : undefined,
      key: `sub:${s.sub}`,
      title: s.title,
      subtitle: s.subtitle,
      fixtureId: null,
      subEvent: s.sub,
      latest: toRow(latest.get(`sub:${s.sub}`)),
      active: toRow(active.get(`sub:${s.sub}`)),
      protests: [],
    }))
  }
  const verifiedCount = [...latest.values()].filter((r) => r.status === 'verified').length
  const scoringOpen = !drawable || detail.fixtures.some((f) => f.published)

  // ---------------- Places & points ----------------
  const settings = rules?.settings
  const notes: string[] = []
  if (!settings?.points || !isValidPointsSetting(settings.points)) notes.push('Points for places are not set yet (pending KSLU).')
  else if (settings.earns_points === null) notes.push('Whether this event earns Master Chart points is pending KSLU.')
  else if (settings.earns_points === false) notes.push('This event does not earn Master Chart points.')
  if (data.protests.some((p) => p.status === 'pending')) notes.push('Points are on hold until the pending protest is decided.')
  if (slots.some((s) => s.stale)) notes.push('Some results no longer match the teams in that match. Revoke and re-enter them.')

  const baseProfile = detail.format.sub_competition ? subCompetitionProfile(detail.format.sub_competition) : defaultsForEvent(detail.event.code)?.profile
  const { data: fmtRow } = await db.from('event_formats').select('rule_overrides').eq('id', formatId).maybeSingle()
  const overridesJson = fmtRow?.rule_overrides && Object.keys(fmtRow.rule_overrides).length ? JSON.stringify(fmtRow.rule_overrides) : ''
  const participantColleges = detail.confirmed.map((c) => ({ id: c.id, name: c.name }))

  return (
    <div className="space-y-5 max-w-6xl">
      <div>
        <Link href="/admin/results" className="text-sm text-[var(--color-muted)] hover:text-[var(--color-kslu-saffron)] no-underline inline-flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> All events
        </Link>
        <h1 className="text-2xl font-bold text-[var(--color-text)] mt-1">{detail.event.name}</h1>
        <p className="text-sm text-[var(--color-muted)] mt-0.5">
          Season {detail.season.name}
          {locked && ' (locked)'} · {fmt === 'knockout' ? 'Knockout (KSLU §1.6)' : fmt === 'league' ? 'League (round robin)' : fmt === 'swiss' ? 'Swiss system' : 'Ranked results'} ·{' '}
          {detail.confirmed.length} confirmed college{detail.confirmed.length === 1 ? '' : 's'}
        </p>
      </div>

      {rules && rules.pending.length > 0 && (
        <div className="p-3 rounded border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 text-xs text-[var(--color-warning)]">
          <p className="font-semibold flex items-center gap-1.5">
            <TriangleAlert className="w-4 h-4" /> Waiting for KSLU confirmation (does not block fixtures or scoring)
          </p>
          <ul className="list-disc pl-6 mt-1 space-y-0.5">
            {rules.pending.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {!drawable && (
        <div className="p-4 rounded border border-[var(--color-border)] bg-[var(--color-surface)] text-sm flex gap-2">
          <Info className="w-5 h-5 text-[var(--color-kslu-maroon)] shrink-0" />
          <p>
            {fmt === 'swiss'
              ? 'KSLU chess uses the Swiss system with FIDE-approved software. Make the pairings there, then enter each round below. Standings use Buchholz Cut 1 → Sonneborn-Berger → Direct encounter.'
              : 'Ranked-results event: no matches are drawn. Enter places and marks below; athletes come from the colleges’ submitted eligibility proformas.'}
          </p>
        </div>
      )}

      {drawable && detail.fixtures.length === 0 && !locked && (
        <DrawSetup
          formatId={detail.format.id}
          format={fmt as 'knockout' | 'league'}
          eligible={eligible}
          sanctioned={detail.confirmed.filter((c) => detail.sanctioned[c.id]).map((c) => ({ ...c, reason: detail.sanctioned[c.id] }))}
          suggestedSeeds={detail.suggestedSeeds}
          previousSeason={detail.previousSeason}
          defaultThirdPlace={typeof thirdPlaceSetting === 'boolean' ? thirdPlaceSetting : true}
          thirdPlacePending={typeof thirdPlaceSetting !== 'boolean'}
          initialDrawCode={newDrawCode()}
        />
      )}

      {drawable && detail.fixtures.length > 0 && (
        <FixturesView
          formatId={detail.format.id}
          format={fmt as 'knockout' | 'league'}
          fixtures={detail.fixtures}
          names={names}
          canDelete={!detail.fixtures.some((f) => f.published) && !detail.hasScores && !locked}
          locked={locked}
          title={`${detail.event.name} · Season ${detail.season.name}`}
        />
      )}

      {rules && scoringOpen && (
        <ResultsPanel
          formatId={detail.format.id}
          profile={rules.profile}
          gender={rules.gender}
          knockout={fmt !== 'league'}
          slots={slots}
          people={data.players}
          colleges={participantColleges}
          locked={locked}
          verifiedCount={verifiedCount}
          canAddRound={kind === 'chess'}
        />
      )}
      {drawable && detail.fixtures.length > 0 && !scoringOpen && (
        <p className="text-sm text-[var(--color-muted)]">Publish the fixtures to start entering scores.</p>
      )}

      {rules && (
        <StandingsPanel
          formatId={detail.format.id}
          format={fmt}
          points={settings?.points && isValidPointsSetting(settings.points) ? settings.points : null}
          earnsPoints={settings?.earns_points ?? null}
          resultsFinal={detail.format.settings.results_final === true}
          ruleOverrides={overridesJson}
          defaultProfileJson={JSON.stringify(rules.profile, null, 2)}
          standings={data.standings.map((s) => ({ ...s, college: names[s.college_id] ?? 'Unknown' }))}
          awarded={data.points.filter((p) => p.source === 'auto').map((p) => ({ college: names[p.college_id] ?? 'Unknown', points: p.points, place: p.place }))}
          colleges={participantColleges}
          locked={locked}
          notes={notes}
        />
      )}
      {!baseProfile && <p className="text-xs text-[var(--color-danger)]">No KSLU rule profile exists for event code {detail.event.code}.</p>}
    </div>
  )
}
