import { useCallback, useEffect, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { api, money, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import FoodLibrary from './FoodLibrary'
import Groceries from './Groceries'
import MealCard from './MealCard'
import { r, type Day, type Food, type Meal } from './types'

const today = () => new Date().toLocaleDateString('en-CA')
const addDays = (d: string, n: number) => {
  const x = new Date(d + 'T00:00:00')
  x.setDate(x.getDate() + n)
  return x.toLocaleDateString('en-CA')
}
const MEALS: [Meal, string][] = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch (school)'],
  ['snack', 'After-school snack'],
  ['dinner', 'Dinner (family)'],
  ['late', 'Late snack'],
]

export default function FoodTab() {
  const [date, setDate] = useState(today())
  const [day, setDay] = useState<Day | null>(null)
  const [foods, setFoods] = useState<Food[]>([])
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'plan' | 'groceries'>('plan')

  const refresh = useCallback(async () => {
    try {
      const [d, f] = await Promise.all([api<Day>(`/api/food/day?date=${date}`), api<Food[]>('/api/food/foods')])
      setDay(d)
      setFoods(f)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [date])

  useEffect(() => {
    refresh()
  }, [refresh])
  useRefreshOnFocus(refresh)

  function go(d: string) {
    setDate(d)
    setNote('')
  }

  async function logToMoney() {
    try {
      const { amountCents } = await api<{ amountCents: number }>('/api/food/log-to-money', { method: 'POST', body: { date } })
      setNote(`Added ${money(amountCents)} to Money as Food`)
      await refresh()
    } catch (e) {
      setNote((e as Error).message)
    }
  }

  async function copyYesterday() {
    try {
      await api('/api/food/copy', { method: 'POST', body: { from: addDays(date, -1), to: date } })
      setNote('')
      await refresh()
    } catch (e) {
      setNote((e as Error).message || 'Nothing to copy')
    }
  }

  // ponytail: shows stale day while loading a new date; fine on a fast same-origin API
  if (!day) return <p className="text-sm text-muted-foreground">{error || 'Loading…'}</p>

  const t = day.targets
  const tot = day.totals
  const label = date === today() ? 'Today' : new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  const bars: [string, number, number, string, boolean][] = [
    ['Calories', tot.cal, t.cal, 'cal', false],
    ['Protein', tot.protein, t.protein, 'g', true],
    ['Carbs', tot.carbs, t.carbs, 'g', false],
    ['Fat', tot.fat, t.fat, 'g', false],
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {([['plan', 'Plan'], ['groceries', 'Groceries']] as const).map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={cn('h-11 rounded-md text-sm font-medium', view === v ? 'bg-background text-foreground shadow' : 'text-muted-foreground')}
          >
            {l}
          </button>
        ))}
      </div>
      {view === 'groceries' ? <Groceries /> : <>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center gap-1">
        <Button variant="ghost" className="size-11" aria-label="Previous day" onClick={() => go(addDays(date, -1))}><ChevronLeft /></Button>
        <p className="flex-1 text-center font-medium">{label}</p>
        <Button variant="ghost" className="size-11" aria-label="Next day" onClick={() => go(addDays(date, 1))}><ChevronRight /></Button>
        {date !== today() && <Button variant="outline" className="h-11" onClick={() => go(today())}>Today</Button>}
      </div>

      <Card className="gap-3 p-4">
        {bars.map(([name, val, target, unit, main]) => (
          <div key={name} className="grid gap-1">
            <div className="flex justify-between text-sm">
              <span className={cn(!main && 'text-muted-foreground')}>{name}</span>
              <span>{r(val)} / {r(target)} {unit}</span>
            </div>
            <div className="h-2 rounded-full bg-muted">
              <div
                className={cn('h-2 rounded-full', main ? 'bg-primary' : 'bg-muted-foreground/50')}
                style={{ width: `${target > 0 ? Math.min(100, (val / target) * 100) : 0}%` }}
              />
            </div>
          </div>
        ))}
        {tot.protein < t.protein && <p className="text-sm">Protein left: {r(t.protein - tot.protein)} g</p>}
      </Card>

      {MEALS.map(([meal, title]) => (
        <MealCard key={meal} meal={meal} title={title} date={date} items={day.items.filter((i) => i.meal === meal)} foods={foods} onChange={refresh} />
      ))}

      <Card className="gap-2 p-4">
        <p className="font-medium">Day cost {money(tot.costCents)} · You paid {money(tot.myCostCents)}</p>
        {tot.unloggedMyCostCents > 0 && (
          <Button className="h-11" onClick={logToMoney}>Add my {money(tot.unloggedMyCostCents)} to Money</Button>
        )}
        {day.items.length === 0 && <Button variant="outline" className="h-11" onClick={copyYesterday}>Copy yesterday</Button>}
        {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      </Card>

      <Card className="p-4">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-11 items-center justify-between font-medium">
          Foods &amp; targets
          <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
        </button>
        {open && <FoodLibrary foods={foods} targets={t} onChange={refresh} />}
      </Card>
      </>}
    </div>
  )
}
