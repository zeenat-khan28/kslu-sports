'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Dices, LoaderCircle, Save, Shuffle, TriangleAlert } from 'lucide-react'
import { makeKnockoutDraw, makeLeague, newDrawCode, MAX_SEEDS } from '@/lib/fixtures/bracket'
import { createDrawAction } from '../actions'

type College = { id: string; name: string; code: string | null }

export default function DrawSetup({
  formatId,
  format,
  eligible,
  sanctioned,
  suggestedSeeds,
  previousSeason,
  defaultThirdPlace,
  thirdPlacePending,
  initialDrawCode,
}: {
  formatId: string
  format: 'knockout' | 'league'
  eligible: College[]
  sanctioned: (College & { reason: string })[]
  suggestedSeeds: string[]
  previousSeason: string | null
  defaultThirdPlace: boolean
  thirdPlacePending: boolean
  initialDrawCode: string
}) {
  const router = useRouter()
  const [selected, setSelected] = useState<Set<string>>(() => new Set(eligible.map((c) => c.id)))
  const [seeds, setSeeds] = useState<string[]>(() => [...suggestedSeeds, '', '', '', ''].slice(0, MAX_SEEDS))
  const [drawCode, setDrawCode] = useState(initialDrawCode)
  const [thirdPlace, setThirdPlace] = useState(defaultThirdPlace)
  const [manual, setManual] = useState<(string | null)[] | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()

  const name = (id: string | null) => (id ? eligible.find((c) => c.id === id)?.name ?? '?' : 'BYE')
  const participants = useMemo(() => eligible.filter((c) => selected.has(c.id)), [eligible, selected])
  const seedList = seeds.filter((s) => s && selected.has(s))

  const knockout = useMemo(
    () =>
      format === 'knockout'
        ? makeKnockoutDraw({ entrants: participants, seeds: seedList, drawCode, thirdPlace, manualLines: manual ?? undefined })
        : null,
    // seedList is derived from seeds + selected
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [format, participants, seeds, drawCode, thirdPlace, manual],
  )
  const league = useMemo(() => (format === 'league' ? makeLeague(participants.map((p) => p.id), drawCode) : null), [format, participants, drawCode])
  const errors = knockout?.errors ?? league?.errors ?? []

  // Any change to inputs resets manual placement.
  const resetManual = () => setManual(null)

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    resetManual()
  }

  function setSeed(i: number, id: string) {
    setSeeds((prev) => {
      const next = [...prev]
      // A college can hold only one seed.
      for (let j = 0; j < next.length; j++) if (j !== i && next[j] === id) next[j] = ''
      next[i] = id
      return next
    })
    resetManual()
  }

  /** Manual placement (physical draw of lots): put `id` on line `line`, swapping with where it was. */
  function placeManually(line: number, id: string) {
    if (!knockout) return
    const lines = [...(manual ?? knockout.lines)]
    const from = lines.indexOf(id)
    if (from < 0) return
    ;[lines[line], lines[from]] = [lines[from], lines[line]]
    setManual(lines)
  }

  function save() {
    setMessage(null)
    startTransition(async () => {
      const res = await createDrawAction({
        formatId,
        participants: participants.map((p) => p.id),
        seeds: seedList,
        drawCode,
        thirdPlace: format === 'knockout' ? thirdPlace : false,
        manualLines: manual ?? undefined,
      })
      if (res.ok) {
        setMessage({ ok: true, text: res.message })
        router.refresh()
      } else setMessage({ ok: false, text: res.error })
    })
  }

  const seededIds = new Set(seedList)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[22rem_1fr] gap-5">
      {/* ---------------- Setup ---------------- */}
      <div className="space-y-4">
        <section className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-4">
          <h2 className="font-semibold text-sm text-[var(--color-kslu-maroon)]">1. Participating colleges</h2>
          <p className="text-xs text-[var(--color-muted)] mt-0.5">Colleges that submitted &quot;Yes&quot; for this event. Untick any that withdrew.</p>
          {eligible.length === 0 && <p className="text-sm mt-3 text-[var(--color-muted)]">No college has confirmed this event yet.</p>}
          <div className="mt-2 max-h-72 overflow-y-auto space-y-1 pr-1">
            {eligible.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                <span className="truncate">{c.name}</span>
              </label>
            ))}
          </div>
          {sanctioned.length > 0 && (
            <div className="mt-3 text-xs text-[var(--color-danger)] space-y-0.5">
              {sanctioned.map((c) => (
                <p key={c.id}>
                  ✕ {c.name}: {c.reason}
                </p>
              ))}
            </div>
          )}
          <p className="text-xs mt-2 text-[var(--color-muted)]">{participants.length} selected</p>
        </section>

        {format === 'knockout' && (
          <section className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-4">
            <h2 className="font-semibold text-sm text-[var(--color-kslu-maroon)]">2. Seeds (KSLU §1.6 c–d)</h2>
            <p className="text-xs text-[var(--color-muted)] mt-0.5">
              Last year&apos;s 1st–4th in this event. 1 and 2 go to opposite halves; 3 and 4 to the other quarters; byes go to the seeds first.
              {previousSeason ? ` Prefilled from ${previousSeason}.` : ' No previous-season results in the portal yet. Choose manually.'}
            </p>
            <div className="mt-2 space-y-1.5">
              {seeds.map((s, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-12 text-xs font-semibold text-[var(--color-muted)]">Seed {i + 1}</span>
                  <select
                    value={selected.has(s) ? s : ''}
                    onChange={(e) => setSeed(i, e.target.value)}
                    className="flex-1 min-w-0 text-sm border border-[var(--color-border)] rounded px-2 py-1 bg-white"
                  >
                    <option value="">— not seeded —</option>
                    {participants.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-4 space-y-3">
          <h2 className="font-semibold text-sm text-[var(--color-kslu-maroon)]">{format === 'knockout' ? '3' : '2'}. Draw of lots</h2>
          <div>
            <p className="text-xs text-[var(--color-muted)]">
              The draw code fixes the random placement. Anyone can re-create the same draw from it. Show it to team representatives.
            </p>
            <div className="mt-1.5 flex gap-2">
              <input
                value={drawCode}
                onChange={(e) => {
                  setDrawCode(e.target.value.toUpperCase().slice(0, 40))
                  resetManual()
                }}
                className="flex-1 min-w-0 font-mono text-sm border border-[var(--color-border)] rounded px-2 py-1"
              />
              <button
                type="button"
                onClick={() => {
                  setDrawCode(newDrawCode())
                  resetManual()
                }}
                className="px-2.5 py-1 rounded border border-[var(--color-border)] text-sm hover:bg-gray-100 flex items-center gap-1"
              >
                <Dices className="w-4 h-4" /> Re-draw
              </button>
            </div>
          </div>
          {format === 'knockout' && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={thirdPlace} onChange={(e) => { setThirdPlace(e.target.checked); resetManual() }} className="mt-1" />
              <span>
                Third-place match (KSLU awards 1st–4th)
                {thirdPlacePending && <span className="block text-xs text-[var(--color-warning)]">Pending KSLU confirmation. Without it, both losing semi-finalists share 3rd.</span>}
              </span>
            </label>
          )}
        </section>

        <div className="space-y-2">
          {errors.length > 0 && (
            <div className="p-2.5 rounded bg-[var(--color-danger)]/10 text-[var(--color-danger)] text-xs flex gap-1.5">
              <TriangleAlert className="w-4 h-4 shrink-0" /> {errors.join(' ')}
            </div>
          )}
          {message && (
            <div className={`p-2.5 rounded text-xs ${message.ok ? 'bg-[var(--color-success)]/10 text-[var(--color-success)]' : 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]'}`}>
              {message.text}
            </div>
          )}
          <button
            type="button"
            onClick={save}
            disabled={pending || errors.length > 0 || participants.length < 2}
            className="w-full py-2 rounded bg-[var(--color-kslu-maroon)] text-white text-sm font-medium hover:bg-[var(--color-kslu-maroon-dark)] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {pending ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save draw as draft
          </button>
          <p className="text-[11px] text-[var(--color-muted)] text-center">Saved draws stay private until you publish them.</p>
        </div>
      </div>

      {/* ---------------- Preview ---------------- */}
      <section className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-4 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-sm">Preview</h2>
          {knockout && !knockout.errors.length && (
            <span className="text-xs text-[var(--color-muted)]">
              {participants.length} teams · bracket of {knockout.size} · {knockout.byes} bye{knockout.byes === 1 ? '' : 's'}
              {manual && ' · manually adjusted'}
            </span>
          )}
        </div>

        {knockout && !knockout.errors.length && (
          <>
            <p className="text-xs text-[var(--color-muted)] mt-1 flex items-center gap-1">
              <Shuffle className="w-3.5 h-3.5" /> To follow a physical draw, change any unseeded line below (teams swap places).
              {manual && (
                <button type="button" onClick={resetManual} className="underline ml-1">
                  Undo manual changes
                </button>
              )}
            </p>
            <ol className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 text-sm">
              {Array.from({ length: knockout.size / 2 }, (_, m) => {
                const a = knockout.lines[2 * m]
                const b = knockout.lines[2 * m + 1]
                return (
                  <li key={m} className="border border-[var(--color-border)] rounded px-2 py-1.5">
                    <div className="text-[10px] uppercase text-[var(--color-muted)] font-semibold">
                      {knockout.fixtures[m]?.round_name} · Match {m + 1}
                    </div>
                    {[2 * m, 2 * m + 1].map((line) => {
                      const id = knockout.lines[line]
                      const seed = id ? seedList.indexOf(id) + 1 : 0
                      const editable = !!id && !seededIds.has(id)
                      return (
                        <div key={line} className="flex items-center gap-1.5 mt-0.5">
                          <span className="w-5 text-[10px] text-[var(--color-kslu-gold)] font-bold">{seed > 0 ? `S${seed}` : ''}</span>
                          {editable ? (
                            <select
                              value={id!}
                              onChange={(e) => placeManually(line, e.target.value)}
                              className="flex-1 min-w-0 text-sm bg-transparent border-b border-dashed border-[var(--color-border)] focus:outline-none"
                            >
                              {participants
                                .filter((p) => !seededIds.has(p.id))
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                            </select>
                          ) : (
                            <span className={id ? 'font-medium' : 'text-[var(--color-muted)] italic'}>{name(id)}</span>
                          )}
                        </div>
                      )
                    })}
                    {(!a || !b) && <div className="text-[10px] text-[var(--color-success)] mt-0.5">Bye: advances to the next round</div>}
                  </li>
                )
              })}
            </ol>
          </>
        )}

        {league && !league.errors.length && (
          <div className="mt-3 space-y-3 text-sm">
            {[...new Set(league.fixtures.map((f) => f.round_no))].map((r) => (
              <div key={r}>
                <h3 className="text-xs font-semibold text-[var(--color-muted)] uppercase">League Round {r}</h3>
                <ul className="mt-1 space-y-0.5">
                  {league.fixtures
                    .filter((f) => f.round_no === r)
                    .map((f) => (
                      <li key={`${f.round_no}-${f.match_no}`}>
                        {name(f.side_a)} <span className="text-[var(--color-muted)]">vs</span> {name(f.side_b)}
                      </li>
                    ))}
                  {league.byes
                    .filter((b) => b.round_no === r)
                    .map((b) => (
                      <li key={`bye-${b.id}`} className="text-[var(--color-muted)] italic">
                        {name(b.id)}: rest
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {participants.length < 2 && <p className="text-sm text-[var(--color-muted)] mt-3">Select at least two colleges to see the draw.</p>}
      </section>
    </div>
  )
}
