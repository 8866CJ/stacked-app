import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { addDays, api, cached, monday, money, today, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Alert, Bar, More, Segmented, Sheet, Tick } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import FoodLibrary from './FoodLibrary'
import Groceries from './Groceries'
import MealSheet from './MealSheet'
import UsualsSheet from './UsualsSheet'
import { r, type Day, type Food, type Meal, type Recipe } from './types'

const MEALS: [Meal, string][] = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['snack', 'After-school snack'],
  ['dinner', 'Dinner'],
  ['late', 'Late snack'],
]
const dayPath = (d: string) => `/api/food/day?date=${d}`
const n = (x: number) => r(x).toLocaleString('en-US')

export default function FoodTab({ initialMeal = null }: { initialMeal?: Meal | null }) {
  const [view, setView] = useState<'meals' | 'groceries'>('meals')
  const [date, setDate] = useState(today)
  const [day, setDay] = useState(() => cached<Day>(dayPath(today())))
  const [foods, setFoods] = useState(() => cached<Food[]>('/api/food/foods') ?? [])
  const [recipes, setRecipes] = useState(() => cached<Recipe[]>('/api/food/recipes') ?? [])
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [openMeal, setOpenMeal] = useState<Meal | null>(initialMeal)
  const [usuals, setUsuals] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [school, setSchool] = useState(() => localStorage.getItem('stacked.school') !== '0')
  // only the newest request for the day being viewed may update the screen
  const viewing = useRef(date)
  const seq = useRef(0)

  const refresh = useCallback(async () => {
    const req = ++seq.current
    try {
      const [d, f] = await Promise.all([api<Day>(dayPath(viewing.current)), api<Food[]>('/api/food/foods')])
      if (req !== seq.current) return
      setDay(d)
      setFoods(f)
      setError('')
    } catch (e) {
      if (req === seq.current) setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    refresh()
    api<Recipe[]>('/api/food/recipes').then(setRecipes, () => {})
  }, [refresh])
  useRefreshOnFocus(refresh)

  function go(d: string) {
    viewing.current = d
    setDate(d)
    setDay(cached<Day>(dayPath(d)))
    setError('')
    setNote('')
    refresh()
  }

  async function setEaten(meal: Meal, eaten: boolean) {
    const at = date
    const mark = (v: boolean) => setDay((x) => (x && x.date === at ? { ...x, meals: x.meals.map((m) => (m.meal === meal ? { ...m, eaten: v } : m)) } : x))
    seq.current++ // drop any in-flight read that predates this tick
    mark(eaten)
    setError('')
    try {
      await api('/api/food/eaten', { method: 'PUT', body: { date: at, meal, eaten } })
      await refresh()
    } catch (e) {
      mark(!eaten)
      setError((e as Error).message)
    }
  }

  // plans the week of the viewed day; 409 means future days already have meals, so ask before replacing
  async function planWeek(replace: boolean) {
    setBusy(true)
    setNote('')
    try {
      const res = await fetch('/api/food/plan-week', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ weekStart: monday(date), today: today(), replace, school }) })
      if (res.status === 409) return setConfirm(true)
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `Request failed (${res.status})`)
      setConfirm(false)
      setNote('Your week is planned.')
      window.scrollTo(0, 0)
      await refresh()
    } catch (e) {
      setConfirm(false)
      setNote((e as Error).message)
      window.scrollTo(0, 0)
    } finally {
      setBusy(false)
    }
  }

  async function logToMoney() {
    try {
      const { amountCents } = await api<{ amountCents: number }>('/api/food/log-to-money', { method: 'POST', body: { date } })
      setNote(`Added ${money(amountCents)} to Money as Food.`)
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

  const schoolBox = (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        className="size-6 shrink-0 accent-primary"
        checked={school}
        onChange={(e) => {
          setSchool(e.target.checked)
          localStorage.setItem('stacked.school', e.target.checked ? '1' : '0')
        }}
      />
      School this week
    </label>
  )

  const label = date === today() ? 'Today' : new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

  function meals(day: Day) {
    const planned = day.meals.length > 0
    const eatenMeals = new Set(day.meals.filter((m) => m.eaten).map((m) => m.meal))
    const ate = (k: 'cal' | 'protein' | 'fat' | 'carbs') => day.items.filter((i) => eatenMeals.has(i.meal)).reduce((a, i) => a + i[k], 0)
    const t = day.targets, tot = day.totals

    const rows = MEALS.map(([meal, title]) => {
      const m = day.meals.find((x) => x.meal === meal)
      if (!m) {
        return (
          <button key={meal} type="button" onClick={() => setOpenMeal(meal)} className="flex min-h-12 items-center gap-2 border-t py-1 text-left text-muted-foreground first:border-t-0">
            <span className="grid size-11 shrink-0 place-items-center"><Plus className="size-5" aria-hidden /></span>
            Add {title.toLowerCase()}
          </button>
        )
      }
      return (
        <div key={meal} className="flex items-center gap-2 border-t py-2 first:border-t-0">
          <Tick checked={m.eaten} label={`Ate ${m.name}`} onChange={(v) => setEaten(meal, v)} />
          <button type="button" onClick={() => setOpenMeal(meal)} className={cn('min-h-11 min-w-0 flex-1 text-left', m.eaten && 'text-muted-foreground')}>
            <span className="block text-xs text-muted-foreground">{title}{m.eaten && ', eaten'}</span>
            <span className="block text-base font-medium">{m.name}</span>
            <span className="block text-sm text-muted-foreground tabular-nums">{n(m.cal)} cal, {n(m.protein)} g protein</span>
          </button>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </div>
      )
    })

    return (
      <>
        {planned ? (
          <>
            <Card className="gap-3 p-4">
              <div className="grid gap-1">
                <p className="tabular-nums"><span className="text-2xl font-semibold tracking-tight">{n(ate('cal'))}</span> of {n(t.cal)} cal eaten</p>
                <Bar value={ate('cal')} max={t.cal} label="Calories eaten" />
              </div>
              <div className="grid gap-1">
                <p className="tabular-nums"><span className="text-2xl font-semibold tracking-tight">{n(ate('protein'))}</span> of {n(t.protein)} g protein</p>
                <Bar value={ate('protein')} max={t.protein} label="Protein eaten" />
              </div>
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground underline underline-offset-4">Carbs, fat and cost</summary>
                <div className="grid gap-1 tabular-nums">
                  <p>Carbs eaten: {n(ate('carbs'))} of {n(t.carbs)} g</p>
                  <p>Fat eaten: {n(ate('fat'))} of {n(t.fat)} g</p>
                  <p>Planned: {n(tot.cal)} cal, {n(tot.protein)} g protein, {n(tot.carbs)} g carbs, {n(tot.fat)} g fat</p>
                  <p>Day cost {money(tot.costCents)}, you paid {money(tot.myCostCents)}</p>
                </div>
              </details>
            </Card>
            <Card className="gap-0 px-3 py-1">{rows}</Card>
          </>
        ) : (
          <Card className="gap-3 p-4">
            <h2 className="text-xl font-semibold tracking-tight">Plan your week</h2>
            <p className="text-muted-foreground">Fills your meals with easy food you already like.</p>
            {schoolBox}
            <Button className="h-12 text-base" disabled={busy} onClick={() => planWeek(false)}>Plan my week</Button>
            <Button variant="ghost" className="h-11" onClick={() => setUsuals(true)}>Choose my usual meals</Button>
            <Button variant="ghost" className="h-11 text-muted-foreground" onClick={copyYesterday}>Copy yesterday</Button>
          </Card>
        )}

        {tot.unloggedMyCostCents > 0 && (
          <Button variant="outline" className="h-11" onClick={logToMoney}>Add my {money(tot.unloggedMyCostCents)} to Money</Button>
        )}

        {!planned && <More title="Add one meal"><div className="grid">{rows}</div></More>}
        <More title="Plan and usual meals">
          {planned && (
            <>
              {schoolBox}
              <Button variant="outline" className="h-11" disabled={busy} onClick={() => planWeek(false)}>Re-plan the rest of the week</Button>
            </>
          )}
          <Button variant="outline" className="h-11" onClick={() => setUsuals(true)}>Choose my usual meals</Button>
        </More>
        <More title="Goal, targets and foods">
          <FoodLibrary foods={foods} targets={t} onChange={refresh} />
        </More>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Segmented label="Food view" options={[['meals', 'Meals'], ['groceries', 'Groceries']] as const} value={view} onChange={setView} />
      {view === 'groceries' ? <Groceries onPlan={() => setView('meals')} /> : (
        <>
          <div className="flex items-center gap-1">
            <Button variant="ghost" className="size-11" aria-label="Previous day" onClick={() => go(addDays(date, -1))}><ChevronLeft /></Button>
            <p className="flex-1 text-center font-medium">{label}</p>
            <Button variant="ghost" className="size-11" aria-label="Next day" onClick={() => go(addDays(date, 1))}><ChevronRight /></Button>
            {date !== today() && <Button variant="outline" className="h-11" onClick={() => go(today())}>Today</Button>}
          </div>
          <Alert>{error}</Alert>
          {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
          {day ? meals(day) : !error && <p className="text-sm text-muted-foreground">Loading…</p>}
        </>
      )}
      {openMeal && day && (
        <MealSheet
          meal={openMeal}
          title={MEALS.find(([m]) => m === openMeal)![1]}
          day={day}
          foods={foods}
          recipes={recipes}
          error={error}
          onEaten={(v) => setEaten(openMeal, v)}
          onChange={refresh}
          onClose={() => setOpenMeal(null)}
        />
      )}
      {usuals && <UsualsSheet recipes={recipes} onClose={() => setUsuals(false)} onPlan={() => { setUsuals(false); planWeek(false) }} />}
      {confirm && (
        <Sheet title="Replace this week's plan?" onClose={() => setConfirm(false)}>
          <p className="text-sm text-muted-foreground">Meals you already ate or added to Money stay.</p>
          <Button className="h-12" disabled={busy} onClick={() => planWeek(true)}>Replace</Button>
          <Button variant="outline" className="h-11" onClick={() => setConfirm(false)}>Keep it</Button>
        </Sheet>
      )}
    </div>
  )
}
