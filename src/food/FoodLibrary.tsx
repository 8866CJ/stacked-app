import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, cached, money, today } from '@/lib/api'
import { undoable, UNDONE } from '@/lib/saves'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, Loading, More, Skeleton } from '@/components/ui/kit'
import DeleteButton from '@/money/DeleteButton'
import { cn } from '@/lib/utils'
import ProductSheet from './ProductSheet'
import { fmtDay, inOrder, num, r, type Food, type Targets } from './types'

const FIELDS = [
  ['name', 'Name'],
  ['serving', 'Serving, like 1 cup'],
  ['cal', 'Calories'],
  ['protein', 'Protein (g)'],
  ['fat', 'Fat (g)'],
  ['carbs', 'Carbs (g)'],
  ['price', 'Price per serving ($)'],
] as const
type Draft = Record<(typeof FIELDS)[number][0], string>
const blank: Draft = { name: '', serving: '', cal: '', protein: '', fat: '', carbs: '', price: '' }

function FoodForm({ initial, submitLabel, onSave, onCancel }: {
  initial: Draft
  submitLabel: string
  onSave: (body: object) => Promise<void>
  onCancel?: () => void
}) {
  const [d, setD] = useState(initial)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const [cal, protein, fat, carbs, price] = [d.cal, d.protein, d.fat, d.carbs, d.price].map(num)
    if (!d.name.trim() || !d.serving.trim()) return setError('Name and serving are required.')
    if ([cal, protein, fat, carbs, price].some((n) => n === null)) return setError('Numbers must be 0 or more.')
    setSaving(true)
    try {
      await onSave({ name: d.name.trim(), serving: d.serving.trim(), cal, protein, fat, carbs, priceCents: Math.round(price! * 100), date: today() })
      setError('')
      if (!onCancel) setD(blank)
    } catch (err) {
      setError((err as Error).message)
    }
    setSaving(false)
  }

  return (
    <form onSubmit={submit} className="grid gap-2">
      {FIELDS.map(([k, label]) => (
        <label key={k} className="type-label grid gap-1">
          {label}
          <Input
            className="h-11"
            inputMode={k === 'name' || k === 'serving' ? undefined : 'decimal'}
            value={d[k]}
            onChange={(e) => setD({ ...d, [k]: e.target.value })}
          />
        </label>
      ))}
      <Alert>{error}</Alert>
      <div className="flex gap-2">
        <Button type="submit" className="h-11 flex-1" disabled={saving}>{saving ? (onCancel ? 'Saving…' : 'Adding…') : submitLabel}</Button>
        {onCancel && <Button type="button" variant="outline" className="h-11" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  )
}

function Price({ f }: { f: Food }) {
  const [hist, setHist] = useState<{ date: string; priceCents: number }[] | null>(null)
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (show) api<{ date: string; priceCents: number }[]>(`/api/food/foods/${f.id}/prices`).then(setHist).catch(() => setHist([]))
  }, [show, f.id, f.priceCents])
  const prev = f.prevPriceCents
  const pct = prev ? Math.round(((f.priceCents - prev) / prev) * 100) : 0
  return (
    <div>
      <button type="button" aria-expanded={show} onClick={() => setShow(!show)} className="press type-caption min-h-11 min-w-11 rounded-lg text-left text-muted-foreground">
        {money(f.priceCents)}{f.product && (f.confirmedOn ? ' each, confirmed' : ' each, estimated')}
        {prev != null && f.priceChangedOn && ` · was ${money(prev)} → ${money(f.priceCents)} (${pct > 0 ? '+' : ''}${pct}%) on ${fmtDay(f.priceChangedOn)}`}
      </button>
      {show && !hist && <Loading><Skeleton className="h-4 w-40" /></Loading>}
      {show && hist && (
        <ul className="enter type-caption text-muted-foreground">
          {hist.map((h) => <li key={h.date}>{h.date === '2000-01-01' ? 'Starting estimate' : fmtDay(h.date)}: {money(h.priceCents)}</li>)}
        </ul>
      )}
    </div>
  )
}

type GoalInfo = { goal: string; maintenanceCal: number; targets: Targets }
const GOAL_OPTS = [
  ['lean_bulk', 'Lean bulk', 'Gain muscle slowly, minimal fat (+0.25 to 0.5 lb a week)'],
  ['recomp', 'Recomp', 'Hold weight while training adds muscle'],
  ['maintain', 'Maintain', 'Stay at your current weight'],
  ['cut', 'Cut', "Small deficit only. You're still growing"],
] as const

