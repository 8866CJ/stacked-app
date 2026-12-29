import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { api, cached, today, useRefreshOnFocus } from '@/lib/api'
import { undoable, UNDONE } from '@/lib/saves'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Loading, Num, Segmented, Skeleton } from '@/components/ui/kit'
import DeleteButton from '@/money/DeleteButton'
import { fmtW, toDisplay, toKg, type Unit } from '@/gym/units'
import { change, rollingAvg, type Entry } from './trend'

type Row = Entry & { id: number }

const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const RANGES = [[30, '30 days'], [90, '90 days'], [0, 'All']] as const
const PENDING = -1 // id of a new weigh-in the server hasn't numbered yet

export function WeightSkeleton() {
  return (
    <Loading>
      <div className="flex flex-col gap-6">
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-44 rounded-xl" />
        <Skeleton className="h-78 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </Loading>
  )
}

function Chart({ rows, unit, days }: { rows: Row[]; unit: Unit; days: number }) {
  const avg = useMemo(() => rollingAvg(rows), [rows])
  const cutoff = days ? Date.parse(today()) - days * 86400000 : -Infinity
  const pts = rows.map((r, i) => ({ t: Date.parse(r.date), w: toDisplay(r.weightKg, unit), a: toDisplay(avg[i].avgKg, unit), d: r.date })).filter((p) => p.t >= cutoff)
  // As tall as the chart, so changing the range moves nothing.
  if (pts.length < 2) return <p className="grid min-h-45 place-items-center text-center text-muted-foreground">Log at least two weigh-ins in this range to see a chart.</p>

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
  const [listError, setListError] = useState('')
  const [first] = useState(() => !cached('/api/progress/weights')) // entrance animations only when there was nothing to show
  const seq = useRef(0) // only the newest reload may land
  const writing = useRef(0) // saves and deletes in flight: an answer fetched meanwhile could undo them
  const [added] = useState(() => new Set<string>())

  const refresh = useCallback(async () => {
    const n = ++seq.current
    try {
      const [w, p] = await Promise.all([api<Row[]>('/api/progress/weights'), api<{ unit: Unit }>('/api/prefs')])
      if (n !== seq.current || writing.current) return
      setRows(w)
      setUnit(p.unit)
      setError('')
    } catch (e) {
      if (n === seq.current) setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    refresh()
  }, [refresh])
  useRefreshOnFocus(refresh)

  // One weigh-in per day: puts that day's row on screen, or takes it off, ahead of the server.
  const put = (day: string, row?: Row) =>
    setRows((list) => [...(list ?? []).filter((r) => r.date !== day), ...(row ? [row] : [])].sort((a, b) => a.date.localeCompare(b.date)))

  // Every write ends in a reload, which is what settles the numbers.
  async function write(fn: () => Promise<void>) {
    writing.current++
    seq.current++
    try {
      await fn()
    } finally {
      writing.current--
      refresh()
    }
  }

  async function remove(row: Row) {
    setListError('')
    setSaved(false)
    put(row.date)
    await write(async () => {
      try {
        await undoable(`${short(row.date)} weigh-in deleted`, () => api(`/api/progress/weights/${row.id}`, { method: 'DELETE' }))
      } catch (e) {
        put(row.date, row)
        if (e !== UNDONE) setListError(`Not deleted: ${e instanceof TypeError ? "can't reach the server." : (e as Error).message}`)
      }
    })
  }

  const avg = useMemo(() => rollingAvg(rows ?? []), [rows])
  if (!rows) return error ? <Alert>{error}</Alert> : <WeightSkeleton />

  const last = rows[rows.length - 1]
  const delta = change(avg, 30, today())
  const weight = typed ?? (last ? String(toDisplay(last.weightKg, unit)) : '')
  const date = picked ?? today()
  const exists = rows.some((r) => r.date === date)
  const newest = rows.slice().reverse()

  async function save(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaved(false)
    const v = Number(weight.trim())
    if (!weight.trim() || !Number.isFinite(v) || v <= 0) return setFormError('Enter your weight.')
    if (!date) return setFormError('Pick a date.')
    const kg = toKg(v, unit)
    if (kg < 20 || kg > 300) return setFormError(`Weight must be ${fmtW(20, unit)} to ${fmtW(300, unit)}.`)
    const before = rows?.find((r) => r.date === date)
    if (!before) added.add(date)
    setSaving(true)
    setFormError('')
    setTyped(null)
    put(date, { id: before?.id ?? PENDING, date, weightKg: kg })
    await write(async () => {
      try {
        put(date, await api<Row>('/api/progress/weights', { method: 'PUT', body: { date, weightKg: kg } }))
        setSaved(true)
      } catch (err) {
        put(date, before)
        setTyped((now) => now ?? weight)
        setFormError(`Not saved: ${err instanceof TypeError ? "can't reach the server." : (err as Error).message}`)
      } finally {
        setSaving(false)
      }
    })
  }

  return (
    <div className={first ? 'stagger flex flex-col gap-6' : 'flex flex-col gap-6'}>
      <Alert>{error}</Alert>

      <Card className="gap-2 p-4">
        {last ? (
          <>
            <p className="type-label text-muted-foreground">7-day average</p>
            <p className="type-display"><Num value={avg[avg.length - 1].avgKg} format={(kg) => fmtW(kg, unit)} /></p>
            {delta !== null && (
              <p className="tabular-nums">
                30-day change: <Num value={delta} format={(kg) => `${kg >= 0 ? '+' : '−'}${fmtW(Math.abs(kg), unit)}`} />
              </p>
            )}
            <p className="type-caption text-muted-foreground">Last weigh-in: {fmtW(last.weightKg, unit)} · {short(last.date)}</p>
          </>
        ) : (
          <p className="type-heading">Log your weight to start your trend.</p>
        )}
      </Card>

      <Card className="p-4">
        <form onSubmit={save} className="grid gap-2">
          <div className="flex items-center gap-2">
            <Input className="h-12 min-w-0 flex-1 text-center text-2xl font-semibold tabular-nums md:text-2xl" inputMode="decimal" placeholder="0" aria-label={`Weight in ${unit}`} value={weight} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} />
            <span className="text-muted-foreground">{unit}</span>
            <Button type="submit" className="h-12 w-24" disabled={saving}>{saving ? 'Saving…' : exists ? 'Update' : 'Save'}</Button>
          </div>
          <Alert>{formError}</Alert>
          <div className="relative">
            <details>
              <summary className="type-label press flex h-11 w-fit cursor-pointer list-none items-center rounded-lg text-muted-foreground underline underline-offset-4 [&::-webkit-details-marker]:hidden">
                {date && date !== today() ? `Logging for ${short(date)}` : 'Different day'}
              </summary>
              <div className="enter grid gap-1">
                <Input className="h-11" type="date" aria-label="Date" value={date} onChange={(e) => setPicked(e.target.value)} />
                {exists && <p className="type-caption text-muted-foreground">This replaces that day's entry.</p>}
              </div>
            </details>
            {/* Sits beside the line above, so showing it moves nothing */}
            <p role="status" className="type-caption pointer-events-none absolute top-0 right-0 flex h-11 items-center text-muted-foreground">
              {saved && <span className="enter">Saved</span>}
            </p>
          </div>
          <p className="type-caption text-muted-foreground">Weigh in each morning before eating. Watch the average.</p>
        </form>
      </Card>

      {rows.length > 1 && <Card className="gap-3 p-4">
        <Segmented label="Chart range" options={RANGES} value={days} onChange={setDays} />
        <Chart rows={rows} unit={unit} days={days} />
        <p className="type-caption text-muted-foreground">Dots are weigh-ins. The line is your 7-day average.</p>
      </Card>}

      <Card className="gap-2 p-4">
        <h2 className="type-heading">Entries</h2>
        <Alert>{listError}</Alert>
        {rows.length === 0 && <p className="text-muted-foreground">Nothing logged yet.</p>}
        {(all ? newest : newest.slice(0, 7)).map((r) => (
          <div key={r.date} className={added.has(r.date) ? 'enter flex items-center gap-2' : 'flex items-center gap-2'}>
            <span className="flex-1 text-muted-foreground">{short(r.date)}</span>
            <span className="type-label tabular-nums">{fmtW(r.weightKg, unit)}</span>
            {r.id === PENDING ? <span className="size-11 shrink-0" /> : <DeleteButton label="Delete entry" onDelete={() => remove(r)} />}
          </div>
        ))}
        {!all && rows.length > 7 && <Button variant="ghost" className="h-11" onClick={() => setAll(true)}>Show all</Button>}
      </Card>
    </div>
  )
}
