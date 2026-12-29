import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { api, cached, monday, today, useRefreshOnFocus } from '@/lib/api'
import { saving } from '@/lib/saves'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Alert, Loading, More, Segmented, Sheet, Skeleton } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import Logger from './Logger'
import { Pictures, Steps, SwapList, Thumb } from './HowTo'
import RestTimer from './RestTimer'
import Summary, { WeekDots, type Finished } from './Summary'
import { fmtDate, fmtW, idle, perHand, queued, title, type Place, type PlanExercise, type PrRow, type Records, type Setup, type Unit, type Workout } from './units'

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

// Days trained since Monday.
const weekCount = (history: Workout[]) => new Set(history.filter((w) => w.date >= monday(today())).map((w) => w.date)).size

/** The screen's shape while the first answer is on its way. */
export const GymSkeleton = ({ place = 'home' }: { place?: Place }) => (
  <Loading>
    <div className="flex flex-col gap-6">
      <Skeleton className="h-13" />
      <Skeleton className="h-44" />
      <Skeleton className={place === 'home' ? 'h-100' : 'h-84'} />
      <Skeleton className="h-14" />
    </div>
  </Loading>
)

function PlanRow({ e, detail, onOpen }: { e: PlanExercise; detail: string; onOpen: () => void }) {
  // Fades only when the move in this spot changes on screen (new bench, swap), never on first show.
  const [seen, setSeen] = useState({ key: e.key, changed: false })
  if (seen.key !== e.key) setSeen({ key: e.key, changed: true })
  return (
    <button type="button" onClick={onOpen} className="press flex min-h-16 items-center gap-3 rounded-lg p-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
      <span key={e.key} className={cn('flex min-w-0 flex-1 items-center gap-3', seen.changed && 'animate-[fade-in_0.2s_ease-out]')}>
        <Thumb src={e.howTo?.images[0]} />
        <span className="min-w-0 flex-1">
          <span className="type-label block">{e.name}</span>
          <span className="type-caption block text-muted-foreground tabular-nums">{detail}</span>
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
    </button>
  )
}

