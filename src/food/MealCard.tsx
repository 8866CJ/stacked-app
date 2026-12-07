import { useState, type FormEvent } from 'react'
import { Check, Minus, Plus } from 'lucide-react'
import { api, money } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import DeleteButton from '@/money/DeleteButton'
import RecipeHow from './RecipeHow'
import { num, r, select, type Food, type Item, type Meal, type Recipe } from './types'

export default function MealCard({ meal, title, date, items, foods, recipes, onChange }: {
  meal: Meal
  title: string
  date: string
  items: Item[]
  foods: Food[]
  recipes: Recipe[]
  onChange: () => Promise<void>
}) {
  const [foodId, setFoodId] = useState('')
  const [servings, setServings] = useState('1')
  const [error, setError] = useState('')

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn()
      setError('')
      await onChange()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const patch = (id: number, body: object) => run(() => api(`/api/food/items/${id}`, { method: 'PATCH', body }))

  function add(e: FormEvent) {
    e.preventDefault()
    const n = num(servings)
    if (!foodId) return setError('Pick a food.')
    if (!n) return setError('Servings must be above 0.')
    run(() => api('/api/food/items', { method: 'POST', body: { date, meal, foodId: Number(foodId), servings: n, paidBy: 'family' } })).then(() => setServings('1'))
  }

  const sum = (k: 'protein' | 'cal' | 'costCents') => items.reduce((a, i) => a + i[k], 0)

  return (
    <Card className="gap-2 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        {items.length > 0 && (
          <span className="text-xs text-muted-foreground">{r(sum('protein'))} g protein · {r(sum('cal'))} cal · {money(sum('costCents'))}</span>
        )}
      </div>
      {items.map((i, n) => (
        <div key={i.id} className="grid gap-1 border-t pt-2">
          {i.recipe && items[n - 1]?.recipe !== i.recipe && <RecipeHow recipe={recipes.find((x) => x.id === i.recipe)} />}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate">{i.name}</p>
              <p className="text-xs text-muted-foreground">{i.servings} × {i.serving}</p>
              <p className="text-xs text-muted-foreground">{r(i.protein)} g protein · {r(i.cal)} cal</p>
            </div>
            <span className="text-sm">{money(i.costCents)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="outline" className="size-11" aria-label="Fewer servings" disabled={i.servings <= 0.5} onClick={() => patch(i.id, { servings: i.servings - 0.5 })}><Minus /></Button>
            <Button variant="outline" className="size-11" aria-label="More servings" onClick={() => patch(i.id, { servings: i.servings + 0.5 })}><Plus /></Button>
            <button
              type="button"
              onClick={() => patch(i.id, { paidBy: i.paidBy === 'me' ? 'family' : 'me' })}
              aria-label={`Paid by ${i.paidBy === 'me' ? 'me' : 'family'}, tap to switch`}
              className={cn('flex h-11 items-center gap-1 rounded-full border px-3 text-sm', i.paidBy === 'me' ? 'border-primary text-foreground' : 'text-muted-foreground')}
            >
              {i.paidBy === 'me' ? 'Me' : 'Family'}
              {i.logged && <Check className="size-4" aria-label="Logged to Money" />}
            </button>
            <div className="ml-auto">
              <DeleteButton label={`Delete ${i.name}`} onDelete={() => run(() => api(`/api/food/items/${i.id}`, { method: 'DELETE' }))} />
            </div>
          </div>
        </div>
      ))}
      <form onSubmit={add} className="flex gap-2 border-t pt-2">
        <select className={select} aria-label={`Food for ${title}`} value={foodId} onChange={(e) => setFoodId(e.target.value)}>
          <option value="">Add food…</option>
          {foods.map((f) => (
            <option key={f.id} value={f.id}>{f.name} ({f.serving})</option>
          ))}
        </select>
        <Input className="h-11 w-16 shrink-0" inputMode="decimal" aria-label="Servings" value={servings} onChange={(e) => setServings(e.target.value)} />
        <Button type="submit" className="h-11">Add</Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </Card>
  )
}
