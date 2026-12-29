import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Check, Minus, Plus } from 'lucide-react'
import { api, cached, money } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, More, Sheet } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import DeleteButton from '@/money/DeleteButton'
import RecipeHow from './RecipeHow'
import { inOrder, num, r, recount, scaled, select, type Day, type EatOut, type Food, type Item, type Meal, type Recipe } from './types'

// `parts` is what the meal will hold, so a swap can show before the server answers
type Part = [food: Pick<Food, 'id' | 'name' | 'serving' | 'cal' | 'protein' | 'fat' | 'carbs' | 'priceCents'>, servings: number]
type Choice = { id: string; name: string; saved: string; recipe: string | null; paidBy: 'me' | 'family'; parts: Part[]; cal?: number; protein?: number; minutes?: number; tag?: string; current: boolean }

export default function MealSheet({ meal, title, day, foods, recipes, error: tabError, done, onEaten, change, onClose }: {
  meal: Meal
  title: string
  day: Day
  foods: Food[]
  recipes: Recipe[]
  error: string
  done: ReactNode
  onEaten: (eaten: boolean) => void
  change: (apply: (d: Day) => Day, save: () => Promise<unknown>, failed?: string, undoText?: string) => void
  onClose: () => void
}) {
  const [usuals, setUsuals] = useState(() => cached<{ ids: string[] }>('/api/food/usuals')?.ids ?? [])
  const [eatOut, setEatOut] = useState(() => cached<EatOut[]>('/api/food/eatout') ?? [])
  const [foodId, setFoodId] = useState('')
  const [servings, setServings] = useState('1')
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    api<{ ids: string[] }>('/api/food/usuals').then((u) => setUsuals(u.ids), () => {})
    api<EatOut[]>('/api/food/eatout').then(setEatOut, () => {})
  }, [])

  const items = day.items.filter((i) => i.meal === meal)
  const summary = day.meals.find((m) => m.meal === meal)
  const sum = (k: 'cal' | 'protein' | 'fat' | 'carbs' | 'costCents') => items.reduce((a, i) => a + i[k], 0)
  const made = [...new Set(items.map((i) => i.recipe))].flatMap((id) => recipes.find((x) => x.id === id) ?? [])

  const patch = (i: Item, body: { servings?: number; paidBy?: 'me' | 'family' }) => {
    const per = foods.find((f) => f.id === i.foodId) ?? { cal: i.cal / i.servings, protein: i.protein / i.servings, fat: i.fat / i.servings, carbs: i.carbs / i.servings }
    const next = { ...body, ...(body.servings ? scaled({ ...per, priceCents: i.costCents / i.servings }, body.servings) : {}) }
    change((d) => recount({ ...d, items: d.items.map((x) => (x.id === i.id ? { ...x, ...next } : x)) }), () => api(`/api/food/items/${i.id}`, { method: 'PATCH', body }))
  }
  const remove = (id: number) => change((d) => recount({ ...d, items: d.items.filter((x) => x.id !== id) }), () => api(`/api/food/items/${id}`, { method: 'DELETE' }), '', `${items.find((i) => i.id === id)?.name ?? 'Item'} removed`)

  function swap(c: Choice) {
    onClose()
    // the server leaves the meal alone when it is already this choice
    const same = c.recipe ? items.length > 0 && items.every((i) => i.recipe === c.recipe) : items.length === 1 && items[0].recipe === null && items[0].foodId === c.parts[0]?.[0].id
    if (same) return
    const logged = items.some((i) => i.logged)
    // negative ids: not saved yet, so not editable
    const next: Item[] = c.parts.map(([f, n], k) => ({ id: -1 - k, meal, foodId: f.id, name: f.name, serving: f.serving, servings: n, paidBy: c.paidBy, logged, recipe: c.recipe, ...scaled(f, n) }))
    const row = { meal, title, name: c.saved, recipe: c.recipe, cal: 0, protein: 0, eaten: false }
    change(
      (d) => recount({ ...d, items: [...d.items.filter((i) => i.meal !== meal), ...next], meals: [...d.meals.filter((m) => m.meal !== meal), row] }),
      () => api('/api/food/meal', { method: 'PUT', body: { date: day.date, meal, choice: c.id } }),
      `Couldn't swap to ${c.name}. `,
      summary ? `Swapped to ${c.name}` : '',
    )
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    const n = num(servings)
    if (!foodId) return setError('Pick a food.')
    if (!n) return setError('Servings must be above 0.')
    setAdding(true)
    try {
      const item = await inOrder(() => api<Item>('/api/food/items', { method: 'POST', body: { date: day.date, meal, foodId: Number(foodId), servings: n, paidBy: 'family' } }))
      change((d) => recount({ ...d, items: [...d.items.filter((x) => x.id !== item.id), item] }), async () => {})
      setServings('1')
      setError('')
    } catch (err) {
      setError((err as Error).message)
    }
    setAdding(false)
  }

  const dow = new Date(day.date + 'T00:00:00').getDay()
  const weekend = dow === 0 || dow >= 5
  const fromRecipe = (x: Recipe, tag?: string): Choice => ({
    id: x.id, name: x.name, saved: x.name, recipe: x.id, paidBy: 'family', cal: x.cal, protein: x.protein, minutes: x.minutes, tag, current: summary?.recipe === x.id,
    parts: x.components.flatMap((c) => foods.filter((f) => f.name === c.food).slice(0, 1).map((f): Part => [f, c.servings])),
  })
  const estimate = (id: string, name: string): Choice => {
    const food = `${name} (estimate)`
    const f = foods.find((x) => x.name === food)
    return { id, name, saved: name, recipe: null, paidBy: id === 'school' ? 'me' : 'family', parts: f ? [[f, 1]] : [], cal: f?.cal, protein: f?.protein, current: items.some((i) => i.name === food) }
  }
  const out = (o: EatOut): Choice => {
    const saved = `${o.place}: ${o.name}`
    return { ...o, saved, recipe: o.id, paidBy: 'family', parts: [[{ ...o, id: 0, name: saved, serving: '1 meal', priceCents: 0 }, 1]], current: summary?.recipe === o.id || summary?.name === o.name }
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
    <button key={c.id} type="button" aria-pressed={c.current} onClick={() => swap(c)} className={cn('press flex min-h-14 w-full items-center gap-2 rounded-lg px-3 py-2 text-left', c.current ? 'bg-accent text-accent-foreground' : 'bg-muted')}>
      <span className="min-w-0 flex-1">
        {c.tag && <span className="type-caption block text-muted-foreground">{c.tag}</span>}
        <span className="type-label block">{c.name}</span>
        <span className="type-caption block text-muted-foreground tabular-nums">{[c.minutes != null && `${c.minutes} min`, c.cal != null && `${r(c.cal)} cal`, c.protein != null && `${r(c.protein)} g protein`].filter(Boolean).join(', ')}</span>
      </span>
      {c.current && <Check className="size-5 shrink-0" aria-hidden />}
    </button>
  )

  const eatingOut = (meal === 'lunch' || meal === 'dinner') && eatOut.length > 0 && (
    <div key="out" className="grid gap-2">
      <h3 className="type-heading">Eating out</h3>
      <p className="type-caption text-muted-foreground">Numbers are approximate. If you paid, add it in Money.</p>
      {[...new Set(eatOut.map((o) => o.place))].map((place) => (
        <div key={place} className="grid gap-2">
          <h4 className="type-label text-muted-foreground">{place}</h4>
          {eatOut.filter((o) => o.place === place).map((o) => row(out(o)))}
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
            <p className="type-heading">{summary.name}</p>
            <p className="type-caption text-muted-foreground tabular-nums">{r(sum('cal'))} cal, {r(sum('protein'))} g protein, {r(sum('carbs'))} g carbs, {r(sum('fat'))} g fat, {money(sum('costCents'))}</p>
          </div>
          <Button variant={summary.eaten ? 'outline' : 'default'} className="h-12" onClick={() => onEaten(!summary.eaten)}>{summary.eaten ? 'Not eaten' : 'I ate this'}</Button>
          {done}
        </>
      )}
      <Alert>{error || tabError}</Alert>

      <More title={summary ? 'Swap meal' : 'Pick a meal'} open={!summary}>
        {weekend ? [eatingOut, home] : [home, eatingOut]}
      </More>

      {made.map((x) => <RecipeHow key={x.id} recipe={x} foods={foods} portions={items.filter((i) => i.recipe === x.id)} />)}

      <More title="Edit items">
        {items.map((i) => (
          <div key={i.id} className="enter grid gap-1 border-b pb-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="type-label">{i.name}</p>
                <p className="type-caption text-muted-foreground tabular-nums">{i.servings} × {i.serving}, {r(i.cal)} cal, {r(i.protein)} g protein</p>
              </div>
              <span className="type-caption tabular-nums">{money(i.costCents)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Button variant="outline" className="size-11" aria-label={`Fewer servings of ${i.name}`} disabled={i.id < 0 || i.servings <= 0.5} onClick={() => patch(i, { servings: i.servings - 0.5 })}><Minus /></Button>
              <Button variant="outline" className="size-11" aria-label={`More servings of ${i.name}`} disabled={i.id < 0} onClick={() => patch(i, { servings: i.servings + 0.5 })}><Plus /></Button>
              <button
                type="button"
                disabled={i.id < 0}
                onClick={() => patch(i, { paidBy: i.paidBy === 'me' ? 'family' : 'me' })}
                aria-label={`Paid by ${i.paidBy === 'me' ? 'me' : 'family'}, tap to switch`}
                className={cn('press type-label flex h-11 items-center gap-1 rounded-full border px-3', i.paidBy === 'me' ? 'border-primary text-foreground' : 'text-muted-foreground')}
              >
                {i.paidBy === 'me' ? 'I pay' : 'Family pays'}
                {i.logged && <Check className="size-4" aria-label="Logged to Money" />}
              </button>
              <div className="ml-auto">
                {i.id > 0 && <DeleteButton label={`Delete ${i.name}`} onDelete={() => remove(i.id)} />}
              </div>
            </div>
          </div>
        ))}
        <form onSubmit={add} className="grid grid-cols-[1fr_4rem] gap-2">
          <label className="type-label grid min-w-0 gap-1">
            Add food
            <select className={select} value={foodId} onChange={(e) => setFoodId(e.target.value)}>
              <option value="">Pick one</option>
              {foods.map((f) => (
                <option key={f.id} value={f.id}>{f.name} ({f.serving})</option>
              ))}
            </select>
          </label>
          <label className="type-label grid gap-1">
            Servings
            <Input className="h-11" inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} />
          </label>
          <Button type="submit" className="col-span-2 h-11" disabled={adding}>{adding ? 'Adding…' : 'Add'}</Button>
        </form>
      </More>
    </Sheet>
  )
}
