import { useEffect, useRef, useState } from 'react'
import { Check, Trophy, X } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Alert, Bar, Burst, Stepper } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { Pictures, Steps } from './HowTo'
import { bestPrs, idle, perHand, prText, queued, title, toDisplay, toKg, fmtW, type NewPr, type PlanExercise, type Records, type SetRow, type Unit, type Workout } from './units'

type Edit = { w?: string; r?: string }

/** A set still on its way gets a time-based id, far above any database id, so it also sorts as the latest. */
const UNSAVED = 1e12
const kept = new Map<number, Records>() // records per workout, so they survive a tab switch
const problems = new Map<number, Record<string, string>>() // what failed per workout, so leaving the tab can't hide a lost set
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function PrNote({ name, list, at, unit }: { name: string; list: NewPr[]; at: number; unit: Unit }) {
  const [fresh] = useState(() => Date.now() - at < 1000) // celebrate once, not every time the card reopens
  return (
    <div role="status" className="enter type-label flex items-start gap-2 tabular-nums">
      <span className="relative grid size-5 shrink-0 place-items-center text-gold">
        <Trophy className={cn('size-5', fresh && 'pop')} />
        {fresh && <Burst />}
      </span>
      <div>
        <p>New record</p>
        <p className="type-caption text-muted-foreground">{prText(list[0], name, unit)}</p>
      </div>
    </div>
  )
}

