import { useEffect, useState, type FormEvent } from 'react'
import { Check, Minus, Plus } from 'lucide-react'
import { api, cached, money } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, More, Sheet } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import DeleteButton from '@/money/DeleteButton'
import RecipeHow from './RecipeHow'
import { num, r, select, type Day, type EatOut, type Food, type Meal, type Recipe } from './types'

type Choice = { id: string; name: string; cal?: number; protein?: number; minutes?: number; tag?: string; current: boolean }

export default function MealSheet({ meal, title, day, foods, recipes, error: tabError, onEaten, onChange, onClose }: {
  meal: Meal
  title: string
  day: Day
  foods: Food[]
  recipes: Recipe[]
  error: string
  onEaten: (eaten: boolean) => void
  onChange: () => Promise<void>
  onClose: () => void
}) {
  const [usuals, setUsuals] = useState(() => cached<{ ids: string[] }>('/api/food/usuals')?.ids ?? [])
  const [eatOut, setEatOut] = useState(() => cached<EatOut[]>('/api/food/eatout') ?? [])
  const [foodId, setFoodId] = useState('')
  const [servings, setServings] = useState('1')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<{ ids: string[] }>('/api/food/usuals').then((u) => setUsuals(u.ids), () => {})
    api<EatOut[]>('/api/food/eatout').then(setEatOut, () => {})
  }, [])

  const items = day.items.filter((i) => i.meal === meal)
  const summary = day.meals.find((m) => m.meal === meal)
  const sum = (k: 'cal' | 'protein' | 'fat' | 'carbs' | 'costCents') => items.reduce((a, i) => a + i[k], 0)
  const made = [...new Set(items.map((i) => i.recipe))].flatMap((id) => recipes.find((x) => x.id === id) ?? [])

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn()
      setError('')
      await onChange()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }
  const patch = (id: number, body: object) => run(() => api(`/api/food/items/${id}`, { method: 'PATCH', body }))

  async function swap(choice: string) {
    setBusy(true)
    if (await run(() => api('/api/food/meal', { method: 'PUT', body: { date: day.date, meal, choice } }))) onClose()
    else setBusy(false)
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    const n = num(servings)
    if (!foodId) return setError('Pick a food.')
    if (!n) return setError('Servings must be above 0.')
    if (await run(() => api('/api/food/items', { method: 'POST', body: { date: day.date, meal, foodId: Number(foodId), servings: n, paidBy: 'family' } }))) setServings('1')
  }

  const dow = new Date(day.date + 'T00:00:00').getDay()
  const weekend = dow === 0 || dow >= 5
  const fromRecipe = (x: Recipe, tag?: string): Choice => ({ id: x.id, name: x.name, cal: x.cal, protein: x.protein, minutes: x.minutes, tag, current: summary?.recipe === x.id })
  const estimate = (id: string, name: string): Choice => {
    const food = `${name} (estimate)`
    const f = foods.find((x) => x.name === food)
    return { id, name, cal: f?.cal, protein: f?.protein, current: items.some((i) => i.name === food) }
  }
  const forMeal = recipes.filter((x) => x.meals.includes(meal)).sort((a, b) => a.minutes - b.minutes)
  let choices: Choice[]
  if (meal === 'dinner') {
    const idea = forMeal.find((x) => x.id === day.dinnerIdea)
    choices = [estimate('family', 'Family dinner'), ...(idea ? [fromRecipe(idea, "Tonight's idea")] : []), ...forMeal.filter((x) => x !== idea).map((x) => fromRecipe(x))]
  } else {
    choices = [...forMeal.filter((x) => usuals.includes(x.id)), ...forMeal.filter((x) => !usuals.includes(x.id))].map((x) => fromRecipe(x))
    if (meal === 'lunch' && dow >= 1 && dow <= 5) choices.unshift(estimate('school', 'School lunch'))
  }

  const row = (c: Choice) => (
    <button key={c.id} type="button" disabled={busy} aria-pressed={c.current} onClick={() => swap(c.id)} className={cn('flex min-h-14 w-full items-center gap-2 rounded-lg px-3 py-2 text-left disabled:opacity-50', c.current ? 'bg-accent text-accent-foreground' : 'bg-muted')}>
      <span className="min-w-0 flex-1">
        {c.tag && <span className="block text-xs text-muted-foreground">{c.tag}</span>}
        <span className="block font-medium">{c.name}</span>
        <span className="block text-sm text-muted-foreground tabular-nums">{[c.minutes != null && `${c.minutes} min`, c.cal != null && `${r(c.cal)} cal`, c.protein != null && `${r(c.protein)} g protein`].filter(Boolean).join(', ')}</span>
      </span>
      {c.current && <Check className="size-5 shrink-0" aria-hidden />}
    </button>
  )

  const eatingOut = (meal === 'lunch' || meal === 'dinner') && eatOut.length > 0 && (
    <div key="out" className="grid gap-2">
      <h3 className="font-medium">Eating out</h3>
      <p className="text-sm text-muted-foreground">Numbers are approximate. If you paid, add it in Money.</p>
      {[...new Set(eatOut.map((o) => o.place))].map((place) => (
        <div key={place} className="grid gap-2">
          <h4 className="text-sm text-muted-foreground">{place}</h4>
          {eatOut.filter((o) => o.place === place).map((o) => row({ ...o, current: summary?.recipe === o.id || summary?.name === o.name }))}
        </div>
      ))}
    </div>
  )
  const home = <div key="home" className="grid gap-2">{choices.map(row)}</div>

  return (
    <Sheet title={title} onClose={onClose}>
      {summary && (
        <>
          <div>
            <p className="text-lg font-medium">{summary.name}</p>
            <p className="text-sm text-muted-foreground tabular-nums">{r(sum('cal'))} cal, {r(sum('protein'))} g protein, {r(sum('carbs'))} g carbs, {r(sum('fat'))} g fat, {money(sum('costCents'))}</p>
          </div>
          <Button variant={summary.eaten ? 'outline' : 'default'} className="h-12" onClick={() => onEaten(!summary.eaten)}>{summary.eaten ? 'Not eaten' : 'I ate this'}</Button>
        </>
      )}
      <Alert>{error || tabError}</Alert>

      <More title={summary ? 'Swap meal' : 'Pick a meal'} open={!summary}>
        {weekend ? [eatingOut, home] : [home, eatingOut]}
      </More>

      {made.map((x) => <RecipeHow key={x.id} recipe={x} foods={foods} portions={items.filter((i) => i.recipe === x.id)} />)}

      <More title="Edit items">
        {items.map((i) => (
          <div key={i.id} className="grid gap-1 border-b pb-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p>{i.name}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{i.servings} × {i.serving}, {r(i.cal)} cal, {r(i.protein)} g protein</p>
              </div>
              <span className="text-sm tabular-nums">{money(i.costCents)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Button variant="outline" className="size-11" aria-label={`Fewer servings of ${i.name}`} disabled={i.servings <= 0.5} onClick={() => patch(i.id, { servings: i.servings - 0.5 })}><Minus /></Button>
              <Button variant="outline" className="size-11" aria-label={`More servings of ${i.name}`} onClick={() => patch(i.id, { servings: i.servings + 0.5 })}><Plus /></Button>
              <button
                type="button"
                onClick={() => patch(i.id, { paidBy: i.paidBy === 'me' ? 'family' : 'me' })}
                aria-label={`Paid by ${i.paidBy === 'me' ? 'me' : 'family'}, tap to switch`}
                className={cn('flex h-11 items-center gap-1 rounded-full border px-3 text-sm', i.paidBy === 'me' ? 'border-primary text-foreground' : 'text-muted-foreground')}
              >
                {i.paidBy === 'me' ? 'I pay' : 'Family pays'}
                {i.logged && <Check className="size-4" aria-label="Logged to Money" />}
              </button>
              <div className="ml-auto">
                <DeleteButton label={`Delete ${i.name}`} onDelete={() => run(() => api(`/api/food/items/${i.id}`, { method: 'DELETE' }))} />
              </div>
            </div>
          </div>
        ))}
        <form onSubmit={add} className="grid grid-cols-[1fr_4rem] gap-2">
          <label className="grid min-w-0 gap-1 text-sm">
            Add food
            <select className={select} value={foodId} onChange={(e) => setFoodId(e.target.value)}>
              <option value="">Pick one</option>
              {foods.map((f) => (
                <option key={f.id} value={f.id}>{f.name} ({f.serving})</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Servings
            <Input className="h-11" inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} />
          </label>
          <Button type="submit" className="col-span-2 h-11">Add</Button>
        </form>
      </More>
    </Sheet>
  )
}
