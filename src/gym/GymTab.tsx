import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { api, cached, monday, today, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Alert, More, Segmented, Sheet } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import Logger from './Logger'
import { Pictures, Steps, SwapList } from './HowTo'
import RestTimer from './RestTimer'
import { fmtDate, fmtW, perHand, title, type Place, type PlanExercise, type PrRow, type Setup, type Unit, type Workout } from './units'

type State = { unit: Unit; setup: Setup; active: Workout | null; plan: { place: Place; template: 'A' | 'B'; exercises: PlanExercise[] } }

const statePath = (p: Place) => `/api/gym/state?place=${p}`
const NEW_LIFT = 'New lift? Start light: the empty bar (45 lb / 20 kg) or a weight you can do with clean form.'

// "Back Squat 3 x 5, 95 lb": set count x most common reps, top weight
function summarize(w: Workout, unit: Unit) {
  const names = new Map<string, typeof w.sets>()
  for (const s of w.sets) names.set(s.name, [...(names.get(s.name) ?? []), s])
  return [...names].map(([name, sets]) => {
    const counts = new Map<number, number>()
    for (const s of sets) counts.set(s.reps, (counts.get(s.reps) ?? 0) + 1)
    const reps = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]
    return `${name} ${sets.length} x ${reps}, ${fmtW(Math.max(...sets.map((s) => s.weightKg)), unit)}`
  })
}

