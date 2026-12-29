import { useEffect, useRef, useState } from 'react'
import { Check, Trophy, X } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Alert, Bar, Stepper } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { Pictures, Steps } from './HowTo'
import { fmtW, perHand, title, toDisplay, toKg, type NewPr, type PlanExercise, type SetRow, type Unit, type Workout } from './units'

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
  const [picked, setPicked] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [pr, setPr] = useState<{ name: string; list: NewPr[] } | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [how, setHow] = useState<string | null>(null)

  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])

  const setsOf = (e: PlanExercise) => active.sets.filter((s) => s.exercise === e.key).sort((a, b) => a.setNo - b.setNo)
  /** First missing set number, or null when every set is logged. */
  const nextSet = (e: PlanExercise) => Array.from({ length: e.sets }, (_, i) => i + 1).find((n) => !setsOf(e).some((s) => s.setNo === n)) ?? null
  const done = exercises.filter((e) => nextSet(e) === null).length
  const current = exercises.find((e) => e.key === picked) ?? exercises.find((e) => nextSet(e) !== null)

  // Keep the open card in view when it moves to another exercise (not on first show).
  const card = useRef<HTMLDivElement>(null)
  const shown = useRef(current?.key)
  useEffect(() => {
    if (shown.current !== current?.key) card.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    shown.current = current?.key
  }, [current?.key])

  const setErr = (ex: string, msg: string) => setErrors((p) => ({ ...p, [ex]: msg }))
  const edit = (k: string, patch: Edit) => setEdits((p) => ({ ...p, [k]: { ...p[k], ...patch } }))
  const wVal = (e: PlanExercise) => {
    const last = setsOf(e).sort((a, b) => b.id - a.id)[0]
    const kg = last ? last.weightKg : e.targetKg
    return edits[e.key]?.w ?? (kg === null ? '' : String(toDisplay(kg, unit)))
  }
  const rVal = (e: PlanExercise) => edits[e.key]?.r ?? String(e.reps)

  async function save(e: PlanExercise, n: number) {
    const w = wVal(e).trim() === '' ? NaN : Number(wVal(e))
    const r = Number(rVal(e))
    if (!(w >= 0)) return setErr(e.key, 'Enter a weight of 0 or more.')
    if (!Number.isInteger(r) || r < 1 || r > 100) return setErr(e.key, 'Reps must be 1 to 100.')
    setErr(e.key, '')
    setSaving(true)
    setPicked(e.key)
    try {
      const res = await api<{ set: SetRow; prs: NewPr[] }>(`/api/gym/workouts/${active.id}/sets`, {
        method: 'POST',
        body: { exercise: e.key, setNo: n, weightKg: toKg(w, unit), reps: r },
      })
      setPr(res.prs.length ? { name: e.name, list: res.prs } : null)
      const last = Array.from({ length: e.sets }, (_, i) => i + 1).every((m) => m === n || setsOf(e).some((s) => s.setNo === m))
      onRest(e.restSec)
      await onSaved()
      setEdits((p) => ({ ...p, [e.key]: {} }))
      if (last) {
        const i = exercises.indexOf(e)
        setPicked([...exercises.slice(i + 1), ...exercises.slice(0, i)].find((x) => nextSet(x) !== null)?.key ?? null)
      }
    } catch (err) {
      setErr(e.key, (err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function undo(e: PlanExercise, s: SetRow) {
    setPicked(e.key)
    try {
      await api(`/api/gym/sets/${s.id}`, { method: 'DELETE' })
      setPr(null)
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

  const prNote = pr && (
    <div role="status" className="flex items-start gap-2 rounded-xl bg-accent p-3 text-sm font-medium text-accent-foreground">
      <Trophy className="size-5 shrink-0" />
      <div className="tabular-nums">
        {pr.list.map((p, i) => (
          <p key={i}>
            {p.kind === 'weight' ? `New record, ${pr.name}: ${fmtW(p.valueKg, unit)} x ${p.reps}` : `New est. 1-rep max, ${pr.name}: ${fmtW(p.valueKg, unit)}`}
          </p>
        ))}
      </div>
    </div>
  )

  const expanded = (e: PlanExercise) => {
    const n = nextSet(e)
    const small = e.slot === 'h_raise' || e.slot === 'h_curl'
    const step = (unit === 'lb' ? 5 : 2.5) / (small ? 2 : 1)
    return (
      <Card key={e.key} ref={card} className="scroll-mb-28 scroll-mt-3 gap-3 p-4">
        <h3 className="text-xl font-semibold tracking-tight">{e.name}</h3>
        {prNote}
        {e.howTo && <Pictures key={e.howTo.images.join()} images={e.howTo.images} name={e.name} compact />}
        <Button variant="ghost" className="h-11 self-center text-muted-foreground" aria-expanded={how === e.key} onClick={() => setHow(how === e.key ? null : e.key)}>
          {how === e.key ? 'Hide how to' : 'How to'}
        </Button>
        {how === e.key && <Steps howTo={e.howTo} />}
        {setsOf(e).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {setsOf(e).map((s) => (
              <span key={s.id} className="flex items-center rounded-xl bg-accent pl-3 text-sm font-medium tabular-nums text-accent-foreground">
                {fmtW(s.weightKg, unit)} x {s.reps}
                <Button variant="ghost" className="size-11" aria-label={`Remove ${e.name} set ${s.setNo}`} disabled={saving} onClick={() => undo(e, s)}>
                  <X />
                </Button>
              </span>
            ))}
          </div>
        )}
        {n !== null && (
          <>
            <div className="grid gap-2 min-[360px]:grid-cols-2">
              <Stepper label="Weight" suffix={unit} value={wVal(e)} step={step} onChange={(w) => edit(e.key, { w })} />
              <Stepper label="Reps" value={rVal(e)} step={1} min={1} decimal={false} onChange={(r) => edit(e.key, { r })} />
            </div>
            {perHand(active.place, e) && <p className="text-center text-xs text-muted-foreground">Weight is per dumbbell.</p>}
            {active.place === 'gym' && e.targetKg === null && setsOf(e).length === 0 && (
              <p className="text-center text-xs text-muted-foreground">New lift? Start light, with clean form.</p>
            )}
            <Button className="h-14 w-full text-base" disabled={saving} onClick={() => save(e, n)}>
              Log set {n} of {e.sets}
            </Button>
          </>
        )}
        <Alert>{errors[e.key]}</Alert>
      </Card>
    )
  }

  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <h2 className="text-2xl font-semibold tracking-tight">{title(active)}</h2>
          <p className="text-sm tabular-nums text-muted-foreground">{done} of {exercises.length} done</p>
        </div>
        <Bar value={done} max={exercises.length} label="Exercises done" />
      </div>

      <div className="flex flex-col gap-2">
        {exercises.map((e) =>
          e === current ? (
            expanded(e)
          ) : (
            <button key={e.key} type="button" disabled={saving} onClick={() => setPicked(e.key)} className="flex min-h-14 items-center justify-between gap-2 rounded-xl bg-card px-4 py-2 text-left font-medium outline-none ring-1 ring-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/50">
              <span className={cn(nextSet(e) === null && 'text-muted-foreground')}>{e.name}</span>
              {nextSet(e) === null ? (
                <Check className="size-5 shrink-0 text-primary" strokeWidth={3} aria-label="Done" />
              ) : (
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{setsOf(e).length} of {e.sets} sets</span>
              )}
            </button>
          ),
        )}
      </div>

      {!current && prNote}
      <Alert>{error}</Alert>
      <Button variant={done === exercises.length ? 'default' : 'outline'} className="h-14 text-base" disabled={saving} onClick={() => end(`/api/gym/workouts/${active.id}/finish`, 'POST')}>
        Finish workout
      </Button>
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
