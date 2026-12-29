import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { addDays, api, cached, monday, money, today, useRefreshOnFocus } from '@/lib/api'
import { undoable, UNDONE } from '@/lib/saves'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Alert, Bar, Burst, Loading, More, Num, Segmented, Sheet, Skeleton, Tick } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import FoodLibrary from './FoodLibrary'
import Groceries from './Groceries'
import MealSheet from './MealSheet'
import UsualsSheet from './UsualsSheet'
import { inOrder, MEALS, r, type Day, type Food, type Meal, type Recipe } from './types'

const dayPath = (d: string) => `/api/food/day?date=${d}`
const n = (x: number) => r(x).toLocaleString('en-US')

const ate = (day: Day, k: 'cal' | 'protein' | 'fat' | 'carbs') => {
  const eaten = new Set(day.meals.filter((m) => m.eaten).map((m) => m.meal))
  return day.items.filter((i) => eaten.has(i.meal)).reduce((a, i) => a + i[k], 0)
}
const allEaten = (day: Day) => day.meals.length > 0 && day.meals.every((m) => m.eaten)
const proteinHit = (day: Day) => r(ate(day, 'protein')) >= day.targets.protein

// each celebration plays once per day, and only when a tap here earns it
const celebrated = new Set<string>()
const earned = (key: string, before: boolean, after: boolean) => !before && after && !celebrated.has(key) && !!celebrated.add(key)

const AllDone = ({ className = 'enter' }: { className?: string }) => (
  <p role="status" className={cn('type-label flex min-h-12 items-center justify-center gap-3', className)}>
    <span className="pop relative grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
      <Check className="size-4" strokeWidth={3} aria-hidden />
      <Burst />
    </span>
    Every meal done
  </p>
)

export const MealsSkeleton = () => (
  <Card className="gap-0 px-3 py-1">
    {MEALS.map(([meal]) => (
      <div key={meal} className="flex items-center gap-2 border-t py-2 first:border-t-0">
        <Skeleton className="m-2 size-7 shrink-0 rounded-full" />
        <div className="grid flex-1 gap-0.5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
    ))}
  </Card>
)
export const DaySkeleton = () => (
  <Loading>
    <div className="flex flex-col gap-3">
      <Card className="gap-3 p-4">
        <div className="grid gap-1">
          <Skeleton className="h-11 w-56 max-w-full" />
          <Skeleton className="h-2" />
        </div>
        <div className="grid gap-1">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-2" />
        </div>
        <Skeleton className="h-11 w-36" />
      </Card>
      <MealsSkeleton />
    </div>
  </Loading>
)

