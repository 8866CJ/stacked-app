import { useCallback, useEffect, useState } from 'react'
import { api, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import Logger from './Logger'
import { HowToButton, SwapButton } from './HowTo'
import RestTimer from './RestTimer'
import { fmtDate, fmtW, toDisplay, type PlanExercise, type PrRow, type Unit, type Workout } from './units'

type State = { unit: Unit; active: Workout | null; plan: { template: 'A' | 'B'; exercises: PlanExercise[] } }

const today = () => new Date().toLocaleDateString('en-CA')

// "Back Squat 3×5 @ 95 lb": set count × most common reps @ top weight
function summarize(w: Workout, unit: Unit) {
  const names = new Map<string, typeof w.sets>()
  for (const s of w.sets) names.set(s.name, [...(names.get(s.name) ?? []), s])
  return [...names].map(([name, sets]) => {
    const counts = new Map<number, number>()
    for (const s of sets) counts.set(s.reps, (counts.get(s.reps) ?? 0) + 1)
    const reps = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]
    return `${name} ${sets.length}×${reps} @ ${fmtW(Math.max(...sets.map((s) => s.weightKg)), unit)}`
  })
}

export default function GymTab() {
  const [state, setState] = useState<State | null>(null)
  const [history, setHistory] = useState<Workout[]>([])
  const [prs, setPrs] = useState<PrRow[]>([])
  const [error, setError] = useState('')
  const [restEnd, setRestEnd] = useState<number | null>(null)

  const loadState = useCallback(async () => {
    try {
      setState(await api<State>('/api/gym/state'))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  const loadAll = useCallback(async () => {
    try {
      const [s, h, p] = await Promise.all([api<State>('/api/gym/state'), api<Workout[]>('/api/gym/history'), api<PrRow[]>('/api/gym/prs')])
      setState(s)
      setHistory(h)
      setPrs(p)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])
  useRefreshOnFocus(loadAll)

  async function setUnit(unit: Unit) {
    try {
      await api('/api/prefs', { method: 'PUT', body: { unit } })
      await loadState()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function start() {
    try {
      await api('/api/gym/workouts', { method: 'POST', body: { date: today() } })
      await loadState()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  if (!state) return <p className="text-sm text-muted-foreground">{error || 'Loading…'}</p>

  const { unit, active, plan } = state
  return (
    <div className={cn('flex flex-col gap-4', restEnd !== null && 'pb-24')}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(['lb', 'kg'] as const).map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => setUnit(u)}
            aria-pressed={unit === u}
            className={cn('h-11 rounded-md text-sm font-medium', unit === u ? 'bg-background text-foreground shadow' : 'text-muted-foreground')}
          >
            {u}
          </button>
        ))}
      </div>

      {active ? (
        <Logger
          key={`${active.id}${unit}`}
          active={active}
          exercises={plan.exercises}
          unit={unit}
          onRest={(sec) => setRestEnd(Date.now() + sec * 1000)}
          onSaved={loadState}
          onEnded={async () => {
            setRestEnd(null)
            await loadAll()
          }}
        />
      ) : (
        <Card className="gap-2 p-4">
          <h2 className="font-medium">Next up: Workout {plan.template}</h2>
          {plan.exercises.map((e) => (
            <div key={e.key} className="flex flex-col gap-1">
              <p className="text-sm">
                {e.name} — {e.sets}×{e.reps} {e.targetKg === null ? '· pick a starting weight' : `@ ${fmtW(e.targetKg, unit)}`}
              </p>
              {/* Buttons sit side by side; any opened panel wraps to its own full-width row. */}
              <div className="flex flex-wrap gap-2 [&>*:not(button)]:basis-full">
                <HowToButton e={e} />
                <SwapButton e={e} onSwapped={loadState} />
              </div>
            </div>
          ))}
          {plan.exercises.some((e) => e.targetKg === null) && (
            <p className="text-sm text-muted-foreground">
              New lift? Start light: the empty bar (45 lb / 20 kg) or a weight you can do with clean form. It goes up automatically when you hit all your reps.
            </p>
          )}
          <Button className="mt-2 h-11" onClick={start}>Start workout</Button>
        </Card>
      )}

      <Card className="gap-2 p-4">
        <h2 className="font-medium">Personal records</h2>
        {prs.length === 0 && <p className="text-sm text-muted-foreground">No PRs yet. Log a workout to set your first.</p>}
        {prs.map((p) => (
          <div key={p.exercise}>
            <div className="flex justify-between gap-2">
              <span>{p.name}</span>
              {p.bestE1rmKg !== null && <span className="text-sm">Best est. 1RM: {fmtW(p.bestE1rmKg, unit)}</span>}
            </div>
            <p className="text-xs text-muted-foreground">
              {[...p.byReps].sort((a, b) => a.reps - b.reps).map((r) => `${r.reps} reps: ${toDisplay(r.weightKg, unit)}`).join(' · ')}
            </p>
          </div>
        ))}
      </Card>

      <Card className="gap-2 p-4">
        <h2 className="font-medium">History</h2>
        {history.length === 0 && <p className="text-sm text-muted-foreground">No finished workouts yet.</p>}
        {history.slice(0, 10).map((w) => (
          <div key={w.id}>
            <p className="text-sm font-medium">
              {fmtDate(w.date)} · Workout {w.template}
            </p>
            {summarize(w, unit).map((line) => (
              <p key={line} className="text-xs text-muted-foreground">{line}</p>
            ))}
          </div>
        ))}
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        <a href="https://repdb.co" target="_blank" rel="noreferrer" className="underline">Exercise data by RepDB (repdb.co)</a>
      </p>

      {restEnd !== null && (
        <RestTimer
          end={restEnd}
          onExtend={() => setRestEnd(Math.max(restEnd, Date.now()) + 30000)}
          onClose={() => setRestEnd(null)}
        />
      )}
    </div>
  )
}
