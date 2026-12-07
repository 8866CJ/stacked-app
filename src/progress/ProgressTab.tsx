import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import DeleteButton from '@/money/DeleteButton'
import { fmtW, toDisplay, toKg, type Unit } from '@/gym/units'
import { change, rollingAvg, type Entry } from './trend'

type Row = Entry & { id: number }

const today = () => new Date().toLocaleDateString('en-CA')
const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const RANGES = [['30 days', 30], ['90 days', 90], ['All', 0]] as const

function Chart({ rows, unit, days }: { rows: Row[]; unit: Unit; days: number }) {
  const avg = useMemo(() => rollingAvg(rows), [rows])
  const cutoff = days ? Date.parse(today()) - days * 86400000 : -Infinity
  const pts = rows.map((r, i) => ({ t: Date.parse(r.date), w: toDisplay(r.weightKg, unit), a: toDisplay(avg[i].avgKg, unit), d: r.date })).filter((p) => p.t >= cutoff)
  if (pts.length < 2) return <p className="text-sm text-muted-foreground">Log at least two weigh-ins in this range to see a chart.</p>

  const W = 320, H = 180, L = 34, R = 8, T = 10, B = 22
  const vals = pts.flatMap((p) => [p.w, p.a])
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(1, (hi - lo) * 0.1)
  const [min, max] = [lo - pad, hi + pad]
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R)
  const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 180 }} role="img" aria-label="Weight chart">
      <g className="fill-muted-foreground" fontSize="10">
        <text x={L - 4} y={y(max) + 8} textAnchor="end">{Math.round(max * 10) / 10}</text>
        <text x={L - 4} y={y(min)} textAnchor="end">{Math.round(min * 10) / 10}</text>
        <text x={L} y={H - 6}>{short(pts[0].d)}</text>
        <text x={W - R} y={H - 6} textAnchor="end">{short(pts[pts.length - 1].d)}</text>
      </g>
      {pts.map((p) => <circle key={p.d} cx={x(p.t)} cy={y(p.w)} r="2.5" className="fill-muted-foreground/50" />)}
      <polyline points={pts.map((p) => `${x(p.t)},${y(p.a)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className="text-primary" />
    </svg>
  )
}

export default function ProgressTab() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [unit, setUnit] = useState<Unit>('lb')
  const [error, setError] = useState('')
  const [weight, setWeight] = useState('')
  const [date, setDate] = useState(today())
  const [formError, setFormError] = useState('')
  const [days, setDays] = useState(30)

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

  async function save(e: FormEvent) {
    e.preventDefault()
    const v = Number(weight.trim())
    if (!weight.trim() || !Number.isFinite(v) || v <= 0) return setFormError('Enter your weight.')
    if (!date) return setFormError('Pick a date.')
    const kg = toKg(v, unit)
    if (kg < 20 || kg > 300) return setFormError(`Weight must be ${fmtW(20, unit)} to ${fmtW(300, unit)}.`)
    try {
      await api('/api/progress/weights', { method: 'PUT', body: { date, weightKg: kg } })
      setWeight('')
      setFormError('')
      await refresh()
    } catch (err) {
      setFormError((err as Error).message)
    }
  }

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
  const exists = rows.some((r) => r.date === date)

  return (
    <div className="flex flex-col gap-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <Card className="gap-1 p-4">
        {last ? (
          <>
            <p className="text-sm text-muted-foreground">7-day average</p>
            <p className="text-4xl font-bold tracking-tight">{fmtW(avg[avg.length - 1].avgKg, unit)}</p>
            <p className="text-sm text-muted-foreground">Last weigh-in: {fmtW(last.weightKg, unit)} · {short(last.date)}</p>
            {delta !== null && (
              <p className="text-sm text-muted-foreground">
                30-day change: {delta >= 0 ? '+' : '−'}{fmtW(Math.abs(delta), unit)}
              </p>
            )}
          </>
        ) : (
          <p className="font-medium">Log your weight to start your trend.</p>
        )}
      </Card>

      <Card className="p-4">
        <form onSubmit={save} className="grid gap-3">
          <Input className="h-11" inputMode="decimal" placeholder={`Weight (${unit})`} aria-label={`Weight in ${unit}`} value={weight} onChange={(e) => setWeight(e.target.value)} />
          <Input className="h-11" type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} />
          {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
          {exists && <p className="text-xs text-muted-foreground">This replaces that day's entry.</p>}
          <Button type="submit" className="h-11">{exists ? 'Update' : 'Save'}</Button>
          <p className="text-xs text-muted-foreground">
            Weigh in the morning before eating. Daily numbers jump around from water and food — the average is what counts.
          </p>
          <p className="text-xs text-muted-foreground">Units: change on the Gym tab.</p>
        </form>
      </Card>

      <Card className="p-4">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
          {RANGES.map(([label, d]) => (
            <button
              key={label}
              type="button"
              onClick={() => setDays(d)}
              aria-pressed={days === d}
              className={cn('h-11 rounded-md text-sm font-medium', days === d ? 'bg-background text-foreground shadow' : 'text-muted-foreground')}
            >
              {label}
            </button>
          ))}
        </div>
        <Chart rows={rows} unit={unit} days={days} />
        <p className="text-xs text-muted-foreground">Dots = daily weigh-ins. Line = 7-day average.</p>
      </Card>

      <Card className="gap-1 p-4">
        <h2 className="font-medium">Entries</h2>
        {rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing logged yet.</p>}
        {rows.slice(-30).reverse().map((r) => (
          <div key={r.id} className="flex items-center gap-2">
            <span className="flex-1 text-sm text-muted-foreground">{short(r.date)}</span>
            <span className="font-medium">{fmtW(r.weightKg, unit)}</span>
            <DeleteButton label="Delete entry" onDelete={() => remove(r.id)} />
          </div>
        ))}
      </Card>
    </div>
  )
}