export default function FoodTab({ initialMeal = null }: { initialMeal?: Meal | null }) {
  const [view, setView] = useState<'meals' | 'groceries'>('meals')
  const [date, setDate] = useState(today)
  const [days, setDays] = useState<Record<string, Day>>({})
  const [pending, setPending] = useState<{ date: string; apply: (d: Day) => Day }[]>([])
  const [foods, setFoods] = useState(() => cached<Food[]>('/api/food/foods') ?? [])
  const [recipes, setRecipes] = useState(() => cached<Recipe[]>('/api/food/recipes') ?? [])
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [note, setNote] = useState('')
  const [openMeal, setOpenMeal] = useState<Meal | null>(initialMeal)
  const [usuals, setUsuals] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState<'' | 'plan' | 'replace' | 'log' | 'copy'>('')
  const [school, setSchool] = useState(() => localStorage.getItem('stacked.school') !== '0')
  const [party, setParty] = useState({ date: '', all: false, protein: false })
  // meals slide in on a first load and after planning, not every time the screen is shown
  const [arrive, setArrive] = useState(() => !cached(dayPath(today())))
  const viewing = useRef(date)
  // bumped by every save: an answer asked for before it is out of date
  const seq = useRef(0)

  // the screen is the last server answer plus the taps still being saved
  const shown = days[date] ?? cached<Day>(dayPath(date))
  const day = shown && pending.reduce((d, p) => (p.date === date ? p.apply(d) : d), shown)

  const load = useCallback(async (d: string) => {
    const at = seq.current
    const x = await api<Day>(dayPath(d))
    if (at === seq.current) setDays((all) => ({ ...all, [d]: x }))
  }, [])
  const refresh = useCallback(async () => {
    const d = viewing.current, at = seq.current
    try {
      const [, f] = await Promise.all([load(d), api<Food[]>('/api/food/foods')])
      if (at !== seq.current) return
      setFoods(f)
      setLoadError('')
    } catch (e) {
      if (d === viewing.current) setLoadError((e as Error).message)
    }
  }, [load])
  const prefetch = useCallback((d: string) => {
    for (const x of [addDays(d, -1), addDays(d, 1)]) load(x).catch(() => {})
  }, [load])

  useEffect(() => {
    refresh()
    api<Recipe[]>('/api/food/recipes').then(setRecipes, () => {})
    // the meal sheet opens with these
    api('/api/food/usuals').catch(() => {})
    api('/api/food/eatout').catch(() => {})
  }, [refresh])
  useEffect(() => prefetch(date), [date, prefetch])
  useRefreshOnFocus(refresh)

  function go(d: string) {
    viewing.current = d
    setDate(d)
    setArrive(false)
    setError('')
    setLoadError('')
    setNote('')
    refresh()
  }

  /** Show a change at once, then save it. A failed save drops it from the screen again. */
  async function change(apply: (d: Day) => Day, save: () => Promise<unknown>, failed = '', undoText = '') {
    if (!day) return
    const tap = { date, apply }, next = apply(day)
    setParty({ date, all: earned(`all ${date}`, allEaten(day), allEaten(next)), protein: earned(`protein ${date}`, proteinHit(day), proteinHit(next)) })
    seq.current++
    setPending((x) => [...x, tap])
    setError('')
    try {
      await (undoText ? undoable(undoText, save) : inOrder(save))
      setDays((all) => {
        const base = all[tap.date] ?? cached<Day>(dayPath(tap.date))
        return base ? { ...all, [tap.date]: apply(base) } : all
      })
    } catch (e) {
      if (e !== UNDONE) setError(failed + (e as Error).message)
      if (failed && e !== UNDONE) window.scrollTo(0, 0)
    }
    seq.current++
    setPending((x) => x.filter((p) => p !== tap))
    if (tap.date !== viewing.current) load(tap.date).catch(() => {})
    refresh()
  }
  const setEaten = (meal: Meal, eaten: boolean) =>
    change((d) => ({ ...d, meals: d.meals.map((m) => (m.meal === meal ? { ...m, eaten } : m)) }), () => api('/api/food/eaten', { method: 'PUT', body: { date, meal, eaten } }))

  // plans the week of the viewed day; 409 means future days already have meals, so ask before replacing
  async function planWeek(replace: boolean) {
    if (busy) return
    setBusy(replace ? 'replace' : 'plan')
    setConfirm(false)
    setNote('')
    try {
      const res = await inOrder(() => fetch('/api/food/plan-week', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ weekStart: monday(date), today: today(), replace, school }) }))
      if (res.status === 409) return setConfirm(true)
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `Request failed (${res.status})`)
      seq.current++
      window.scrollTo(0, 0)
      await refresh()
      setArrive(true)
      setNote('Your week is planned.')
      prefetch(viewing.current)
    } catch (e) {
      setNote((e as Error).message)
      window.scrollTo(0, 0)
    } finally {
      setBusy('')
    }
  }

  async function logToMoney() {
    setBusy('log')
    try {
      const { amountCents } = await inOrder(() => api<{ amountCents: number }>('/api/food/log-to-money', { method: 'POST', body: { date } }))
      seq.current++
      await refresh()
      setNote(`Added ${money(amountCents)} to Money as Food.`)
    } catch (e) {
      setNote((e as Error).message)
    }
    setBusy('')
  }

  async function copyYesterday() {
    setBusy('copy')
    try {
      await inOrder(() => api('/api/food/copy', { method: 'POST', body: { from: addDays(date, -1), to: date } }))
      seq.current++
      setNote('')
      await refresh()
    } catch (e) {
      setNote((e as Error).message || 'Nothing to copy')
    }
    setBusy('')
  }

  const schoolBox = (
    <label className="press type-label flex min-h-11 cursor-pointer items-center gap-3 rounded-lg">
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
    // skeleton rows only when meals are really about to change (a re-plan asks first)
    const planning = busy === 'replace' || (busy === 'plan' && !planned)
    const t = day.targets, tot = day.totals
    const mine = party.date === day.date

    const rows = MEALS.map(([meal, title]) => {
      const m = day.meals.find((x) => x.meal === meal)
      if (!m) {
        return (
          <button key={meal} type="button" onClick={() => setOpenMeal(meal)} className="press type-label flex min-h-12 items-center gap-2 border-t py-1 text-left text-muted-foreground first:border-t-0">
            <span className="grid size-11 shrink-0 place-items-center"><Plus className="size-5" aria-hidden /></span>
            Add {title.toLowerCase()}
          </button>
        )
      }
      return (
        <div key={meal} className="flex items-center gap-2 border-t py-2 first:border-t-0">
          <Tick key={day.date} checked={m.eaten} label={`Ate ${m.name}`} onChange={(v) => setEaten(meal, v)} />
          <button type="button" onClick={() => setOpenMeal(meal)} className={cn('press flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left', m.eaten && 'text-muted-foreground')}>
            <span className="min-w-0 flex-1">
              <span className="type-caption block text-muted-foreground">{title}{m.eaten && ', eaten'}</span>
              <span className="type-label block">{m.name}</span>
              <span className="type-caption block text-muted-foreground tabular-nums">{n(m.cal)} cal, {n(m.protein)} g protein</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </div>
      )
    })
    const list = <Card className={cn('gap-0 px-3 py-1', arrive && 'stagger')}>{rows}</Card>

    return (
      <div className="flex flex-col gap-6">
        {planned ? (
          <div className="flex flex-col gap-3">
            {/* keyed by day: stepping to another day shows its numbers at once, with no counting or glow */}
            <Card key={day.date} className="gap-3 p-4">
              <div className="grid gap-1">
                <p><span className="type-display"><Num value={ate(day, 'cal')} /></span> <span className="text-muted-foreground">of {n(t.cal)} cal eaten</span></p>
                <Bar value={ate(day, 'cal')} max={t.cal} label="Calories eaten" />
              </div>
              <div className="grid gap-1">
                <p className="flex items-baseline gap-1">
                  <span className="type-heading tabular-nums"><Num value={ate(day, 'protein')} /></span>
                  <span className="text-muted-foreground">of {n(t.protein)} g protein</span>
                  {proteinHit(day) && <Check className={cn('size-5 shrink-0 self-center text-primary', mine && party.protein && 'pop')} strokeWidth={3} aria-label="Protein target reached" />}
                </p>
                <Bar value={r(ate(day, 'protein'))} max={t.protein} label="Protein eaten" celebrate={mine && party.protein} />
              </div>
              <details>
                <summary className="type-caption flex min-h-11 cursor-pointer items-center text-muted-foreground underline underline-offset-4">Carbs, fat and cost</summary>
                <div className="enter grid gap-1 tabular-nums">
                  <p>Carbs eaten: {n(ate(day, 'carbs'))} of {n(t.carbs)} g</p>
                  <p>Fat eaten: {n(ate(day, 'fat'))} of {n(t.fat)} g</p>
                  <p>Planned: {n(tot.cal)} cal, {n(tot.protein)} g protein, {n(tot.carbs)} g carbs, {n(tot.fat)} g fat</p>
                  <p>Day cost {money(tot.costCents)}, you paid {money(tot.myCostCents)}</p>
                </div>
              </details>
            </Card>
            {planning ? <Loading><MealsSkeleton /></Loading> : list}
            {/* floats over the bottom so it is seen from any scroll position and nothing shifts, then fades */}
            {mine && party.all && allEaten(day) && (
              <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-10 flex justify-center">
                <AllDone className="animate-[enter_0.22s_var(--ease-snap),fade-in_0.2s_ease-in_3s_reverse_forwards] rounded-full bg-card px-5 shadow-lg ring-1 ring-foreground/10" />
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Card className="gap-3 p-4">
              <h2 className="type-heading">Plan your week</h2>
              <p className="text-muted-foreground">Fills your meals with easy food you already like.</p>
              {schoolBox}
              <Button className="h-12" disabled={!!busy} onClick={() => planWeek(false)}>{busy === 'plan' || busy === 'replace' ? 'Planning…' : 'Plan my week'}</Button>
              <Button variant="ghost" className="h-11" onClick={() => setUsuals(true)}>Choose my usual meals</Button>
              <Button variant="ghost" className="h-11 text-muted-foreground" disabled={!!busy} onClick={copyYesterday}>{busy === 'copy' ? 'Copying…' : 'Copy yesterday'}</Button>
            </Card>
            {planning && <Loading><MealsSkeleton /></Loading>}
          </div>
        )}

        {tot.unloggedMyCostCents > 0 && (
          <Button variant="outline" className="h-11" disabled={!!busy || pending.length > 0} onClick={logToMoney}>{busy === 'log' ? 'Adding…' : `Add my ${money(tot.unloggedMyCostCents)} to Money`}</Button>
        )}

        <div className="flex flex-col gap-2">
          {!planned && <More title="Add one meal"><div className="grid">{rows}</div></More>}
          <More title="Plan and usual meals">
            {planned && (
              <>
                {schoolBox}
                <Button variant="outline" className="h-11" disabled={!!busy} onClick={() => planWeek(false)}>{busy === 'plan' || busy === 'replace' ? 'Planning…' : 'Re-plan the rest of the week'}</Button>
              </>
            )}
            <Button variant="outline" className="h-11" onClick={() => setUsuals(true)}>Choose my usual meals</Button>
          </More>
          <More title="Goal, targets and foods">
            <FoodLibrary foods={foods} targets={t} onChange={refresh} />
          </More>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Segmented label="Food view" options={[['meals', 'Meals'], ['groceries', 'Groceries']] as const} value={view} onChange={(v) => { setArrive(false); setView(v) }} />
        {view === 'meals' && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" className="size-11" aria-label="Previous day" onClick={() => go(addDays(date, -1))}><ChevronLeft /></Button>
            {/* the arrows never move, so tapping through days stays put */}
            <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
              <p className="type-heading">{label}</p>
              {date !== today() && <Button variant="outline" className="enter h-11" onClick={() => go(today())}>Today</Button>}
            </div>
            <Button variant="ghost" className="size-11" aria-label="Next day" onClick={() => go(addDays(date, 1))}><ChevronRight /></Button>
          </div>
        )}
      </div>
      {view === 'groceries' ? <Groceries onPlan={() => setView('meals')} /> : (
        <div className="flex flex-col gap-3">
          <Alert>{error || loadError}</Alert>
          {note && <p role="status" className="enter type-caption text-muted-foreground">{note}</p>}
          {day ? meals(day) : !loadError && <DaySkeleton />}
        </div>
      )}
      {openMeal && day && (
        <MealSheet
          meal={openMeal}
          title={MEALS.find(([m]) => m === openMeal)![1]}
          day={day}
          foods={foods}
          recipes={recipes}
          error={error || loadError}
          done={party.date === day.date && party.all && allEaten(day) && <AllDone />}
          onEaten={(v) => setEaten(openMeal, v)}
          change={change}
          onClose={() => setOpenMeal(null)}
        />
      )}
      {usuals && <UsualsSheet recipes={recipes} onClose={() => setUsuals(false)} onPlan={() => { setUsuals(false); planWeek(false) }} />}
      {confirm && (
        <Sheet title="Replace this week's plan?" onClose={() => setConfirm(false)}>
          <p className="text-muted-foreground">Meals you already ate or added to Money stay.</p>
          <Button className="h-12" disabled={!!busy} onClick={() => planWeek(true)}>Replace</Button>
          <Button variant="outline" className="h-11" onClick={() => setConfirm(false)}>Keep it</Button>
        </Sheet>
      )}
    </div>
  )
}