export default function Logger({
  active,
  exercises,
  unit,
  onRest,
  onDirty,
  onSaved,
  onEnded,
}: {
  active: Workout
  exercises: PlanExercise[]
  unit: Unit
  onRest: (sec: number) => void
  /** A save is starting: any answer already on its way is out of date. */
  onDirty: () => void
  onSaved: () => Promise<void>
  /** Records when finished, null when discarded. */
  onEnded: (records: Records | null) => Promise<void>
}) {
  // The sets on screen. They move on the tap; the server's copy replaces them only while nothing is saving.
  const [sets, setSets] = useState(active.sets)
  const [seen, setSeen] = useState(active.sets)
  const [busy, setBusy] = useState(0)
  if (seen !== active.sets) {
    setSeen(active.sets)
    if (!busy) setSets(active.sets)
  }
  const [picked, setPicked] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [records, setRecords] = useState<Records>(() => kept.get(active.id) ?? {})
  const [errors, setErrors] = useState<Record<string, string>>(() => problems.get(active.id) ?? {})
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false)
  const [ending, setEnding] = useState<'finish' | 'discard' | null>(null)
  const [how, setHow] = useState<string | null>(null)
  const flying = useRef(0)
  const warned = useRef(false) // told about a lost set, so the next Finish goes through
  const lastLog = useRef(0)
  const ids = useRef(new Map<string, number>()) // set -> database id, for removing one that was still saving
  const rows = useRef(new Map<string, SetRow>()) // set -> the newest row logged here, so an old answer can't touch a newer one

  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])

  const setsOf = (e: PlanExercise) => sets.filter((s) => s.exercise === e.key).sort((a, b) => a.setNo - b.setNo)
  /** First missing set number, or null when every set is logged. */
  const nextSet = (e: PlanExercise) => Array.from({ length: e.sets }, (_, i) => i + 1).find((n) => !setsOf(e).some((s) => s.setNo === n)) ?? null
  const done = exercises.filter((e) => nextSet(e) === null).length
  const current = exercises.find((e) => e.key === picked) ?? exercises.find((e) => nextSet(e) !== null)

  // Keep the open card in view when it moves to another exercise (not on first show).
  const card = useRef<HTMLDivElement>(null)
  const shown = useRef(current?.key)
  useEffect(() => {
    if (shown.current !== current?.key) card.current?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' })
    shown.current = current?.key
  }, [current?.key])

  function setErr(ex: string, msg: string) {
    const next = { ...problems.get(active.id), [ex]: msg }
    problems.set(active.id, next)
    setErrors(next)
  }
  const edit = (k: string, patch: Edit) => setEdits((p) => ({ ...p, [k]: { ...p[k], ...patch } }))
  const wVal = (e: PlanExercise) => {
    const last = setsOf(e).sort((a, b) => b.id - a.id)[0]
    const kg = last ? last.weightKg : e.targetKg
    return edits[e.key]?.w ?? (kg === null ? '' : String(toDisplay(kg, unit)))
  }
  const rVal = (e: PlanExercise) => edits[e.key]?.r ?? String(e.reps)

  function record(k: string, list: NewPr[] | null) {
    const next = { ...kept.get(active.id) }
    if (list) next[k] = { list, at: Date.now() }
    else delete next[k]
    kept.set(active.id, next)
    setRecords(next)
  }

  /** Save in the background, in tap order. The screen has already moved. */
  function run(job: () => Promise<void>, rollBack: (message: string) => void) {
    onDirty()
    flying.current++
    setBusy((b) => b + 1)
    queued(job)
      .catch((err: Error) => {
        warned.current = false
        rollBack(err.message)
      })
      .finally(() => {
        setBusy((b) => b - 1)
        if (--flying.current === 0) onSaved()
      })
  }

  function log(e: PlanExercise, n: number) {
    // ponytail: the button turns into the next set at once, so a double tap would log two
    if (performance.now() - lastLog.current < 400) return
    const w = wVal(e).trim() === '' ? NaN : Number(wVal(e))
    const r = Number(rVal(e))
    if (!(w >= 0)) return setErr(e.key, 'Enter a weight of 0 or more.')
    if (!Number.isInteger(r) || r < 1 || r > 100) return setErr(e.key, 'Reps must be 1 to 100.')
    lastLog.current = performance.now()
    const k = `${e.key}|${n}`
    const typed = { w: wVal(e), r: rVal(e) }
    const row: SetRow = { id: Date.now(), exercise: e.key, name: e.name, setNo: n, weightKg: toKg(w, unit), reps: r }
    rows.current.set(k, row)
    setSets((list) => [...list, row])
    setEdits((p) => ({ ...p, [e.key]: {} }))
    setErr(e.key, '')
    onRest(e.restSec)
    const has = (x: PlanExercise, m: number) => (x.key === e.key && m === n) || setsOf(x).some((s) => s.setNo === m)
    const open = (x: PlanExercise) => Array.from({ length: x.sets }, (_, i) => i + 1).some((m) => !has(x, m))
    const i = exercises.indexOf(e)
    setPicked(open(e) ? e.key : ([...exercises.slice(i + 1), ...exercises.slice(0, i)].find(open)?.key ?? null))
    run(
      async () => {
        const res = await api<{ set: SetRow; prs: NewPr[] }>(`/api/gym/workouts/${active.id}/sets`, {
          method: 'POST',
          body: { exercise: e.key, setNo: n, weightKg: row.weightKg, reps: r },
        })
        ids.current.set(k, res.set.id)
        setSets((list) => list.map((s) => (s === row ? res.set : s)))
        if (rows.current.get(k) === row && res.prs.length) record(k, res.prs)
      },
      (message) => {
        if (rows.current.get(k) !== row) return
        setSets((list) => list.filter((s) => s !== row))
        setEdits((p) => ({ ...p, [e.key]: typed }))
        setPicked(e.key)
        setErr(e.key, `Set ${n} didn't save, so it was taken off. Log it again. (${message})`)
      },
    )
  }

  function undo(e: PlanExercise, s: SetRow) {
    const k = `${e.key}|${s.setNo}`
    const same = (x: SetRow) => x.exercise === s.exercise && x.setNo === s.setNo
    rows.current.delete(k)
    setPicked(e.key)
    setErr(e.key, '')
    setSets((list) => list.filter((x) => !same(x)))
    record(k, null)
    run(
      async () => {
        const id = s.id < UNSAVED ? s.id : ids.current.get(k) // no id: its save failed, nothing to remove
        if (id) await api(`/api/gym/sets/${id}`, { method: 'DELETE' })
        ids.current.delete(k)
      },
      (message) => {
        const id = s.id < UNSAVED ? s.id : ids.current.get(k)
        if (id) setSets((list) => (list.some(same) ? list : [...list, { ...s, id }]))
        setErr(e.key, `Couldn't remove set ${s.setNo}. (${message})`)
      },
    )
  }

  async function end(kind: 'finish' | 'discard') {
    setEnding(kind)
    setError('')
    await idle()
    const lost = Object.values(problems.get(active.id) ?? {}).some((m) => m.includes("didn't save"))
    if (kind === 'finish' && lost && !warned.current) {
      warned.current = true
      setEnding(null)
      return setError("A set didn't save. Log it again, or tap Finish once more to leave it out.")
    }
    try {
      await (kind === 'finish' ? api(`/api/gym/workouts/${active.id}/finish`, { method: 'POST' }) : api(`/api/gym/workouts/${active.id}`, { method: 'DELETE' }))
      await onEnded(kind === 'finish' ? (kept.get(active.id) ?? {}) : null)
      kept.delete(active.id)
      problems.delete(active.id)
    } catch (err) {
      setError((err as Error).message)
    }
    setEnding(null)
  }

  const prNote = (e: PlanExercise) => {
    const pr = bestPrs(records, e.key)
    return pr && <PrNote key={pr.at} name={e.name} list={pr.list} at={pr.at} unit={unit} />
  }

  const expanded = (e: PlanExercise) => {
    const n = nextSet(e)
    const small = e.slot === 'h_raise' || e.slot === 'h_curl'
    const step = (unit === 'lb' ? 5 : 2.5) / (small ? 2 : 1)
    return (
      <Card key={e.key} ref={card} className="enter scroll-mt-3 scroll-mb-28 gap-3 p-4">
        <h3 className="type-heading">{e.name}</h3>
        {prNote(e)}
        {e.howTo && <Pictures key={e.howTo.images.join()} images={e.howTo.images} name={e.name} compact />}
        <Button variant="ghost" className="h-11 self-center text-muted-foreground" aria-expanded={how === e.key} onClick={() => setHow(how === e.key ? null : e.key)}>
          {how === e.key ? 'Hide how to' : 'How to'}
        </Button>
        {how === e.key && <div className="enter"><Steps howTo={e.howTo} /></div>}
        {/* One spot per set from the start, so logging one never pushes the button down. */}
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: Math.max(e.sets, ...setsOf(e).map((s) => s.setNo)) }, (_, i) => {
            const s = setsOf(e).find((x) => x.setNo === i + 1)
            if (!s)
              return (
                <span key={i} aria-hidden className="type-caption grid min-h-11 min-w-34 place-items-center rounded-xl bg-muted text-muted-foreground">
                  Set {i + 1}
                </span>
              )
            return (
              <span key={i} className="enter type-label flex min-w-34 items-center justify-between rounded-xl bg-accent pl-3 text-accent-foreground tabular-nums">
                {fmtW(s.weightKg, unit)} x {s.reps}
                <Button variant="ghost" className="size-11" aria-label={`Remove ${e.name} set ${s.setNo}`} disabled={!!ending} onClick={() => undo(e, s)}>
                  <X />
                </Button>
              </span>
            )
          })}
        </div>
        {n !== null && (
          <>
            <div className="grid gap-2 min-[360px]:grid-cols-2">
              <Stepper label="Weight" suffix={unit} value={wVal(e)} step={step} onChange={(w) => edit(e.key, { w })} />
              <Stepper label="Reps" value={rVal(e)} step={1} min={1} decimal={false} onChange={(r) => edit(e.key, { r })} />
            </div>
            {perHand(active.place, e) && <p className="type-caption text-center text-muted-foreground">Weight is per dumbbell.</p>}
            {active.place === 'gym' && e.targetKg === null && (
              <p className="type-caption text-center text-muted-foreground">New lift? Start light, with clean form.</p>
            )}
            <Button className="h-14 w-full" disabled={!!ending} onClick={() => log(e, n)}>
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
          <h2 className="type-title">{title(active)}</h2>
          <p className="type-caption text-muted-foreground tabular-nums">{done} of {exercises.length} done</p>
        </div>
        <Bar value={done} max={exercises.length} label="Exercises done" />
      </div>

      <div className="flex flex-col gap-2">
        {exercises.map((e) =>
          e === current ? (
            expanded(e)
          ) : (
            <div key={e.key} className="rounded-xl bg-card ring-1 ring-foreground/10">
              <button type="button" onClick={() => setPicked(e.key)} className="press type-label flex min-h-14 w-full items-center justify-between gap-2 rounded-xl px-4 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className={cn(nextSet(e) === null && 'text-muted-foreground')}>{e.name}</span>
                {nextSet(e) === null ? (
                  <Check className="size-5 shrink-0 text-primary" strokeWidth={3} aria-label="Done" />
                ) : (
                  <span className="type-caption shrink-0 text-muted-foreground tabular-nums">{setsOf(e).length} of {e.sets} sets</span>
                )}
              </button>
              {bestPrs(records, e.key) && <div className="px-4 pb-3">{prNote(e)}</div>}
            </div>
          ),
        )}
      </div>

      <div className="grid gap-2">
        <Alert>{error}</Alert>
        <Button variant={done === exercises.length ? 'default' : 'outline'} className="h-14" disabled={!!ending} onClick={() => end('finish')}>
          {ending === 'finish' ? 'Finishing…' : 'Finish workout'}
        </Button>
        <Button
          variant={armed ? 'destructive' : 'ghost'}
          className={cn('h-11', !armed && 'text-muted-foreground')}
          disabled={!!ending}
          onClick={() => (armed ? end('discard') : setArmed(true))}
        >
          {ending === 'discard' ? 'Discarding…' : armed ? 'Tap again to discard' : 'Discard'}
        </Button>
      </div>
    </>
  )
}