export default function GymTab() {
  const [place, setPlace] = useState<Place>(() => (localStorage.getItem('stacked.place') === 'gym' ? 'gym' : 'home'))
  const [state, setState] = useState(() => cached<State>(statePath(place)))
  const [history, setHistory] = useState(() => cached<Workout[]>('/api/gym/history') ?? [])
  const [prs, setPrs] = useState(() => cached<PrRow[]>('/api/gym/prs') ?? [])
  const [error, setError] = useState('')
  const [rest, setRest] = useState<{ end: number; total: number } | null>(null)
  const [openSlot, setOpenSlot] = useState<string | null>(null)
  const latest = useRef(0) // only the newest state request may apply
  const current = useRef(place) // the place showing now, for saves that finish after a switch

  const loadState = useCallback(async () => {
    const n = ++latest.current
    try {
      const s = await api<State>(statePath(current.current))
      if (n !== latest.current) return
      setState(s)
      setError('')
    } catch (e) {
      if (n === latest.current) setError((e as Error).message)
    }
  }, [])
  const loadAll = useCallback(async () => {
    await Promise.all([
      loadState(),
      Promise.all([api<Workout[]>('/api/gym/history'), api<PrRow[]>('/api/gym/prs')]).then(
        ([h, p]) => { setHistory(h); setPrs(p) },
        (e: Error) => setError(e.message),
      ),
    ])
  }, [loadState])

  useEffect(() => {
    loadAll()
  }, [loadAll, place])
  useRefreshOnFocus(loadAll)

  function switchPlace(p: Place) {
    localStorage.setItem('stacked.place', p)
    current.current = p
    setPlace(p)
    // Without a cached answer, the old one stays up until the new one lands.
    const c = cached<State>(statePath(p))
    if (c) setState(c)
  }

  async function send(path: string, method: 'POST' | 'PUT', body: unknown) {
    try {
      await api(path, { method, body })
      await loadState()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  if (!state) return <p className="text-sm text-muted-foreground">{error || 'Loading…'}</p>

  const { unit, active, plan } = state
  const stale = plan.place !== place
  const doneToday = history.some((w) => w.date === today())
  const week = new Set(history.filter((w) => w.date >= monday(today())).map((w) => w.date)).size
  // ~30s of lifting plus the rest after each set, to the nearest 5 min
  const minutes = Math.round(plan.exercises.reduce((t, e) => t + e.sets * (30 + e.restSec), 0) / 300) * 5
  const detail = (e: PlanExercise) => {
    const weight = e.targetKg === null ? 'pick a weight' : `${fmtW(e.targetKg, unit)}${perHand(plan.place, e) ? ' each' : ''}${e.isStart ? ' to start' : ''}`
    return `${e.sets} x ${e.reps}, ${weight}`
  }
  const open = plan.exercises.find((e) => e.slot === openSlot)

  return (
    <div className={cn('flex flex-col gap-4', rest && 'pb-24')}>
      {!active && <Segmented label="Where" options={[['home', 'At home'], ['gym', 'Gym']] as const} value={place} onChange={switchPlace} />}
      <Alert>{error}</Alert>

      {active ? (
        <Logger
          key={`${active.id}${unit}`}
          active={active}
          exercises={plan.exercises}
          unit={unit}
          onRest={(sec) => setRest({ end: Date.now() + sec * 1000, total: sec })}
          onSaved={loadState}
          onEnded={async () => {
            setRest(null)
            await loadAll()
          }}
        />
      ) : (
        <>
          <Card className="gap-3 p-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">{title(plan)}</h2>
              <p className="text-muted-foreground">About {minutes} min, {plan.exercises.length} moves</p>
            </div>
            <div className="flex items-center gap-2">
              {[0, 1, 2].map((i) => <span key={i} aria-hidden className={cn('size-3 rounded-full', i < week ? 'bg-primary' : 'bg-muted')} />)}
              <span className="ml-1 tabular-nums text-muted-foreground">{week} of 3 this week</span>
            </div>
            {doneToday && <p className="font-medium text-primary">Done for today</p>}
            <Button variant={doneToday ? 'outline' : 'default'} className="h-14 w-full text-base" disabled={stale} onClick={() => send('/api/gym/workouts', 'POST', { date: today(), place })}>
              {doneToday ? 'Do another' : 'Start workout'}
            </Button>
          </Card>

          <Card className="gap-0 p-2">
            {plan.exercises.map((e) => (
              <button key={e.slot} type="button" onClick={() => setOpenSlot(e.slot)} className="flex min-h-16 items-center gap-3 rounded-lg p-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                {e.howTo?.images[0] ? <img src={e.howTo.images[0]} alt="" className="size-12 shrink-0 rounded-lg bg-muted object-contain" /> : <span className="size-12 shrink-0 rounded-lg bg-muted" />}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{e.name}</span>
                  <span className="block tabular-nums text-muted-foreground">{detail(e)}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </Card>

          {plan.place === 'home' && (
            <div className="grid gap-2">
              <p className="text-sm text-muted-foreground">What do you have?</p>
              <Segmented
                label="What do you have?"
                options={[['floor', 'Floor'], ['flat', 'Flat bench'], ['adjustable', 'Adjustable']] as const}
                value={state.setup}
                onChange={(setup) => send('/api/gym/setup', 'PUT', { setup })}
              />
            </div>
          )}
        </>
      )}

      <More title="Personal records">
        {prs.length === 0 && <p className="text-sm text-muted-foreground">No records yet. Log a workout to set your first.</p>}
        {prs.map((p) => (
          <div key={p.exercise} className="tabular-nums">
            <div className="flex flex-wrap justify-between gap-x-2">
              <span className="font-medium">{p.name}</span>
              {p.bestE1rmKg !== null && <span className="text-sm">Est. 1-rep max {fmtW(p.bestE1rmKg, unit)}</span>}
            </div>
            <p className="text-xs text-muted-foreground">
              {[...p.byReps].sort((a, b) => a.reps - b.reps).map((r) => `${r.reps} reps: ${fmtW(r.weightKg, unit)}`).join(' · ')}
            </p>
          </div>
        ))}
      </More>

      <More title="History">
        {history.length === 0 && <p className="text-sm text-muted-foreground">No finished workouts yet.</p>}
        {history.slice(0, 10).map((w) => (
          <div key={w.id} className="tabular-nums">
            <p className="text-sm font-medium">
              {fmtDate(w.date)} · {w.place === 'home' ? 'At home' : `Workout ${w.template}`}
            </p>
            {summarize(w, unit).map((line) => (
              <p key={line} className="text-xs text-muted-foreground">{line}</p>
            ))}
          </div>
        ))}
      </More>

      <p className="text-center text-xs text-muted-foreground">
        <a href="https://repdb.co" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">Exercise data by RepDB (repdb.co)</a>
      </p>

      {!active && open && (
        <Sheet title={open.name} onClose={() => setOpenSlot(null)}>
          <p className="tabular-nums text-muted-foreground">{detail(open)}</p>
          {plan.place === 'gym' && open.targetKg === null && <p className="text-sm text-muted-foreground">{NEW_LIFT}</p>}
          {open.howTo && <Pictures key={open.howTo.images.join()} images={open.howTo.images} name={open.name} />}
          <Steps howTo={open.howTo} />
          <SwapList key={open.slot} e={open} onSwapped={loadState} />
        </Sheet>
      )}

      {rest && (
        <RestTimer
          end={rest.end}
          total={rest.total}
          onExtend={() => setRest({ end: Math.max(rest.end, Date.now()) + 30000, total: Math.max(0, Math.ceil((rest.end - Date.now()) / 1000)) + 30 })}
          onClose={() => setRest(null)}
        />
      )}
    </div>
  )
}
