'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { LoaderCircle, Medal, Plus, Settings2, Trash2 } from 'lucide-react'
import { saveEventSettingsAction, setManualStandingsAction, type ActionResult } from '../score-actions'

type Points = { first: number; second: number; third: number; fourth: number; participation: number }

export default function StandingsPanel({
  formatId,
  format,
  points,
  earnsPoints,
  resultsFinal,
  ruleOverrides,
  defaultProfileJson,
  standings,
  awarded,
  colleges,
  locked,
  notes,
}: {
  formatId: string
  format: string
  points: Points | null
  earnsPoints: boolean | null
  resultsFinal: boolean
  ruleOverrides: string
  defaultProfileJson: string
  standings: { college: string; college_id: string; place: number; source: string; note: string | null; published: boolean }[]
  awarded: { college: string; points: number; place: number | null }[]
  colleges: { id: string; name: string }[]
  locked: boolean
  notes: string[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pts, setPts] = useState<Points>(points ?? { first: 0, second: 0, third: 0, fourth: 0, participation: 0 })
  const [ptsSet, setPtsSet] = useState(!!points)
  const [earns, setEarns] = useState<string>(earnsPoints === null ? 'pending' : earnsPoints ? 'yes' : 'no')
  const [final, setFinal] = useState(resultsFinal)
  const [overrides, setOverrides] = useState(ruleOverrides)
  const [manual, setManual] = useState<{ collegeId: string; place: number }[] | null>(null)
  const [manualNote, setManualNote] = useState(standings.find((s) => s.source === 'manual')?.note ?? '')

  const run = (fn: () => Promise<ActionResult>) => {
    setMsg(null)
    start(async () => {
      const r = await fn()
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error })
      if (r.ok) {
        setManual(null)
        router.refresh()
      }
    })
  }

  const isManual = standings.some((s) => s.source === 'manual')
  const input = 'border border-[var(--color-border)] rounded px-2 py-1 text-sm bg-white'

  return (
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Places & points */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-4 space-y-3">
        <h2 className="font-semibold text-[var(--color-kslu-maroon)] flex items-center gap-2">
          <Medal className="w-5 h-5" /> Final places &amp; points
        </h2>
        {notes.length > 0 && (
          <ul className="text-xs text-[var(--color-warning)] list-disc pl-5 space-y-0.5">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        {standings.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">No final places yet. They appear automatically when the final (or all results) are verified.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-[var(--color-muted)] text-left border-b border-[var(--color-border)]">
                <th className="py-1">Place</th>
                <th className="py-1">College</th>
                <th className="py-1 text-right">Points</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s) => (
                <tr key={s.college_id} className="border-b border-[var(--color-border)] last:border-0">
                  <td className="py-1 font-semibold">{s.place}</td>
                  <td className="py-1">{s.college}</td>
                  <td className="py-1 text-right">{awarded.find((a) => a.college === s.college)?.points ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-[11px] text-[var(--color-muted)]">
          {isManual ? `Places set by hand: ${standings[0]?.note ?? ''}` : 'Places are worked out from verified results.'}
          {standings.length > 0 && (standings.every((s) => s.published) ? ' Published.' : ' Not yet published.')}
        </p>
        {awarded.some((a) => a.place === null) && (
          <p className="text-[11px] text-[var(--color-muted)]">Participation points: {awarded.filter((a) => a.place === null).map((a) => a.college).join(', ')}</p>
        )}

        {!locked && (
          <div className="pt-2 border-t border-[var(--color-border)]">
            {manual === null ? (
              <button
                type="button"
                onClick={() => setManual(isManual ? standings.map((s) => ({ collegeId: s.college_id, place: s.place })) : [{ collegeId: '', place: 1 }])}
                className="text-xs text-[var(--color-kslu-maroon)] hover:underline"
              >
                {isManual ? 'Edit places set by hand' : 'Set places by hand (e.g. athletics, or a committee decision)'}
              </button>
            ) : (
              <div className="space-y-1.5">
                {manual.map((m, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="number" min={1} value={m.place} onChange={(e) => setManual(manual.map((x, j) => (j === i ? { ...x, place: Number(e.target.value) } : x)))} className={`${input} w-16`} />
                    <select value={m.collegeId} onChange={(e) => setManual(manual.map((x, j) => (j === i ? { ...x, collegeId: e.target.value } : x)))} className={`${input} flex-1 min-w-0`}>
                      <option value="">— college —</option>
                      {colleges.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button type="button" onClick={() => setManual(manual.filter((_, j) => j !== i))} className="text-[var(--color-muted)]">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => setManual([...manual, { collegeId: '', place: manual.length + 1 }])} className="text-xs text-[var(--color-kslu-maroon)] flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add place
                </button>
                <input value={manualNote} onChange={(e) => setManualNote(e.target.value)} placeholder="Basis for these places (required)" className={`${input} w-full`} />
                <div className="flex gap-2">
                  <button type="button" disabled={pending} onClick={() => run(() => setManualStandingsAction({ formatId, places: manual, note: manualNote }))} className="px-3 py-1.5 rounded bg-[var(--color-kslu-maroon)] text-white text-sm">
                    Save places
                  </button>
                  {isManual && (
                    <button type="button" disabled={pending} onClick={() => run(() => setManualStandingsAction({ formatId, places: [], note: '' }))} className="px-3 py-1.5 rounded border border-[var(--color-border)] text-sm">
                      Use automatic places
                    </button>
                  )}
                  <button type="button" onClick={() => setManual(null)} className="px-3 py-1.5 text-sm text-[var(--color-muted)]">
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Settings */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-4 space-y-3">
        <h2 className="font-semibold text-[var(--color-kslu-maroon)] flex items-center gap-2">
          <Settings2 className="w-5 h-5" /> Event settings
        </h2>
        <fieldset disabled={locked} className="space-y-3">
          <div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={ptsSet} onChange={(e) => setPtsSet(e.target.checked)} />
              Master Chart points for places are known
            </label>
            {!ptsSet && <p className="text-[11px] text-[var(--color-warning)] ml-6">Pending KSLU: no points are awarded until these are set. Results still count.</p>}
            {ptsSet && (
              <div className="grid grid-cols-5 gap-2 mt-2">
                {(['first', 'second', 'third', 'fourth', 'participation'] as const).map((k) => (
                  <label key={k} className="text-[11px] text-[var(--color-muted)]">
                    {k === 'first' ? '1st' : k === 'second' ? '2nd' : k === 'third' ? '3rd' : k === 'fourth' ? '4th' : 'Others'}
                    <input type="number" min={0} value={pts[k]} onChange={(e) => setPts({ ...pts, [k]: Number(e.target.value) })} className={`${input} w-full`} />
                  </label>
                ))}
              </div>
            )}
          </div>
          <label className="block text-sm">
            Earns Master Chart points
            <select value={earns} onChange={(e) => setEarns(e.target.value)} className={`${input} ml-2`}>
              <option value="pending">Pending KSLU decision</option>
              <option value="yes">Yes</option>
              <option value="no">No (e.g. selection trials only)</option>
            </select>
          </label>
          {(format === 'swiss' || format === 'ranked') && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={final} onChange={(e) => setFinal(e.target.checked)} />
              Results are final (all rounds/results entered): work out the final places
            </label>
          )}
          <details>
            <summary className="text-xs text-[var(--color-kslu-maroon)] cursor-pointer">Change the rule format for this event (advanced)</summary>
            <p className="text-[11px] text-[var(--color-muted)] mt-1">
              KSLU allows formats to be reduced. Enter only what differs from the KSLU default, e.g. <code>{'{"match": {"best_of": 5}}'}</code> for volleyball best of 5, or{' '}
              <code>{'{"rules": {"max_overs": 12}}'}</code> for 12-over cricket. Scores already verified keep the rules they were checked with.
            </p>
            <textarea value={overrides} onChange={(e) => setOverrides(e.target.value)} rows={3} className={`${input} w-full font-mono text-xs mt-1`} placeholder="{}" />
            <details className="mt-1">
              <summary className="text-[11px] text-[var(--color-muted)] cursor-pointer">Current rules in use</summary>
              <pre className="text-[10px] bg-gray-50 p-2 rounded overflow-auto max-h-48">{defaultProfileJson}</pre>
            </details>
          </details>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(() =>
                saveEventSettingsAction({
                  formatId,
                  points: ptsSet ? pts : null,
                  earnsPoints: earns === 'pending' ? null : earns === 'yes',
                  resultsFinal: final,
                  ruleOverrides: overrides,
                }),
              )
            }
            className="px-3 py-1.5 rounded bg-[var(--color-kslu-maroon)] text-white text-sm flex items-center gap-1.5"
          >
            {pending && <LoaderCircle className="w-4 h-4 animate-spin" />} Save settings
          </button>
        </fieldset>
        {msg && <div className={`p-2 rounded text-xs ${msg.ok ? 'bg-[var(--color-success)]/10 text-[var(--color-success)]' : 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]'}`}>{msg.text}</div>}
      </div>
    </section>
  )
}
