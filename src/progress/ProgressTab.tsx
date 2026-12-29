import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, cached, today, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Segmented } from '@/components/ui/kit'
import DeleteButton from '@/money/DeleteButton'
import { fmtW, toDisplay, toKg, type Unit } from '@/gym/units'
import { change, rollingAvg, type Entry } from './trend'

type Row = Entry & { id: number }

const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const RANGES = [[30, '30 days'], [90, '90 days'], [0, 'All']] as const

function Chart({ rows, unit, days }: { rows: Row[]; unit: Unit; days: number }) {
  const avg = useMemo(() => rollingAvg(rows), [rows])
  const cutoff = days ? Date.parse(today()) - days * 86400000 : -Infinity
  const pts = rows.map((r, i) => ({ t: Date.parse(r.date), w: toDisplay(r.weightKg, unit), a: toDisplay(avg[i].avgKg, unit), d: r.date })).filter((p) => p.t >= cutoff)
  if (pts.length < 2) return <p className="text-sm text-muted-foreground">Log at least two weigh-ins in this range to see a chart.</p>

  // The SVG stretches to fit, so labels are HTML to stay readable. Strokes don't scale.
  const W = 300, H = 160, P = 4
  const vals = pts.flatMap((p) => [p.w, p.a])
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(1, (hi - lo) * 0.1)
  const [min, max] = [lo - pad, hi + pad]
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t
  const x = (t: number) => P + ((t - t0) / (t1 - t0)) * (W - 2 * P)
  const y = (v: number) => P + (1 - (v - min) / (max - min)) * (H - 2 * P)
  const round = (v: number) => Math.round(v * 10) / 10
  const from = short(pts[0].d), to = short(pts[pts.length - 1].d)
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[11px] tabular-nums text-muted-foreground">
      <div aria-hidden className="flex flex-col justify-between text-right">
        <span>{round(max)}</span>
        <span>{round(min)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-40 w-full min-w-0" role="img" aria-label={`Weight from ${from} to ${to}. 7-day average went from ${round(pts[0].a)} to ${round(pts[pts.length - 1].a)} ${unit}.`}>
        {pts.map((p) => <path key={p.d} d={`M${x(p.t)} ${y(p.w)}h0`} stroke="currentColor" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="text-muted-foreground/50" />)}
        <polyline points={pts.map((p) => `${x(p.t)},${y(p.a)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="text-primary" />
      </svg>
      <div aria-hidden className="col-start-2 flex justify-between">
        <span>{from}</span>
        <span>{to}</span>
      </div>
    </div>
  )
}

export default function ProgressTab() {
  const [rows, setRows] = useState(() => cached<Row[]>('/api/progress/weights'))
  const [unit, setUnit] = useState<Unit>(() => cached<{ unit: Unit }>('/api/prefs')?.unit ?? 'lb')
  const [error, setError] = useState('')
  const [typed, setTyped] = useState<string | null>(null) // null = show the last weight
  const [picked, setPicked] = useState<string | null>(null) // null = today
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [days, setDays] = useState<number>(30)
  const [all, setAll] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const [w, p] = await Promise.all([api<Row[]>('/api/progress/weights'), api<{ unit: Unit }>('/api/prefs')])
      setRows(w)
      setUnit(p.unit)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    refresh()
  }, [refresh])
  useRefreshOnFocus(refresh)

  async function remove(id: number) {
    try {
      await api(`/api/progress/weights/${id}`, { method: 'DELETE' })
      await refresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const avg = useMemo(() => rollingAvg(rows ?? []), [rows])
  if (!rows) return <p className="text-sm text-muted-foreground">{error || 'Loading…'}</p>

  const last = rows[rows.length - 1]
  const delta = change(avg, 30, today())
  const weight = typed ?? (last ? String(toDisplay(last.weightKg, unit)) : '')
  const date = picked ?? today()
  const exists = rows.some((r) => r.date === date)
  const newest = rows.slice().reverse()

  async function save(e: FormEvent) {
    e.preventDefault()
    setSaved(false)
    const v = Number(weight.trim())
    if (!weight.trim() || !Number.isFinite(v) || v <= 0) return setFormError('Enter your weight.')
    if (!date) return setFormError('Pick a date.')
    const kg = toKg(v, unit)
    if (kg < 20 || kg > 300) return setFormError(`Weight must be ${fmtW(20, unit)} to ${fmtW(300, unit)}.`)
    setSaving(true)
    try {
      await api('/api/progress/weights', { method: 'PUT', body: { date, weightKg: kg } })
      setTyped(null)
      setFormError('')
      setSaved(true)
      await refresh()
    } catch (err) {
      setFormError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Alert>{error}</Alert>

      <Card className="gap-1 p-4">
        {last ? (
          <>
            <p className="text-muted-foreground">7-day average</p>
            <p className="text-4xl font-semibold tracking-tight tabular-nums">{fmtW(avg[avg.length - 1].avgKg, unit)}</p>
            {delta !== null && (
              <p className="tabular-nums">
                30-day change: {delta >= 0 ? '+' : '−'}{fmtW(Math.abs(delta), unit)}
              </p>
            )}
            <p className="text-xs text-muted-foreground">Last weigh-in: {fmtW(last.weightKg, unit)} · {short(last.date)}</p>
          </>
        ) : (
          <p className="font-medium">Log your weight to start your trend.</p>
        )}
      </Card>

      <Card className="p-4">
        <form onSubmit={save} className="grid gap-2">
          <div className="flex items-center gap-2">
            <Input className="h-12 min-w-0 flex-1 text-center text-2xl font-semibold tabular-nums md:text-2xl" inputMode="decimal" placeholder="0" aria-label={`Weight in ${unit}`} value={weight} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} />
            <span className="text-muted-foreground">{unit}</span>
            <Button type="submit" className="h-12 px-5 text-base" disabled={saving}>{exists ? 'Update' : 'Save'}</Button>
          </div>
          <Alert>{formError}</Alert>
          <p role="status" className="text-muted-foreground empty:hidden">{saved ? 'Saved' : ''}</p>
          <details>
            <summary className="flex h-11 cursor-pointer list-none items-center text-muted-foreground underline underline-offset-4 [&::-webkit-details-marker]:hidden">
              {date && date !== today() ? `Logging for ${short(date)}` : 'Different day'}
            </summary>
            <Input className="h-11" type="date" aria-label="Date" value={date} onChange={(e) => setPicked(e.target.value)} />
            {exists && <p className="mt-1 text-xs text-muted-foreground">This replaces that day's entry.</p>}
          </details>
          <p className="text-xs text-muted-foreground">Weigh in each morning before eating. Watch the average.</p>
        </form>
      </Card>

      {rows.length > 1 && <Card className="p-4">
        <Segmented label="Chart range" options={RANGES} value={days} onChange={setDays} />
        <Chart rows={rows} unit={unit} days={days} />
        <p className="text-xs text-muted-foreground">Dots are weigh-ins. The line is your 7-day average.</p>
      </Card>}

      <Card className="gap-1 p-4">
        <h2 className="font-medium">Entries</h2>
        {rows.length === 0 && <p className="text-muted-foreground">Nothing logged yet.</p>}
        {(all ? newest : newest.slice(0, 7)).map((r) => (
          <div key={r.id} className="flex items-center gap-2">
            <span className="flex-1 text-muted-foreground">{short(r.date)}</span>
            <span className="font-medium tabular-nums">{fmtW(r.weightKg, unit)}</span>
            <DeleteButton label="Delete entry" onDelete={() => remove(r.id)} />
          </div>
        ))}
        {!all && rows.length > 7 && <Button variant="ghost" className="h-11" onClick={() => setAll(true)}>Show all</Button>}
      </Card>
    </div>
  )
}