export default function FoodLibrary({ foods, targets, onChange }: { foods: Food[]; targets: Targets; onChange: () => Promise<void> }) {
  const [t, setT] = useState({ cal: String(targets.cal), protein: String(targets.protein), fat: String(targets.fat), carbs: String(targets.carbs) })
  const [msg, setMsg] = useState('')
  const [editing, setEditing] = useState<number | null>(null)

  // targets can change under us (a newer load, a goal picked on Home): refill the inputs when they do
  const sig = [targets.cal, targets.protein, targets.fat, targets.carbs].join()
  const [seen, setSeen] = useState(sig)
  if (sig !== seen) {
    setSeen(sig)
    setT({ cal: String(targets.cal), protein: String(targets.protein), fat: String(targets.fat), carbs: String(targets.carbs) })
  }

  const [saving, setSaving] = useState(false)
  async function saveTargets(e: FormEvent) {
    e.preventDefault()
    const [cal, protein, fat, carbs] = [t.cal, t.protein, t.fat, t.carbs].map(num)
    if ([cal, protein, fat, carbs].some((n) => n === null)) return setMsg('Numbers must be 0 or more.')
    setSaving(true)
    try {
      await inOrder(() => api('/api/food/targets', { method: 'PUT', body: { cal, protein, fat, carbs } }))
      await onChange()
      setMsg('Saved.')
    } catch (err) {
      setMsg((err as Error).message)
    }
    setSaving(false)
  }

  const [info, setInfo] = useState(() => cached<GoalInfo>(`/api/goals?today=${today()}`))
  const [picked, setPicked] = useState<string | null>(null) // tapped, not saved yet
  const [goalError, setGoalError] = useState('')
  const seq = useRef(0)
  useEffect(() => {
    api<GoalInfo>(`/api/goals?today=${today()}`).then((g) => !seq.current && setInfo(g)).catch(() => {})
  }, [])
  const goal = picked ?? info?.goal

  async function pickGoal(next: string) {
    const req = ++seq.current
    setPicked(next)
    setGoalError('')
    setMsg('')
    try {
      const g = await inOrder(() => api<GoalInfo>('/api/goals', { method: 'PUT', body: { goal: next, today: today() } }))
      setInfo(g)
      if (req !== seq.current) return
      setT({ cal: String(g.targets.cal), protein: String(g.targets.protein), fat: String(g.targets.fat), carbs: String(g.targets.carbs) })
      setMsg('Targets recalculated.')
    } catch (err) {
      if (req !== seq.current) return
      setGoalError((err as Error).message)
    }
    setPicked(null)
    api(`/api/goals?today=${today()}`).catch(() => {}) // keeps the cached goal current
    await onChange()
  }

  // a deleted food leaves the list at once, and comes back if the delete fails
  const [gone, setGone] = useState<number[]>([])
  const [foodError, setFoodError] = useState('')
  async function remove(id: number) {
    setGone((x) => [...x, id])
    setFoodError('')
    try {
      await undoable(`${foods.find((f) => f.id === id)?.name ?? 'Food'} deleted`, () => api(`/api/food/foods/${id}`, { method: 'DELETE' }))
      await onChange()
    } catch (err) {
      setGone((x) => x.filter((i) => i !== id))
      if (err !== UNDONE) setFoodError((err as Error).message)
    }
  }
  const [product, setProduct] = useState<Food | null>(null)
  const listed = foods.filter((f) => !gone.includes(f.id))

  const save = (id: number | null) => async (body: object) => {
    await api(id === null ? '/api/food/foods' : `/api/food/foods/${id}`, { method: id === null ? 'POST' : 'PATCH', body })
    setEditing(null)
    await onChange()
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="grid grid-cols-1 gap-2">
        <h3 className="type-heading">Goal</h3>
        <div className="grid grid-cols-2 gap-2">
          {GOAL_OPTS.map(([k, label, desc]) => (
            <Button key={k} type="button" variant={goal === k ? 'default' : 'outline'} aria-pressed={goal === k} disabled={!info} onClick={() => pickGoal(k)} className={cn('h-auto flex-col items-start justify-start gap-0.5 whitespace-normal py-2 text-left')}>
              <span>{label}</span>
              <span className="type-caption">{desc}</span>
            </Button>
          ))}
        </div>
        <Alert>{goalError}</Alert>
        {info && <p className="type-caption text-muted-foreground">Maintenance estimate: {info.maintenanceCal.toLocaleString('en-US')} cal · adjusts from your weight trend</p>}
      </div>

      <form onSubmit={saveTargets} className="grid grid-cols-1 gap-2">
        <h3 className="type-heading">Custom targets</h3>
        <p className="type-caption text-muted-foreground">Picking a goal above recalculates these.</p>
        <div className="grid grid-cols-2 gap-2">
          {([['cal', 'Calories'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)']] as const).map(([k, label]) => (
            <label key={k} className="type-label grid gap-1">
              {label}
              <Input className="h-11" inputMode="decimal" value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        {msg && <p role="status" className="enter type-caption text-muted-foreground">{msg}</p>}
        <Button type="submit" className="h-11" disabled={saving}>{saving ? 'Saving…' : 'Save targets'}</Button>
      </form>

      <div className="grid grid-cols-1 gap-2">
        <h3 className="type-heading">Foods</h3>
        <Alert>{foodError}</Alert>
        {listed.length === 0 && <p className="type-caption text-muted-foreground">No foods yet. Add one below.</p>}
        {listed.map((f) =>
          editing === f.id ? (
            <FoodForm
              key={f.id}
              initial={{ name: f.name, serving: f.serving, cal: String(f.cal), protein: String(f.protein), fat: String(f.fat), carbs: String(f.carbs), price: (f.priceCents / 100).toFixed(2) }}
              submitLabel="Save"
              onSave={save(f.id)}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <div key={f.id} className="flex items-center gap-2 border-t pt-2">
              <div className="min-w-0 flex-1">
                <p className="type-label truncate">{f.name} <span className="type-caption text-muted-foreground">· {f.serving}</span></p>
                {f.product && <p className="type-caption truncate">{f.product}</p>}
                <p className="type-caption text-muted-foreground">{r(f.protein)} g protein, {r(f.cal)} cal</p>
                <Price f={f} />
              </div>
              <Button variant="outline" className="h-11" aria-label={`Edit ${f.name}`} onClick={() => (f.product ? setProduct(f) : setEditing(f.id))}>Edit</Button>
              <DeleteButton label={`Delete ${f.name}`} onDelete={() => remove(f.id)} />
            </div>
          ),
        )}
      </div>

      {product && <ProductSheet food={product} onClose={() => setProduct(null)} onSaved={onChange} />}

      <More title="Add a food">
        <FoodForm initial={blank} submitLabel="Add food" onSave={save(null)} />
        <p className="type-caption text-muted-foreground">Prices are estimates. Update them when you shop.</p>
      </More>
    </div>
  )
}
