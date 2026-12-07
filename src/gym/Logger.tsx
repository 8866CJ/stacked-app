import { useEffect, useState } from 'react'
import { Check, Trophy, X } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { HowToButton } from './HowTo'
import { fmtDate, fmtW, toDisplay, toKg, type NewPr, type PlanExercise, type SetRow, type Unit, type Workout } from './units'

type Edit = { w?: string; r?: string }

export default function Logger({
  active,
  exercises,
  unit,
  onRest,
  onSaved,
  onEnded,
}: {
  active: Workout
  exercises: PlanExercise[]
  unit: Unit
  onRest: (sec: number) => void
  onSaved: () => Promise<void>
  onEnded: () => Promise<void>
}) {
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [prs, setPrs] = useState<Record<string, NewPr[]>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])

  const logged = (ex: string, n: number): SetRow | undefined => active.sets.find((s) => s.exercise === ex && s.setNo === n)
  const wVal = (e: PlanExercise, n: number): string => {
    const x = edits[`${e.key}:${n}`]?.w
    if (x !== undefined) return x
    const l = logged(e.key, n)
    if (l) return String(toDisplay(l.weightKg, unit))
    if (n > 1) return wVal(e, n - 1)
    return e.targetKg === null ? '' : String(toDisplay(e.targetKg, unit))
  }
  const rVal = (e: PlanExercise, n: number) => edits[`${e.key}:${n}`]?.r ?? String(logged(e.key, n)?.reps ?? e.reps)
  const edit = (k: string, patch: Edit) => setEdits((p) => ({ ...p, [k]: { ...p[k], ...patch } }))
  const setErr = (ex: string, msg: string) => setErrors((p) => ({ ...p, [ex]: msg }))
  const clearEdit = (k: string) =>
    setEdits((p) => {
      const { [k]: _, ...rest } = p
      return rest
    })

  async function save(e: PlanExercise, n: number) {
    const w = wVal(e, n).trim() === '' ? NaN : Number(wVal(e, n))
    const r = Number(rVal(e, n))
    if (!(w >= 0)) return setErr(e.key, 'Enter a weight of 0 or more.')
    if (!Number.isInteger(r) || r < 1 || r > 100) return setErr(e.key, 'Reps must be 1 to 100.')
    setErr(e.key, '')
    try {
      const res = await api<{ set: SetRow; prs: NewPr[] }>(`/api/gym/workouts/${active.id}/sets`, {
        method: 'POST',
        body: { exercise: e.key, setNo: n, weightKg: toKg(w, unit), reps: r },
      })
      setPrs((p) => ({ ...p, [e.key]: res.prs }))
      clearEdit(`${e.key}:${n}`)
      onRest(e.restSec)
      await onSaved()
    } catch (err) {
      setErr(e.key, (err as Error).message)
    }
  }

  async function undo(e: PlanExercise, s: SetRow) {
    try {
      await api(`/api/gym/sets/${s.id}`, { method: 'DELETE' })
      await onSaved()
    } catch (err) {
      setErr(e.key, (err as Error).message)
    }
  }

  async function end(path: string, method: 'POST' | 'DELETE') {
    try {
      await api(path, { method })
      await onEnded()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const prText = (p: NewPr) =>
    p.kind === 'weight' ? `New PR! ${fmtW(p.valueKg, unit)} × ${p.reps}` : `New est. 1-rep max: ${fmtW(p.valueKg, unit)}`

  return (
    <>
      <h2 className="text-lg font-medium">
        Workout {active.template} · {fmtDate(active.date)}
      </h2>

      {exercises.map((e) => (
        <Card key={e.key} className="gap-2 p-4">
          <div>
            <p className="font-medium">{e.name}</p>
            <p className="text-sm text-muted-foreground">
              {e.sets}×{e.reps} · rest {Math.round((e.restSec / 60) * 10) / 10} min
            </p>
          </div>
          <HowToButton e={e} />
          {Array.from({ length: e.sets }, (_, i) => i + 1).map((n) => {
            const l = logged(e.key, n)
            const k = `${e.key}:${n}`
            return (
              <div key={n} className="grid grid-cols-[1rem_1fr_4.5rem_2.75rem_2.75rem] items-center gap-2">
                <span className="text-sm text-muted-foreground">{n}</span>
                <Input
                  className="h-11"
                  inputMode="decimal"
                  aria-label={`${e.name} set ${n} weight (${unit})`}
                  placeholder={unit}
                  value={wVal(e, n)}
                  onChange={(ev) => edit(k, { w: ev.target.value })}
                />
                <Input
                  className="h-11"
                  inputMode="numeric"
                  aria-label={`${e.name} set ${n} reps`}
                  placeholder="reps"
                  value={rVal(e, n)}
                  onChange={(ev) => edit(k, { r: ev.target.value })}
                />
                <Button
                  variant={l ? 'default' : 'outline'}
                  className="size-11"
                  aria-label={l ? `Re-save ${e.name} set ${n}` : `Log ${e.name} set ${n}`}
                  onClick={() => save(e, n)}
                >
                  <Check />
                </Button>
                {l ? (
                  <Button variant="ghost" className="size-11" aria-label={`Undo ${e.name} set ${n}`} onClick={() => undo(e, l)}>
                    <X />
                  </Button>
                ) : (
                  <span />
                )}
              </div>
            )
          })}
          {errors[e.key] && <p role="alert" className="text-sm text-destructive">{errors[e.key]}</p>}
          {prs[e.key]?.map((p, i) => (
            <p key={i} className="flex items-center gap-2 text-sm font-medium text-yellow-500">
              <Trophy className="size-4" />
              {prText(p)}
            </p>
          ))}
        </Card>
      ))}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button className="h-11" onClick={() => end(`/api/gym/workouts/${active.id}/finish`, 'POST')}>Finish workout</Button>
      <Button
        variant={armed ? 'destructive' : 'ghost'}
        className={cn('h-11', !armed && 'text-muted-foreground')}
        onClick={() => (armed ? end(`/api/gym/workouts/${active.id}`, 'DELETE') : setArmed(true))}
      >
        {armed ? 'Tap again to discard' : 'Discard'}
      </Button>
    </>
  )
}
