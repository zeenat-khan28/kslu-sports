import Link from 'next/link'
import { ArrowLeft, TriangleAlert } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { currentSeason, listEventFormats, scoringReady } from '@/lib/fixtures/data'
import { denseRank } from '@/lib/results/compute'
import { requireAdmin } from '@/lib/agent/auth'
import MasterChartClient from './MasterChartClient'

export const dynamic = 'force-dynamic'

export default async function MasterChartPage() {
  const db = createAdminClient()
  if (!(await scoringReady(db))) {
    return (
      <div className="p-4 rounded border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 text-sm text-[var(--color-warning)] flex gap-2 max-w-3xl">
        <TriangleAlert className="w-5 h-5 shrink-0" /> Run <code>supabase/migrations/0003_scoring.sql</code> in the Supabase SQL Editor first.
      </div>
    )
  }
  const season = await currentSeason(db)
  if (!season) return <p className="text-sm">No season found.</p>
  const admin = await requireAdmin()

  const [events, entriesRes, collegesRes] = await Promise.all([
    listEventFormats(db, season.id),
    db.from('point_entries').select('id, event_format_id, college_id, points, place, source, reason, created_at').eq('season_id', season.id).is('superseded_at', null),
    db.from('colleges').select('id, name, code, is_active').order('name'),
  ])
  const entries = (entriesRes.data ?? []).map((e) => ({ ...e, points: Number(e.points) }))
  const colleges = collegesRes.data ?? []
  const nameOf = Object.fromEntries(colleges.map((c) => [c.id, c.name]))
  const codeOf = Object.fromEntries(colleges.map((c) => [c.id, c.code]))

  // Columns: events that have any points, in sport order.
  const eventCols = events.filter((e) => entries.some((p) => p.event_format_id === e.id)).map((e) => ({ id: e.id, name: e.name }))

  // Totals are computed from the ledger, never typed (dense rank, like the official chart).
  const byCollege = new Map<string, { cells: Record<string, number>; adjust: number; total: number }>()
  for (const p of entries) {
    const row = byCollege.get(p.college_id) ?? { cells: {}, adjust: 0, total: 0 }
    if (p.source === 'auto' && p.event_format_id) row.cells[p.event_format_id] = (row.cells[p.event_format_id] ?? 0) + p.points
    else row.adjust += p.points
    row.total += p.points
    byCollege.set(p.college_id, row)
  }
  const ranked = denseRank([...byCollege.entries()].map(([id, r]) => ({ id, name: nameOf[id] ?? 'Unknown', code: codeOf[id] ?? null, ...r })))

  const adjustments = entries
    .filter((p) => p.source !== 'auto')
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .map((p) => ({ id: p.id, college: nameOf[p.college_id] ?? 'Unknown', event: events.find((e) => e.id === p.event_format_id)?.name ?? 'General', points: p.points, source: p.source, reason: p.reason }))

  const pendingPoints = events.filter((e) => e.pending > 0).length

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/results" className="text-sm text-[var(--color-muted)] hover:text-[var(--color-kslu-saffron)] no-underline inline-flex items-center gap-1 print:hidden">
          <ArrowLeft className="w-4 h-4" /> Scores &amp; Results
        </Link>
        <h1 className="text-2xl font-bold text-[var(--color-text)] mt-1">Sports Point System: Master Chart {season.name}</h1>
        <p className="text-sm text-[var(--color-muted)] print:hidden">
          Totals and ranks are calculated from the points ledger (equal totals share a rank).
          {season.status === 'locked' && ' This season is locked.'}
        </p>
      </div>
      {pendingPoints > 0 && (
        <div className="p-3 rounded border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 text-xs text-[var(--color-warning)] print:hidden">
          {pendingPoints} event(s) still have KSLU decisions pending (usually the points for places). Those events show no points until they are set in each event&apos;s settings.
        </div>
      )}
      <MasterChartClient
        season={season}
        isSuperAdmin={admin?.role === 'super_admin'}
        eventCols={eventCols}
        rows={ranked.map((r) => ({ id: r.id, name: r.name, code: r.code, cells: r.cells, adjust: r.adjust, total: r.total, rank: r.rank }))}
        adjustments={adjustments}
        colleges={colleges.filter((c) => c.is_active !== false).map((c) => ({ id: c.id, name: c.name }))}
        events={events.map((e) => ({ id: e.id, name: e.name }))}
      />
    </div>
  )
}
