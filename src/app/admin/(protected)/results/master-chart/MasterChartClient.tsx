'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Download, Lock, LoaderCircle, Printer, RefreshCw, Trash2, Unlock } from 'lucide-react'
import { addAdjustmentAction, recomputeAllAction, removeAdjustmentAction, setSeasonLockAction, type ActionResult } from '../score-actions'

type Row = { id: string; name: string; code: string | null; cells: Record<string, number>; adjust: number; total: number; rank: number }

const fmtPts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

export default function MasterChartClient({
  season,
  isSuperAdmin,
  eventCols,
  rows,
  adjustments,
  colleges,
  events,
}: {
  season: { id: string; name: string; status: string }
  isSuperAdmin: boolean
  eventCols: { id: string; name: string }[]
  rows: Row[]
  adjustments: { id: string; college: string; event: string; points: number; source: string; reason: string | null }[]
  colleges: { id: string; name: string }[]
  events: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [adj, setAdj] = useState({ collegeId: '', eventFormatId: '', points: '', kind: 'penalty' as 'manual' | 'penalty', reason: '' })
  const locked = season.status === 'locked'

  const run = (fn: () => Promise<ActionResult>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setMsg(null)
    start(async () => {
      const r = await fn()
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error })
      if (r.ok) router.refresh()
    })
  }

  function downloadCsv() {
    const esc = (v: string | number | null) => {
      const s = v === null ? '' : String(v)
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const header = ['Rank', 'Code', 'College', ...eventCols.map((e) => e.name), 'Adjustments', 'Total']
    const lines = [header, ...rows.map((r) => [r.rank, r.code ?? '', r.name, ...eventCols.map((e) => r.cells[e.id] ?? ''), r.adjust || '', r.total])]
    const csv = '﻿' + lines.map((l) => l.map(esc).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `KSLU-Master-Chart-${season.name}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const input = 'border border-[var(--color-border)] rounded px-2 py-1 text-sm bg-white'
  const top10 = rows.filter((r) => r.rank <= 10)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" onClick={() => window.print()} className="px-3 py-1.5 rounded border border-[var(--color-border)] text-sm flex items-center gap-1.5 hover:bg-gray-100">
          <Printer className="w-4 h-4" /> Print
        </button>
        <button type="button" onClick={downloadCsv} disabled={!rows.length} className="px-3 py-1.5 rounded border border-[var(--color-border)] text-sm flex items-center gap-1.5 hover:bg-gray-100 disabled:opacity-50">
          <Download className="w-4 h-4" /> Excel / CSV
        </button>
        {!locked && (
          <button type="button" disabled={pending} onClick={() => run(() => recomputeAllAction())} className="px-3 py-1.5 rounded border border-[var(--color-border)] text-sm flex items-center gap-1.5 hover:bg-gray-100">
            <RefreshCw className="w-4 h-4" /> Recalculate all events
          </button>
        )}
        <div className="flex-1" />
        {isSuperAdmin &&
          (locked ? (
            <button type="button" disabled={pending} onClick={() => run(() => setSeasonLockAction(false), `Unlock season ${season.name}? Results and points can change again.`)} className="px-3 py-1.5 rounded border border-[var(--color-warning)] text-[var(--color-warning)] text-sm flex items-center gap-1.5">
              <Unlock className="w-4 h-4" /> Unlock season
            </button>
          ) : (
            <button type="button" disabled={pending} onClick={() => run(() => setSeasonLockAction(true), `Lock season ${season.name}? No fixtures, results or points can change until a super admin unlocks it.`)} className="px-3 py-1.5 rounded bg-[var(--color-kslu-maroon)] text-white text-sm flex items-center gap-1.5">
              <Lock className="w-4 h-4" /> Lock season (final)
            </button>
          ))}
        {pending && <LoaderCircle className="w-4 h-4 animate-spin text-[var(--color-muted)]" />}
      </div>
      {msg && <div className={`p-2.5 rounded text-sm print:hidden ${msg.ok ? 'bg-[var(--color-success)]/10 text-[var(--color-success)]' : 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]'}`}>{msg.text}</div>}

      {/* Top 10 */}
      {top10.length > 0 && (
        <section className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-4">
          <h2 className="font-semibold text-[var(--color-kslu-maroon)] mb-2">Top 10</h2>
          <ol className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 text-sm">
            {top10.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <span className="w-7 text-right font-bold text-[var(--color-kslu-gold)]">{r.rank}.</span>
                <span className="flex-1 truncate">{r.name}</span>
                <span className="font-semibold">{fmtPts(r.total)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Master Chart grid */}
      <section className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg overflow-x-auto">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-[var(--color-muted)]">No points yet. Points appear when an event has final places and its points settings are filled in.</p>
        ) : (
          <table className="text-xs border-collapse min-w-full">
            <thead>
              <tr className="bg-gray-100">
                <th className="p-2 text-left sticky left-0 bg-gray-100">Rank</th>
                <th className="p-2 text-left sticky left-10 bg-gray-100 min-w-48">College</th>
                {eventCols.map((e) => (
                  <th key={e.id} className="p-2 font-semibold align-bottom">
                    <span className="block w-16 whitespace-normal leading-tight">{e.name}</span>
                  </th>
                ))}
                <th className="p-2">Adj.</th>
                <th className="p-2">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-[var(--color-border)] hover:bg-gray-50">
                  <td className="p-2 font-bold sticky left-0 bg-white">{r.rank}</td>
                  <td className="p-2 sticky left-10 bg-white">
                    {r.name}
                    {r.code && <span className="text-[var(--color-muted)]"> ({r.code})</span>}
                  </td>
                  {eventCols.map((e) => (
                    <td key={e.id} className="p-2 text-center">
                      {r.cells[e.id] !== undefined ? fmtPts(r.cells[e.id]) : ''}
                    </td>
                  ))}
                  <td className={`p-2 text-center ${r.adjust < 0 ? 'text-[var(--color-danger)]' : ''}`}>{r.adjust ? fmtPts(r.adjust) : ''}</td>
                  <td className="p-2 text-center font-bold">{fmtPts(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Adjustments & penalties */}
      <section className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-4 space-y-3 print:hidden">
        <h2 className="font-semibold text-[var(--color-kslu-maroon)]">Adjustments &amp; penalties</h2>
        <p className="text-xs text-[var(--color-muted)]">Every entry needs a reason and is kept in the audit log. Penalties are negative points (e.g. −10 for a walkover by choice).</p>
        {!locked && (
          <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
            <select value={adj.collegeId} onChange={(e) => setAdj({ ...adj, collegeId: e.target.value })} className={`${input} md:col-span-2`}>
              <option value="">— college —</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select value={adj.eventFormatId} onChange={(e) => setAdj({ ...adj, eventFormatId: e.target.value })} className={input}>
              <option value="">General (no event)</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
            <select value={adj.kind} onChange={(e) => setAdj({ ...adj, kind: e.target.value as 'manual' | 'penalty' })} className={input}>
              <option value="penalty">Penalty (−)</option>
              <option value="manual">Adjustment (±)</option>
            </select>
            <input type="number" value={adj.points} onChange={(e) => setAdj({ ...adj, points: e.target.value })} placeholder="Points, e.g. -10" className={input} />
            <input value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} placeholder="Reason (required)" className={`${input} md:col-span-5`} />
            <button
              type="button"
              disabled={pending || !adj.collegeId || !adj.points || !adj.reason.trim()}
              onClick={() =>
                run(async () => {
                  const r = await addAdjustmentAction({ collegeId: adj.collegeId, eventFormatId: adj.eventFormatId || null, points: Number(adj.points), kind: adj.kind, reason: adj.reason })
                  if (r.ok) setAdj({ ...adj, points: '', reason: '' })
                  return r
                })
              }
              className="px-3 py-1.5 rounded bg-[var(--color-kslu-maroon)] text-white text-sm disabled:opacity-50"
            >
              Add entry
            </button>
          </div>
        )}
        {adjustments.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-[var(--color-muted)] text-left border-b border-[var(--color-border)]">
                <th className="py-1">College</th>
                <th className="py-1">Event</th>
                <th className="py-1">Type</th>
                <th className="py-1 text-right">Points</th>
                <th className="py-1">Reason</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {adjustments.map((a) => (
                <tr key={a.id} className="border-b border-[var(--color-border)] last:border-0">
                  <td className="py-1">{a.college}</td>
                  <td className="py-1">{a.event}</td>
                  <td className="py-1">{a.source === 'penalty' ? 'Penalty' : 'Adjustment'}</td>
                  <td className={`py-1 text-right font-semibold ${a.points < 0 ? 'text-[var(--color-danger)]' : ''}`}>{fmtPts(a.points)}</td>
                  <td className="py-1 text-[var(--color-muted)]">{a.reason}</td>
                  <td className="py-1 text-right">
                    {!locked && (
                      <button
                        type="button"
                        onClick={() => {
                          const r = window.prompt('Reason for removing this entry (required):')
                          if (r?.trim()) run(() => removeAdjustmentAction({ entryId: a.id, reason: r }))
                        }}
                        className="text-[var(--color-muted)] hover:text-[var(--color-danger)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
