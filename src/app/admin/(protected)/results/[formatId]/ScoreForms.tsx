'use client'

import { Plus, Trash2 } from 'lucide-react'
import type { SetRules, TieRules, GameResult } from '@/lib/scoring'

/* eslint-disable @typescript-eslint/no-explicit-any -- score sheets are sport-specific JSON, validated by the rules engine */
export type Sheet = Record<string, any>
export type Labels = { A: string; B: string }
export type Person = { id: string; name: string; college_id: string }
export type College = { id: string; name: string }

const inputCls = 'border border-[var(--color-border)] rounded px-1.5 py-1 text-sm bg-white'
const numCls = `${inputCls} w-16 text-center`
const num = (v: string) => (v === '' ? null : Number(v))
const show = (v: unknown) => (v === null || v === undefined || Number.isNaN(v) ? '' : String(v))

function Pair({ value, onChange, labels }: { value: [any, any] | undefined; onChange: (v: [any, any]) => void; labels?: Labels }) {
  const v = value ?? [null, null]
  return (
    <div className="flex items-center gap-1.5">
      <input type="number" min={0} inputMode="numeric" className={numCls} value={show(v[0])} onChange={(e) => onChange([num(e.target.value), v[1]])} aria-label={labels?.A ?? 'A'} />
      <span className="text-[var(--color-muted)]">–</span>
      <input type="number" min={0} inputMode="numeric" className={numCls} value={show(v[1])} onChange={(e) => onChange([v[0], num(e.target.value)])} aria-label={labels?.B ?? 'B'} />
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-0.5">
      <span className="w-36 shrink-0 text-xs font-medium text-[var(--color-muted)]">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}

function Header({ labels }: { labels: Labels }) {
  return (
    <div className="flex items-center gap-3 pb-1 border-b border-[var(--color-border)] mb-1">
      <span className="w-36 shrink-0" />
      <div className="flex items-center gap-1.5 text-[11px] font-semibold">
        <span className="w-16 text-center truncate" title={labels.A}>{labels.A}</span>
        <span className="opacity-0">–</span>
        <span className="w-16 text-center truncate" title={labels.B}>{labels.B}</span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Walkover / forfeit / abandoned / retired (all match sports)
// ---------------------------------------------------------------------------

export function SpecialBlock({ sheet, onChange, labels, allowRetired }: { sheet: Sheet; onChange: (s: Sheet) => void; labels: Labels; allowRetired?: boolean }) {
  const sp = sheet.special as { type: string; winner?: 'A' | 'B'; reason?: string; did_not_report?: boolean } | undefined
  const set = (next: Sheet['special'] | undefined) => {
    const copy = { ...sheet }
    if (next) copy.special = next
    else delete copy.special
    onChange(copy)
  }
  return (
    <div className="mt-3 p-2.5 rounded bg-gray-50 border border-[var(--color-border)] text-sm space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[var(--color-muted)]">Result type</span>
        <select value={sp?.type ?? ''} onChange={(e) => set(e.target.value ? { type: e.target.value, winner: sp?.winner ?? 'A', reason: sp?.reason ?? '', did_not_report: e.target.value === 'walkover' } : undefined)} className={inputCls}>
          <option value="">Played normally</option>
          <option value="walkover">Walkover</option>
          <option value="forfeit">Forfeit / default</option>
          {allowRetired && <option value="retired">Retired (injury)</option>}
          <option value="abandoned">Abandoned</option>
        </select>
        {sp && sp.type !== 'abandoned' && (
          <select value={sp.winner ?? 'A'} onChange={(e) => set({ ...sp, winner: e.target.value as 'A' | 'B' })} className={inputCls}>
            <option value="A">Winner: {labels.A}</option>
            <option value="B">Winner: {labels.B}</option>
          </select>
        )}
      </div>
      {sp && (
        <>
          {sp.type === 'walkover' && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={!!sp.did_not_report} onChange={(e) => set({ ...sp, did_not_report: e.target.checked })} />
              Opponent did not report within 30 minutes of match time (KSLU §1.3)
            </label>
          )}
          <input value={sp.reason ?? ''} onChange={(e) => set({ ...sp, reason: e.target.value })} placeholder="Reason (required)" className={`${inputCls} w-full`} maxLength={300} />
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Volleyball / throwball: sets
// ---------------------------------------------------------------------------

export function RallyForm({ sheet, onChange, rules, labels }: { sheet: Sheet; onChange: (s: Sheet) => void; rules: SetRules; labels: Labels }) {
  const sets: [any, any][] = sheet.sets ?? []
  const setAt = (i: number, v: [any, any]) => onChange({ ...sheet, sets: sets.map((s, j) => (j === i ? v : s)) })
  return (
    <div>
      <p className="text-xs text-[var(--color-muted)] mb-2">
        Best of {rules.best_of}: sets to {rules.target}
        {rules.deciding_set_target ? ` (deciding set to ${rules.deciding_set_target})` : ''}, win by {rules.win_by}
        {rules.cap ? `, maximum ${rules.cap}` : ''}.
      </p>
      <Header labels={labels} />
      {sets.map((s, i) => (
        <Row key={i} label={`Set ${i + 1}`}>
          <Pair value={s} onChange={(v) => setAt(i, v)} labels={labels} />
        </Row>
      ))}
      <AddRemove canAdd={sets.length < rules.best_of} canRemove={sets.length > 0} onAdd={() => onChange({ ...sheet, sets: [...sets, [null, null]] })} onRemove={() => onChange({ ...sheet, sets: sets.slice(0, -1) })} what="set" />
      <SpecialBlock sheet={sheet} onChange={onChange} labels={labels} allowRetired />
    </div>
  )
}

function AddRemove({ canAdd, canRemove, onAdd, onRemove, what }: { canAdd: boolean; canRemove: boolean; onAdd: () => void; onRemove: () => void; what: string }) {
  return (
    <div className="flex gap-2 mt-1.5">
      {canAdd && (
        <button type="button" onClick={onAdd} className="text-xs flex items-center gap-1 text-[var(--color-kslu-maroon)] hover:underline">
          <Plus className="w-3.5 h-3.5" /> Add {what}
        </button>
      )}
      {canRemove && (
        <button type="button" onClick={onRemove} className="text-xs flex items-center gap-1 text-[var(--color-muted)] hover:underline">
          <Trash2 className="w-3.5 h-3.5" /> Remove last {what}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Badminton / table tennis / tennikoit: team tie of rubbers
// ---------------------------------------------------------------------------

export function TieForm({ sheet, onChange, rules, labels }: { sheet: Sheet; onChange: (s: Sheet) => void; rules: TieRules; labels: Labels }) {
  const rubbers: any[] = sheet.rubbers ?? []
  const squadText = (side: 'A' | 'B') => ((side === 'A' ? sheet.squadA : sheet.squadB) ?? []).join(', ')
  const setSquad = (side: 'A' | 'B', text: string) => {
    const list = text.split(',').map((s) => s.trim()).filter(Boolean)
    const copy = { ...sheet }
    if (list.length) copy[side === 'A' ? 'squadA' : 'squadB'] = list
    else delete copy[side === 'A' ? 'squadA' : 'squadB']
    onChange(copy)
  }
  const setRubber = (i: number, r: any) => {
    const next = [...rubbers]
    next[i] = r
    onChange({ ...sheet, rubbers: next })
  }
  const shown = Math.min(rules.rubbers.length, rubbers.length + 1)

  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--color-muted)]">
        KSLU order: {rules.rubbers.map((r) => r.label).join(' → ')}. First to {rules.tie_win} wins. Each match best of {rules.match.best_of} to {rules.match.target}
        {rules.match.cap ? ` (max ${rules.match.cap})` : ''}.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {(['A', 'B'] as const).map((side) => (
          <label key={side} className="text-xs text-[var(--color-muted)]">
            {labels[side]} squad ({rules.squad_min}–{rules.squad_max} players, comma separated, optional)
            <input defaultValue={squadText(side)} onBlur={(e) => setSquad(side, e.target.value)} className={`${inputCls} w-full mt-0.5`} />
          </label>
        ))}
      </div>
      {rules.rubbers.slice(0, shown).map((def, i) => {
        const r = rubbers[i] ?? { key: def.key, playersA: [], playersB: [], sets: [] }
        const size = def.kind === 'singles' ? 1 : 2
        const players = (side: 'A' | 'B') => (side === 'A' ? r.playersA : r.playersB) ?? []
        const setPlayer = (side: 'A' | 'B', idx: number, v: string) => {
          const list = [...players(side)]
          list[idx] = v
          setRubber(i, { ...r, key: def.key, [side === 'A' ? 'playersA' : 'playersB']: list })
        }
        const sets: [any, any][] = r.sets ?? []
        return (
          <div key={def.key} className="border border-[var(--color-border)] rounded p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">
                {i + 1}. {def.label}
              </span>
              {i === rubbers.length - 1 && (
                <button type="button" onClick={() => onChange({ ...sheet, rubbers: rubbers.slice(0, -1) })} className="text-xs text-[var(--color-muted)] hover:underline">
                  Remove
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 mt-1.5">
              {(['A', 'B'] as const).map((side) => (
                <div key={side} className="space-y-1">
                  <span className="text-[11px] text-[var(--color-muted)]">
                    {labels[side]}
                    {side === 'A' && def.slotsA ? ` (${def.slotsA.join(', ')})` : side === 'B' && def.slotsB ? ` (${def.slotsB.join(', ')})` : ''}
                  </span>
                  {Array.from({ length: size }, (_, k) => (
                    <input key={k} value={players(side)[k] ?? ''} onChange={(e) => setPlayer(side, k, e.target.value)} placeholder={`Player ${k + 1}`} className={`${inputCls} w-full`} />
                  ))}
                </div>
              ))}
            </div>
            <div className="mt-2">
              {sets.map((s, j) => (
                <Row key={j} label={`Game ${j + 1}`}>
                  <Pair value={s} onChange={(v) => setRubber(i, { ...r, key: def.key, sets: sets.map((x, k) => (k === j ? v : x)) })} />
                </Row>
              ))}
              <AddRemove
                canAdd={sets.length < rules.match.best_of}
                canRemove={sets.length > 0}
                onAdd={() => setRubber(i, { ...r, key: def.key, sets: [...sets, [null, null]] })}
                onRemove={() => setRubber(i, { ...r, key: def.key, sets: sets.slice(0, -1) })}
                what="game"
              />
            </div>
          </div>
        )
      })}
      <SpecialBlock sheet={sheet} onChange={onChange} labels={labels} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Basketball
// ---------------------------------------------------------------------------

export function BasketballForm({ sheet, onChange, labels, periods }: { sheet: Sheet; onChange: (s: Sheet) => void; labels: Labels; periods: number }) {
  const p: [any, any][] = sheet.periods?.length ? sheet.periods : Array.from({ length: periods }, () => [null, null])
  const ots: [any, any][] = sheet.overtimes ?? []
  const total = [...p, ...ots].reduce<[number, number]>((t, x) => [t[0] + (Number(x?.[0]) || 0), t[1] + (Number(x?.[1]) || 0)], [0, 0])
  return (
    <div>
      <Header labels={labels} />
      {p.map((q, i) => (
        <Row key={i} label={`Quarter ${i + 1}`}>
          <Pair value={q} onChange={(v) => onChange({ ...sheet, periods: p.map((x, j) => (j === i ? v : x)) })} />
        </Row>
      ))}
      {ots.map((q, i) => (
        <Row key={`ot${i}`} label={`Overtime ${i + 1}`}>
          <Pair value={q} onChange={(v) => onChange({ ...sheet, periods: p, overtimes: ots.map((x, j) => (j === i ? v : x)) })} />
        </Row>
      ))}
      <AddRemove canAdd canRemove={ots.length > 0} onAdd={() => onChange({ ...sheet, periods: p, overtimes: [...ots, [null, null]] })} onRemove={() => onChange({ ...sheet, periods: p, overtimes: ots.slice(0, -1) })} what="overtime" />
      <Row label="Total">
        <span className="font-semibold">
          {total[0]} – {total[1]}
        </span>
      </Row>
      <SpecialBlock sheet={sheet} onChange={onChange} labels={labels} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Football
// ---------------------------------------------------------------------------

export function FootballForm({ sheet, onChange, labels, knockout }: { sheet: Sheet; onChange: (s: Sheet) => void; labels: Labels; knockout: boolean }) {
  const toggle = (key: string, on: boolean) => {
    const copy = { ...sheet }
    if (on) copy[key] = [null, null]
    else delete copy[key]
    onChange(copy)
  }
  return (
    <div>
      <Header labels={labels} />
      <Row label="Half time (optional)">
        <Pair value={sheet.half_time} onChange={(v) => onChange({ ...sheet, half_time: v })} />
      </Row>
      <Row label="Full time">
        <Pair value={sheet.full_time} onChange={(v) => onChange({ ...sheet, full_time: v })} />
      </Row>
      {knockout && (
        <>
          <Row label="After extra time">
            {sheet.extra_time ? (
              <Pair value={sheet.extra_time} onChange={(v) => onChange({ ...sheet, extra_time: v })} />
            ) : (
              <button type="button" onClick={() => toggle('extra_time', true)} className="text-xs text-[var(--color-kslu-maroon)] hover:underline">
                + Extra time was played
              </button>
            )}
          </Row>
          <Row label="Penalty shoot-out">
            {sheet.penalties ? (
              <Pair value={sheet.penalties} onChange={(v) => onChange({ ...sheet, penalties: v })} />
            ) : (
              <button type="button" onClick={() => toggle('penalties', true)} className="text-xs text-[var(--color-kslu-maroon)] hover:underline">
                + Penalties were taken
              </button>
            )}
          </Row>
        </>
      )}
      <Row label="Substitutions (optional)">
        <Pair value={sheet.substitutions} onChange={(v) => onChange({ ...sheet, substitutions: v })} />
      </Row>
      {(sheet.extra_time || sheet.penalties) && (
        <button
          type="button"
          onClick={() => {
            const copy = { ...sheet }
            delete copy.extra_time
            delete copy.penalties
            onChange(copy)
          }}
          className="text-xs text-[var(--color-muted)] hover:underline mt-1"
        >
          Clear extra time and penalties
        </button>
      )}
      <SpecialBlock sheet={sheet} onChange={onChange} labels={labels} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Kabaddi
// ---------------------------------------------------------------------------

const KABADDI_PARTS = [
  ['raid', 'Raid points'],
  ['bonus', 'Bonus points'],
  ['tackle', 'Tackle points'],
  ['super_tackle', 'Super tackle (2 each)'],
  ['all_out', 'All-out (2 each)'],
  ['technical', 'Technical points'],
] as const

export function KabaddiForm({ sheet, onChange, labels, knockout }: { sheet: Sheet; onChange: (s: Sheet) => void; labels: Labels; knockout: boolean }) {
  const bd = sheet.breakdown as { A: Record<string, number>; B: Record<string, number> } | undefined
  const empty = () => Object.fromEntries(KABADDI_PARTS.map(([k]) => [k, 0]))
  const setPart = (k: string, v: [any, any]) =>
    onChange({ ...sheet, breakdown: { A: { ...(bd?.A ?? empty()), [k]: v[0] ?? 0 }, B: { ...(bd?.B ?? empty()), [k]: v[1] ?? 0 } } })
  const stage = (key: string, label: string) =>
    sheet[key] ? (
      <Row label={label}>
        <div className="flex items-center gap-2">
          <Pair value={sheet[key]} onChange={(v) => onChange({ ...sheet, [key]: v })} />
          <button type="button" onClick={() => { const c = { ...sheet }; delete c[key]; onChange(c) }} className="text-xs text-[var(--color-muted)]">✕</button>
        </div>
      </Row>
    ) : (
      <Row label={label}>
        <button type="button" onClick={() => onChange({ ...sheet, [key]: [null, null] })} className="text-xs text-[var(--color-kslu-maroon)] hover:underline">
          + Add
        </button>
      </Row>
    )
  return (
    <div>
      <Header labels={labels} />
      <Row label="Half time (optional)">
        <Pair value={sheet.half_time} onChange={(v) => onChange({ ...sheet, half_time: v })} />
      </Row>
      <Row label="Full time">
        <Pair value={sheet.full_time} onChange={(v) => onChange({ ...sheet, full_time: v })} />
      </Row>
      <details className="mt-1" open={!!bd}>
        <summary className="text-xs text-[var(--color-kslu-maroon)] cursor-pointer">Point breakdown (optional, checked against the total)</summary>
        {KABADDI_PARTS.map(([k, label]) => (
          <Row key={k} label={label}>
            <Pair value={[bd?.A?.[k] ?? null, bd?.B?.[k] ?? null]} onChange={(v) => setPart(k, v)} />
          </Row>
        ))}
        {bd && (
          <button type="button" onClick={() => { const c = { ...sheet }; delete c.breakdown; onChange(c) }} className="text-xs text-[var(--color-muted)] hover:underline">
            Remove breakdown
          </button>
        )}
      </details>
      {knockout && (
        <div className="mt-2 pt-2 border-t border-[var(--color-border)]">
          <p className="text-[11px] text-[var(--color-muted)] mb-1">Only if level: extra time → 5 raids → golden raid (AKFI).</p>
          {stage('extra_time', 'Extra time points')}
          {stage('five_raids', '5-raid stage points')}
          <Row label="Golden raid winner">
            <select value={sheet.golden_raid ?? ''} onChange={(e) => { const c = { ...sheet }; if (e.target.value) c.golden_raid = e.target.value; else delete c.golden_raid; onChange(c) }} className={inputCls}>
              <option value="">—</option>
              <option value="A">{labels.A}</option>
              <option value="B">{labels.B}</option>
            </select>
          </Row>
        </div>
      )}
      <SpecialBlock sheet={sheet} onChange={onChange} labels={labels} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Cricket
// ---------------------------------------------------------------------------

function InningsRow({ inn, onChange, label }: { inn: any; onChange: (v: any) => void; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      <span className="w-36 shrink-0 text-xs font-medium text-[var(--color-muted)] truncate">{label}</span>
      <input type="number" min={0} className={numCls} value={show(inn?.runs)} onChange={(e) => onChange({ ...inn, runs: num(e.target.value) })} placeholder="Runs" />
      <span className="text-[var(--color-muted)]">/</span>
      <input type="number" min={0} max={10} className={`${numCls} w-12`} value={show(inn?.wickets)} onChange={(e) => onChange({ ...inn, wickets: num(e.target.value) })} placeholder="Wkts" />
      <input className={`${inputCls} w-20`} value={inn?.overs ?? ''} onChange={(e) => onChange({ ...inn, overs: e.target.value })} placeholder="Overs e.g. 19.4" />
    </div>
  )
}

export function CricketForm({ sheet, onChange, labels, maxOvers }: { sheet: Sheet; onChange: (s: Sheet) => void; labels: Labels; maxOvers: number }) {
  const first: 'A' | 'B' = sheet.innings?.[0]?.batting ?? 'A'
  const second: 'A' | 'B' = first === 'A' ? 'B' : 'A'
  const inns = [sheet.innings?.[0] ?? { batting: first }, sheet.innings?.[1] ?? { batting: second }]
  const setInn = (i: number, v: any) => {
    const next = [...inns]
    next[i] = { ...v, batting: i === 0 ? first : second }
    onChange({ ...sheet, innings: next })
  }
  const sos: any[][] = sheet.super_overs ?? []
  const noResult = sheet.no_result !== undefined
  return (
    <div className="space-y-1">
      <p className="text-xs text-[var(--color-muted)]">{maxOvers} overs per side. Overs as x.y (y = balls 0–5).</p>
      <Row label="Batted first">
        <select value={first} onChange={(e) => onChange({ ...sheet, innings: [{ ...inns[0], batting: e.target.value }, { ...inns[1], batting: e.target.value === 'A' ? 'B' : 'A' }] })} className={inputCls}>
          <option value="A">{labels.A}</option>
          <option value="B">{labels.B}</option>
        </select>
      </Row>
      <InningsRow inn={inns[0]} onChange={(v) => setInn(0, v)} label={`1st: ${labels[first]}`} />
      <InningsRow inn={inns[1]} onChange={(v) => setInn(1, v)} label={`2nd: ${labels[second]}`} />
      <Row label="Innings cut short?">
        <input value={inns[0]?.closed_reason ?? ''} onChange={(e) => setInn(0, { ...inns[0], closed_reason: e.target.value || undefined })} placeholder="Reason, e.g. rain (only if 1st innings ended early)" className={`${inputCls} w-full`} />
      </Row>
      <Row label="Revised target (DLS)">
        <input type="number" min={1} value={show(sheet.revised_target)} onChange={(e) => { const c = { ...sheet }; const v = num(e.target.value); if (v === null) delete c.revised_target; else c.revised_target = v; onChange(c) }} className={numCls} />
      </Row>
      {sos.map((pair, i) => (
        <div key={i} className="pl-2 border-l-2 border-[var(--color-kslu-saffron)]">
          <p className="text-xs font-semibold mt-1">Super Over {i + 1}</p>
          {[0, 1].map((k) => {
            const bat: 'A' | 'B' = k === 0 ? second : first // team batting second in the match bats first in the super over
            return (
              <InningsRow
                key={k}
                inn={pair[k] ?? { batting: bat }}
                label={labels[bat]}
                onChange={(v) => {
                  const next = sos.map((p) => [...p])
                  next[i][k] = { ...v, batting: bat }
                  onChange({ ...sheet, super_overs: next })
                }}
              />
            )
          })}
        </div>
      ))}
      <AddRemove canAdd canRemove={sos.length > 0} onAdd={() => onChange({ ...sheet, super_overs: [...sos, [{ batting: second }, { batting: first }]] })} onRemove={() => onChange({ ...sheet, super_overs: sos.slice(0, -1) })} what="Super Over" />
      <label className="flex items-center gap-2 text-xs mt-2">
        <input type="checkbox" checked={noResult} onChange={(e) => { const c = { ...sheet }; if (e.target.checked) c.no_result = ''; else delete c.no_result; onChange(c) }} />
        No result (match not completed)
      </label>
      {noResult && <input value={sheet.no_result} onChange={(e) => onChange({ ...sheet, no_result: e.target.value })} placeholder="Reason (required)" className={`${inputCls} w-full`} />}
      <SpecialBlock sheet={sheet} onChange={onChange} labels={labels} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Chess: one Swiss round of team matches (4 boards)
// ---------------------------------------------------------------------------

const RESULTS: GameResult[] = ['1-0', '½-½', '0-1', '1F-0F', '0F-1F', '0F-0F']

export function ChessRoundForm({ sheet, onChange, colleges, boards }: { sheet: Sheet; onChange: (s: Sheet) => void; colleges: College[]; boards: number }) {
  const pairings: any[] = sheet.pairings ?? []
  const setP = (i: number, p: any) => onChange({ ...sheet, pairings: pairings.map((x, j) => (j === i ? p : x)) })
  const used = new Set(pairings.flatMap((p) => [p.white, p.black]).filter(Boolean))
  return (
    <div className="space-y-2">
      <p className="text-xs text-[var(--color-muted)]">
        Copy the pairings from the FIDE Swiss software. Board results from the first-named (white) team&apos;s side: Win 1, Draw ½, Loss 0.
      </p>
      {pairings.map((p, i) => (
        <div key={i} className="border border-[var(--color-border)] rounded p-2 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <select value={p.white ?? ''} onChange={(e) => setP(i, { ...p, white: e.target.value })} className={`${inputCls} flex-1 min-w-40`}>
              <option value="">— team —</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id} disabled={used.has(c.id) && p.white !== c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="text-xs text-[var(--color-muted)]">vs</span>
            <select value={p.black ?? 'BYE'} onChange={(e) => setP(i, { ...p, black: e.target.value === 'BYE' ? null : e.target.value, boards: e.target.value === 'BYE' ? undefined : p.boards ?? Array.from({ length: boards }, () => ({ result: '½-½' })) })} className={`${inputCls} flex-1 min-w-40`}>
              <option value="BYE">BYE</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id} disabled={used.has(c.id) && p.black !== c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => onChange({ ...sheet, pairings: pairings.filter((_, j) => j !== i) })} className="text-[var(--color-muted)]">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
          {p.black && (
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: boards }, (_, b) => (
                <label key={b} className="text-[11px] text-[var(--color-muted)] flex items-center gap-1">
                  Board {b + 1}
                  <select value={p.boards?.[b]?.result ?? '½-½'} onChange={(e) => { const bs = [...(p.boards ?? Array.from({ length: boards }, () => ({ result: '½-½' })))]; bs[b] = { ...bs[b], result: e.target.value }; setP(i, { ...p, boards: bs }) }} className={inputCls}>
                    {RESULTS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
      <button type="button" onClick={() => onChange({ ...sheet, pairings: [...pairings, { white: '', black: null }] })} className="text-xs flex items-center gap-1 text-[var(--color-kslu-maroon)] hover:underline">
        <Plus className="w-3.5 h-3.5" /> Add pairing
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Athletics / cross country: results list
// ---------------------------------------------------------------------------

/** "1:58.40" or "58.4" → seconds; plain numbers stay as they are (metres for field events). */
export function parseMark(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  const m = t.match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/)
  if (!m) return NaN
  return (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2])
}

export function ResultsListForm({
  sheet,
  onChange,
  people,
  colleges,
  relay,
  markLabel,
}: {
  sheet: Sheet
  onChange: (s: Sheet) => void
  people: Person[]
  colleges: College[]
  relay?: boolean
  markLabel: string
}) {
  const rows: any[] = sheet.results ?? []
  const setRow = (i: number, r: any) => onChange({ ...sheet, results: rows.map((x, j) => (j === i ? r : x)) })
  const collegeName = (id: string) => colleges.find((c) => c.id === id)?.name ?? ''
  const byCollege = (cid: string) => people.filter((p) => p.college_id === cid)
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-[var(--color-muted)]">
        Athletes come from the colleges&apos; submitted eligibility proformas. Shared places skip the next (1, 2, 2, 4). {markLabel}.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] text-[var(--color-muted)] text-left">
              <th className="py-1 pr-2">Place</th>
              <th className="py-1 pr-2">{relay ? 'College / runners' : 'Athlete'}</th>
              <th className="py-1 pr-2">Mark</th>
              <th className="py-1 pr-2">Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="align-top border-t border-[var(--color-border)]">
                <td className="py-1 pr-2">
                  <input type="number" min={1} className={`${numCls} w-14`} value={show(r.place)} disabled={!!r.status} onChange={(e) => setRow(i, { ...r, place: num(e.target.value) })} />
                </td>
                <td className="py-1 pr-2 min-w-56">
                  {relay ? (
                    <div className="space-y-1">
                      <select value={r.college ?? ''} onChange={(e) => setRow(i, { ...r, college: e.target.value, athlete: `${collegeName(e.target.value)} relay`, members: [] })} className={`${inputCls} w-full`}>
                        <option value="">— college —</option>
                        {colleges.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      {r.college &&
                        [0, 1, 2, 3].map((k) => (
                          <select key={k} value={r.members?.[k] ?? ''} onChange={(e) => { const m = [...(r.members ?? [])]; m[k] = e.target.value; setRow(i, { ...r, members: m }) }} className={`${inputCls} w-full`}>
                            <option value="">— runner {k + 1} —</option>
                            {byCollege(r.college).map((p) => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                          </select>
                        ))}
                    </div>
                  ) : (
                    <select value={r.athlete ?? ''} onChange={(e) => { const p = people.find((x) => x.id === e.target.value); setRow(i, { ...r, athlete: e.target.value, college: p?.college_id ?? '' }) }} className={`${inputCls} w-full`}>
                      <option value="">— athlete —</option>
                      {colleges.map((c) => (
                        <optgroup key={c.id} label={c.name}>
                          {byCollege(c.id).map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  )}
                </td>
                <td className="py-1 pr-2">
                  <input
                    defaultValue={r.mark_text ?? (r.mark ?? '')}
                    disabled={!!r.status}
                    onChange={(e) => setRow(i, { ...r, mark_text: e.target.value, mark: parseMark(e.target.value) })}
                    className={`${inputCls} w-24`}
                    placeholder={markLabel.startsWith('Time') ? '1:58.40' : '6.42'}
                  />
                </td>
                <td className="py-1 pr-2">
                  <select value={r.status ?? ''} onChange={(e) => setRow(i, { ...r, status: e.target.value || undefined, place: e.target.value ? null : r.place, mark: e.target.value ? null : r.mark })} className={inputCls}>
                    <option value="">Finished</option>
                    <option value="DNS">DNS</option>
                    <option value="DNF">DNF</option>
                    <option value="DQ">DQ</option>
                    <option value="NM">NM</option>
                  </select>
                </td>
                <td className="py-1">
                  <button type="button" onClick={() => onChange({ ...sheet, results: rows.filter((_, j) => j !== i) })} className="text-[var(--color-muted)]">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => onChange({ ...sheet, results: [...rows, { athlete: '', college: '', place: rows.length + 1, mark: null }] })} className="text-xs flex items-center gap-1 text-[var(--color-kslu-maroon)] hover:underline">
        <Plus className="w-3.5 h-3.5" /> Add {relay ? 'team' : 'athlete'}
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Yoga: competitors × asanas × judges
// ---------------------------------------------------------------------------

export function YogaForm({ sheet, onChange, people, colleges, judges }: { sheet: Sheet; onChange: (s: Sheet) => void; people: Person[]; colleges: College[]; judges: number }) {
  const asanas: { name: string; optional?: boolean }[] = sheet.asana_list ?? [{ name: 'Asana 1' }]
  const comps: any[] = sheet.competitors ?? []
  const syncCompetitors = (list: typeof asanas, cs: any[]) =>
    cs.map((c) => ({ ...c, asanas: list.map((a, k) => ({ name: a.name, optional: !!a.optional, marks: c.asanas?.[k]?.marks ?? Array.from({ length: judges }, () => null) })) }))
  const setAsanas = (list: typeof asanas) => onChange({ ...sheet, asana_list: list, competitors: syncCompetitors(list, comps) })
  const setComp = (i: number, c: any) => onChange({ ...sheet, asana_list: asanas, competitors: comps.map((x, j) => (j === i ? c : x)) })
  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs text-[var(--color-muted)]">Asanas (tick optional ones, used to break ties). Judges mark each out of 10; highest and lowest are dropped.</p>
        <div className="flex flex-wrap gap-2 mt-1">
          {asanas.map((a, k) => (
            <div key={k} className="flex items-center gap-1 border border-[var(--color-border)] rounded px-1.5 py-0.5">
              <input value={a.name} onChange={(e) => setAsanas(asanas.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)))} className="text-sm w-28 outline-none" />
              <label className="text-[10px] flex items-center gap-0.5">
                <input type="checkbox" checked={!!a.optional} onChange={(e) => setAsanas(asanas.map((x, j) => (j === k ? { ...x, optional: e.target.checked } : x)))} /> opt
              </label>
              {asanas.length > 1 && (
                <button type="button" onClick={() => setAsanas(asanas.filter((_, j) => j !== k))} className="text-[var(--color-muted)] text-xs">✕</button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setAsanas([...asanas, { name: `Asana ${asanas.length + 1}` }])} className="text-xs text-[var(--color-kslu-maroon)] hover:underline">
            + asana
          </button>
        </div>
      </div>
      {comps.map((c, i) => (
        <div key={i} className="border border-[var(--color-border)] rounded p-2 space-y-1">
          <div className="flex items-center gap-2">
            <select value={c.id ?? ''} onChange={(e) => { const p = people.find((x) => x.id === e.target.value); setComp(i, { ...c, id: e.target.value, college: p?.college_id ?? '' }) }} className={`${inputCls} flex-1`}>
              <option value="">— competitor —</option>
              {colleges.map((col) => (
                <optgroup key={col.id} label={col.name}>
                  {people.filter((p) => p.college_id === col.id).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button type="button" onClick={() => onChange({ ...sheet, asana_list: asanas, competitors: comps.filter((_, j) => j !== i) })} className="text-[var(--color-muted)]">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
          {asanas.map((a, k) => (
            <div key={k} className="flex items-center gap-1.5 flex-wrap">
              <span className="w-28 text-xs text-[var(--color-muted)] truncate">{a.name}{a.optional ? ' (opt)' : ''}</span>
              {Array.from({ length: judges }, (_, j) => (
                <input
                  key={j}
                  type="number"
                  min={0}
                  max={10}
                  step={0.1}
                  className={`${numCls} w-14`}
                  value={show(c.asanas?.[k]?.marks?.[j])}
                  onChange={(e) => {
                    const list = syncCompetitors(asanas, [c])[0].asanas
                    list[k].marks[j] = num(e.target.value)
                    setComp(i, { ...c, asanas: list })
                  }}
                  aria-label={`Judge ${j + 1}`}
                />
              ))}
            </div>
          ))}
        </div>
      ))}
      <button type="button" onClick={() => onChange({ ...sheet, asana_list: asanas, competitors: [...comps, ...syncCompetitors(asanas, [{ id: '', college: '' }])] })} className="text-xs flex items-center gap-1 text-[var(--color-kslu-maroon)] hover:underline">
        <Plus className="w-3.5 h-3.5" /> Add competitor
      </button>
    </div>
  )
}