export default function GymTab() {
  const [place, setPlace] = useState<Place>(() => (localStorage.getItem('stacked.place') === 'gym' ? 'gym' : 'home'))
  const [state, setState] = useState(() => cached<State>(statePath(place)))
  const [history, setHistory] = useState(() => cached<Workout[]>('/api/gym/history'))
  const [prs, setPrs] = useState(() => cached<PrRow[]>('/api/gym/prs') ?? [])
  const [error, setError] = useState('')
  const [rest, setRest] = useState<{ end: number; total: number } | null>(null)
  const [openSlot, setOpenSlot] = useState<string | null>(null)
  const [want, setWant] = useState<Setup | null>(null) // bench tapped, plan for it not here yet
  const [starting, setStarting] = useState(false)
  const [summary, setSummary] = useState<Finished | null>(null)
  const [intro, setIntro] = useState(() => !cached<State>(statePath(place))) // rows arrive one by one on first load only
  const latest = useRef(0) // only the newest state request may apply
  const current = useRef(place) // the place showing now, for saves that finish after a switch
  const tap = useRef(0) // newest bench tap
  const setupSave = useRef<Promise<void>>(undefined)

  // Opened while sets logged earlier are still saving: the stored copy is behind, so nothing can be tapped until it's read again.
  const [behind, setBehind] = useState(saving)

  const loadState = useCallback(async () => {
    const n = ++latest.current
    await idle() // never read ahead of a save still on its way
    if (n !== latest.current) return
    try {
      const s = await api<State>(statePath(current.current))
      if (n !== latest.current) return
      setState(s)
      setWant(null)
      setBehind(false)
      setError('')
    } catch (e) {
      if (n === latest.current) setError((e as Error).message)
    }
  }, [])
  const loadAll = useCallback(async () => {
    const [, h] = await Promise.all([
      loadState(),
      idle()
        .then(() => Promise.all([api<Workout[]>('/api/gym/history'), api<PrRow[]>('/api/gym/prs')]))
        .then(
          ([h, p]) => { setHistory(h); setPrs(p); return h },
          (e: Error) => { setError(e.message); setHistory((old) => old ?? []); return null },
        ),
    ])
    // Warm the other place's cache, so the At home / Gym switch has nothing to wait for.
    idle().then(() => api(statePath(current.current === 'home' ? 'gym' : 'home'))).catch(() => {})
    return h
  }, [loadState])

  useEffect(() => {
    loadAll()
  }, [loadAll, place])
  useRefreshOnFocus(loadAll)

  const ready = !!state && !!history
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => setIntro(false), 500)
    return () => clearTimeout(t)
  }, [ready])

  function switchPlace(p: Place) {
    localStorage.setItem('stacked.place', p)
    current.current = p
    setPlace(p)
    // Without a cached answer, the old one stays up until the new one lands.
    const c = cached<State>(statePath(p))
    if (c) setState(c)
  }

  // The switch moves now; the three moves that depend on the bench follow when the server has the new plan.
  function pickSetup(setup: Setup) {
    if (starting) return
    const n = ++tap.current
    latest.current++ // an answer already on its way is older than this tap
    setWant(setup)
    setError('')
    const save = queued(async () => {
      if (n === tap.current) await api('/api/gym/setup', { method: 'PUT', body: { setup } }) // else a newer tap replaces this one
    })
    setupSave.current = save
    save.then(
      () => { if (n === tap.current) loadAll() },
      async (e: Error) => {
        if (n !== tap.current) return
        setupSave.current = undefined
        await loadAll() // the server says which bench it kept
        if (n !== tap.current) return
        setWant(null)
        setError(`That didn't save. ${e.message}`)
      },
    )
  }

  async function start() {
    setStarting(true)
    try {
      await setupSave.current // a bench change still saving: never start on the old one
      await idle()
      await api('/api/gym/workouts', { method: 'POST', body: { date: today(), place } })
      await loadState()
    } catch (e) {
      setError((e as Error).message)
    }
    setStarting(false)
  }

  if (!state || !history) return error ? <Alert>{error}</Alert> : <GymSkeleton place={place} />

  const { unit, active, plan } = state
  const stale = plan.place !== place
  const doneToday = history.some((w) => w.date === today())
  const week = weekCount(history)
  // ~30s of lifting plus the rest after each set, to the nearest 5 min
  const minutes = Math.round(plan.exercises.reduce((t, e) => t + e.sets * (30 + e.restSec), 0) / 300) * 5
  const detail = (e: PlanExercise) => {
    const weight = e.targetKg === null ? 'pick a weight' : `${fmtW(e.targetKg, unit)}${perHand(plan.place, e) ? ' each' : ''}${e.isStart ? ' to start' : ''}`
    return `${e.sets} x ${e.reps}, ${weight}`
  }
  const open = plan.exercises.find((e) => e.slot === openSlot)

  // Records when the workout was finished, null when it was discarded.
  async function ended(records: Records | null, id: number, exercises: PlanExercise[]) {
    setRest(null)
    const h = await loadAll()
    const workout = records && h?.find((w) => w.id === id) // gone when no sets were logged
    if (!h || !records || !workout?.sets.length) return
    const newDay = workout.date >= monday(today()) && !h.some((w) => w.id !== id && w.date === workout.date)
    setSummary({ workout, exercises, records, unit, week: weekCount(h), newDay })
  }

  return (
    <div className={cn('flex flex-col gap-6', rest && 'pb-24')}>
      {!active && <Segmented label="Where" options={[['home', 'At home'], ['gym', 'Gym']] as const} value={place} onChange={switchPlace} />}
      <Alert>{error}</Alert>

      {active ? (
        <div inert={behind} className={cn('flex flex-col gap-4 transition-opacity', behind && 'opacity-60')}>
        <Logger
          key={`${active.id}${unit}${behind}`}
          active={active}
          exercises={plan.exercises}
          unit={unit}
          onRest={(sec) => setRest({ end: Date.now() + sec * 1000, total: sec })}
          onDirty={() => latest.current++}
          onSaved={loadState}
          onEnded={(records) => ended(records, active.id, plan.exercises)}
        />
        </div>
      ) : (
        <>
          <Card className="gap-3 p-4">
            <div>
              <h2 className="type-title">{title(plan)}</h2>
              <p className="type-caption text-muted-foreground">About {minutes} min, {plan.exercises.length} moves</p>
            </div>
            <WeekDots week={week} />
            {doneToday && <p className="type-label text-primary">Done for today</p>}
            <Button variant={doneToday ? 'outline' : 'default'} className="h-14 w-full" disabled={stale || starting} onClick={start}>
              {starting ? 'Starting…' : doneToday ? 'Do another' : 'Start workout'}
            </Button>
          </Card>

          <div className="flex flex-col gap-3">
            <Card className={cn('gap-0 p-2', intro && 'stagger')}>
              {plan.exercises.map((e) => <PlanRow key={e.slot} e={e} detail={detail(e)} onOpen={() => setOpenSlot(e.slot)} />)}
            </Card>

            {plan.place === 'home' && (
              <div className="grid gap-2">
                <p className="type-label">What do you have?</p>
                <Segmented
                  label="What do you have?"
                  options={[['floor', 'Floor'], ['flat', 'Flat bench'], ['adjustable', 'Adjustable']] as const}
                  value={want ?? state.setup}
                  onChange={pickSetup}
                />
              </div>
            )}
          </div>
        </>
      )}

      <div className="flex flex-col gap-3">
        <More title="Personal records">
          {prs.length === 0 && <p className="type-caption text-muted-foreground">No records yet. Log a workout to set your first.</p>}
          {prs.map((p) => (
            <div key={p.exercise} className="tabular-nums">
              <div className="flex flex-wrap justify-between gap-x-2">
                <span className="type-label">{p.name}</span>
                {p.bestE1rmKg !== null && <span className="type-caption">Est. 1-rep max {fmtW(p.bestE1rmKg, unit)}</span>}
              </div>
              <p className="type-caption text-muted-foreground">
                {[...p.byReps].sort((a, b) => a.reps - b.reps).map((r) => `${r.reps} reps: ${fmtW(r.weightKg, unit)}`).join(' · ')}
              </p>
            </div>
          ))}
        </More>

        <More title="History">
          {history.length === 0 && <p className="type-caption text-muted-foreground">No finished workouts yet.</p>}
          {history.slice(0, 10).map((w) => (
            <div key={w.id} className="tabular-nums">
              <p className="type-label">
                {fmtDate(w.date)} · {w.place === 'home' ? 'At home' : `Workout ${w.template}`}
              </p>
              {summarize(w, unit).map((line) => (
                <p key={line} className="type-caption text-muted-foreground">{line}</p>
              ))}
            </div>
          ))}
        </More>
      </div>

      <p className="type-caption text-center text-muted-foreground">
        <a href="https://repdb.co" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">Exercise data by RepDB (repdb.co)</a>
      </p>

      {!active && open && (
        <Sheet title={open.name} onClose={() => setOpenSlot(null)}>
          <p className="text-muted-foreground tabular-nums">{detail(open)}</p>
          {plan.place === 'gym' && open.targetKg === null && <p className="type-caption text-muted-foreground">{NEW_LIFT}</p>}
          {open.howTo && <Pictures key={open.howTo.images.join()} images={open.howTo.images} name={open.name} />}
          <Steps howTo={open.howTo} />
          <SwapList key={open.slot} e={open} onSwapped={loadState} />
        </Sheet>
      )}

      {summary && <Summary {...summary} onClose={() => setSummary(null)} />}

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
