import Link from 'next/link'
import { Trophy, TriangleAlert, ChevronRight, CheckCircle2, Clock } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { currentSeason, listEventFormats, scoringReady, type EventFormatSummary } from '@/lib/fixtures/data'

export const dynamic = 'force-dynamic'

const FORMAT_LABEL: Record<string, string> = {
  knockout: 'Knockout',
  league: 'League',
  league_knockout: 'League + Knockout',
  swiss: 'Swiss (chess)',
  ranked: 'Ranked results',
}

export default async function ResultsPage() {
  const db = createAdminClient()

  if (!(await scoringReady(db))) {
    return (
      <div className="max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">Scores &amp; Results</h1>
        <div className="p-4 rounded border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 text-sm text-[var(--color-warning)] flex gap-2">
          <TriangleAlert className="w-5 h-5 shrink-0" />
          <div>
            <p className="font-semibold">Database setup needed</p>
            <p className="mt-1">
              The scoring tables are not in the database yet. Open the Supabase dashboard → SQL Editor, paste the contents of{' '}
              <code>supabase/migrations/0003_scoring.sql</code> and click Run. Then reload this page.
            </p>
          </div>
        </div>
      </div>
    )
  }

  const season = await currentSeason(db)
  const events = season ? await listEventFormats(db, season.id) : []

  // Group by sport for display.
  const groups = new Map<string, typeof events>()
  for (const e of events) groups.set(e.sport, [...(groups.get(e.sport) ?? []), e])

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text)] flex items-center gap-2">
            <Trophy className="w-6 h-6 text-[var(--color-kslu-gold)]" /> Scores &amp; Results
          </h1>
          <p className="text-[var(--color-muted)] mt-1 text-sm">
            Season <strong>{season?.name ?? '—'}</strong>
            {season?.status === 'locked' && ' (locked)'} · Make draws following KSLU rules (seeding, byes, draw of lots), publish fixtures and
            record results.
          </p>
        </div>
        <Link href="/admin/results/master-chart" className="shrink-0 px-3 py-2 rounded bg-[var(--color-kslu-maroon)] text-white text-sm no-underline hover:bg-[var(--color-kslu-maroon-dark)]">
          Master Chart &amp; points
        </Link>
      </div>

      {!season && <p className="text-sm text-[var(--color-muted)]">No season found. Re-run the scoring migration to create the current season.</p>}

      <div className="bg-[var(--color-surface)] rounded-lg border border-[var(--color-border)] shadow-sm overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-gray-100 border-b border-[var(--color-border)] text-[var(--color-text)]">
              <th className="p-3 font-bold">Event</th>
              <th className="p-3 font-bold">Format</th>
              <th className="p-3 font-bold text-center">Confirmed colleges</th>
              <th className="p-3 font-bold">Fixtures</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {[...groups.entries()].map(([sport, list]) => (
              <SportRows key={sport} sport={sport} list={list} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SportRows({ sport, list }: { sport: string; list: EventFormatSummary[] }) {
  return (
    <>
      <tr className="bg-[var(--color-background)]">
        <td colSpan={5} className="px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-[var(--color-kslu-maroon)]">
          {sport}
        </td>
      </tr>
      {list.map((e) => {
        const drawable = e.format === 'knockout' || e.format === 'league'
        return (
          <tr key={e.id} className="border-b border-[var(--color-border)] hover:bg-gray-50">
            <td className="p-3">
              <Link href={`/admin/results/${e.id}`} className="font-medium text-[var(--color-text)] hover:text-[var(--color-kslu-saffron)] no-underline">
                {e.name}
              </Link>
              {e.pending > 0 && (
                <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[var(--color-warning)]/10 text-[var(--color-warning)]" title="KSLU decisions still pending">
                  {e.pending} pending
                </span>
              )}
            </td>
            <td className="p-3 text-[var(--color-muted)]">{FORMAT_LABEL[e.format] ?? e.format}</td>
            <td className="p-3 text-center">{e.confirmed}</td>
            <td className="p-3">
              {!drawable ? (
                <span className="text-xs text-[var(--color-muted)]">No draw needed</span>
              ) : e.fixtures === 0 ? (
                <span className="text-xs text-[var(--color-muted)] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Not drawn
                </span>
              ) : e.published ? (
                <span className="text-xs text-[var(--color-success)] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Published ({e.fixtures})
                </span>
              ) : (
                <span className="text-xs text-[var(--color-warning)]">Draft ({e.fixtures})</span>
              )}
            </td>
            <td className="p-3 text-right">
              <Link href={`/admin/results/${e.id}`} className="text-[var(--color-muted)] hover:text-[var(--color-kslu-saffron)]">
                <ChevronRight className="w-4 h-4 inline" />
              </Link>
            </td>
          </tr>
        )
      })}
    </>
  )
}
