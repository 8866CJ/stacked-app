import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronRight, Plus, X } from 'lucide-react'
import { api, cached, monday, money, toCents, today, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Bar, Sheet, Tick } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { fmtW, toDisplay, toKg, type Unit } from '@/gym/units'
import type { Meal, MealSummary } from '@/food/types'

type Macros = { cal: number; protein: number }
type Today = {
  money: { availableCents: number | null; weeklyBudgetCents: number | null }
  food: { meals: MealSummary[]; next: Meal | null; eaten: Macros; targets: Macros; thaw: string | null }
  workout: { status: 'active' | 'done' | 'rest' | 'week-done' | 'due'; doneThisWeek: number; goal: number }
  weight: { loggedToday: boolean; lastKg: number | null }
  unit: Unit
}
type Suggestion = { deltaCal: number; reason: string } | null

type Prompt = Event & { prompt: () => Promise<unknown> }
let installPrompt: Prompt | null = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installPrompt = e as Prompt
})

const num = (n: number) => Math.round(n).toLocaleString('en-US')

export function greeting(name?: string) {
  const h = new Date().getHours()
  const g = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  const first = name?.trim().split(/\s+/)[0]
  return first ? `${g}, ${first}` : g
}

function InstallHint() {
  const [hidden, setHidden] = useState(
    () => !!localStorage.getItem('stacked.installHintDismissed') || matchMedia('(display-mode: standalone)').matches || !!(navigator as unknown as { standalone?: boolean }).standalone,
  )
  if (hidden) return null
  return (
    <Card className="flex-row items-start gap-2 p-4">
      <div className="flex-1 text-sm">
        <p className="font-medium">Put Stacked on your home screen</p>
        <p className="text-muted-foreground">On iPhone, open it in Safari, tap Share, then Add to Home Screen.</p>
        {installPrompt && <Button className="mt-2 h-11" onClick={() => installPrompt?.prompt()}>Install app</Button>}
      </div>
      <Button variant="ghost" className="-mt-2 -mr-2 size-11" aria-label="Dismiss" onClick={() => { localStorage.setItem('stacked.installHintDismissed', '1'); setHidden(true) }}>
        <X />
      </Button>
    </Card>
  )
}

/** One number, one button: used for quick spending and the weigh-in. */
function NumberSheet({ title, label, initial, hint, onSave, onClose }: { title: string; label: string; initial: string; hint?: string; onSave: (v: string) => Promise<string | void>; onClose: () => void }) {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const problem = await onSave(value)
      if (problem) setError(problem)
      else onClose()
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <label className="grid gap-1 text-sm text-muted-foreground">
          {label}
          <Input data-autofocus className="h-16 text-center text-3xl font-semibold text-foreground tabular-nums md:text-3xl" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} />
        </label>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        <Alert>{error}</Alert>
        <Button type="submit" className="h-12 text-base" disabled={busy}>Save</Button>
      </form>
    </Sheet>
  )
}

function Row({ tick, title, detail, done, onOpen, action }: { tick?: ReactNode; title: string; detail: string; done?: boolean; onOpen: () => void; action?: ReactNode }) {
  return (
    <li className="flex min-h-16 items-center gap-1 border-t py-1 first:border-t-0">
      {tick}
      <button type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted-foreground">{title}</span>
          <span className={cn('line-clamp-2 text-base', done && 'text-muted-foreground')}>{detail}</span>
        </span>
        {!action && <ChevronRight className="size-5 shrink-0 text-muted-foreground" />}
      </button>
      {action}
    </li>
  )
}

export default function HomeTab({ onOpen }: { onOpen: (id: string, meal?: Meal) => void }) {
  const [data, setData] = useState(() => cached<Today>(`/api/today?date=${today()}`))
  const [suggestion, setSuggestion] = useState<Suggestion>(null)
  const [error, setError] = useState('')
  const [sheet, setSheet] = useState<'spend' | 'weight' | null>(null)
  const [planning, setPlanning] = useState(false)
  const [school, setSchool] = useState(() => localStorage.getItem('stacked.school') !== '0')

  const seq = useRef(0) // only the newest load may apply, so a slow one can't untick a meal
  const load = useCallback(async () => {
    const d = today(), n = ++seq.current
    api<{ suggestion: Suggestion }>(`/api/goals?today=${d}`).then((g) => setSuggestion(g.suggestion), () => {})
    try {
      const t = await api<Today>(`/api/today?date=${d}`)
      if (n !== seq.current) return
      setData(t)
      setError('')
    } catch (e) {
      if (n === seq.current) setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])
  useRefreshOnFocus(load)

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn()
      setError('')
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function eat(m: MealSummary, eaten: boolean) {
    const mark = (v: boolean) => setData((p) => p && { ...p, food: { ...p.food, meals: p.food.meals.map((x) => (x.meal === m.meal ? { ...x, eaten: v } : x)) } })
    seq.current++
    mark(eaten)
    run(() => api('/api/food/eaten', { method: 'PUT', body: { date: today(), meal: m.meal, eaten } }).catch((e) => { mark(!eaten); throw e }))
  }

  async function planWeek() {
    setPlanning(true)
    try {
      await api('/api/food/plan-week', { method: 'POST', body: { weekStart: monday(today()), today: today(), replace: false, school } })
      await load()
      setPlanning(false)
    } catch (e) {
      // Later days are already planned: Food has the "replace?" question.
      if ((e as Error).message.includes('already has meals')) return onOpen('food')
      setError((e as Error).message)
      setPlanning(false)
    }
  }

  if (!data) return <p className="text-sm text-muted-foreground">{error || 'Loading…'}</p>

  const { food, workout, weight, unit } = data
  const next = food.meals.find((m) => m.meal === food.next && !m.eaten)
  const workoutText = {
    active: 'Workout in progress',
    done: 'Done for today',
    rest: 'Rest day, you trained yesterday',
    'week-done': `All ${workout.goal} done this week`,
    due: `20 min at home, ${workout.doneThisWeek} of ${workout.goal} this week`,
  }[workout.status]
  const available = data.money.availableCents

  return (
    <div className="flex flex-col gap-4">
      <Alert>{error}</Alert>

      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => onOpen('money')} className="min-w-0 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="block text-sm text-muted-foreground">{available === null ? 'Money' : 'Left this week'}</span>
          <span className={cn('block text-4xl font-semibold tracking-tight tabular-nums', available !== null && available < 0 && 'text-destructive', available === null && 'text-2xl')}>
            {available === null ? 'Set a budget' : money(available)}
          </span>
        </button>
        <Button variant="outline" className="h-11 rounded-full px-4" onClick={() => setSheet('spend')}><Plus />Spent</Button>
      </div>

      {food.meals.length === 0 ? (
        <Card className="gap-3 p-5">
          <h2 className="text-lg font-semibold">Plan your meals in one tap</h2>
          <p className="text-muted-foreground">Fills the rest of this week with food you like and makes the shopping list.</p>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="size-6 accent-primary" checked={school} onChange={(e) => { setSchool(e.target.checked); localStorage.setItem('stacked.school', e.target.checked ? '1' : '0') }} />
            School this week
          </label>
          <Button className="h-12 text-base" disabled={planning} onClick={planWeek}>{planning ? 'Planning…' : 'Plan my week'}</Button>
        </Card>
      ) : next ? (
        <Card className="gap-3 bg-accent p-5 text-accent-foreground ring-0">
          <div>
            <p className="text-sm">Next up: {next.title.toLowerCase()}</p>
            <h2 className="text-xl font-semibold text-foreground">{next.name}</h2>
            <p className="text-sm tabular-nums">{num(next.cal)} cal, {num(next.protein)} g protein</p>
          </div>
          <Button className="h-12 text-base" onClick={() => eat(next, true)}>I ate this</Button>
        </Card>
      ) : null}

      <section aria-label="Today" className="grid gap-2">
        <h2 className="text-lg font-semibold">Today</h2>
        <Card className="gap-0 px-3 py-1">
          <ul>
            {food.meals.map((m) => (
              <Row key={m.meal} title={m.title} detail={m.name} done={m.eaten} onOpen={() => onOpen('food', m.meal)} tick={<Tick checked={m.eaten} label={`${m.title} eaten`} onChange={(v) => eat(m, v)} />} />
            ))}
            {food.thaw && <Row title="Tonight" detail={`Move meat to the fridge for tomorrow: ${food.thaw.toLowerCase()}`} onOpen={() => onOpen('food')} />}
            <Row
              title="Workout"
              detail={workoutText}
              done={workout.status !== 'due' && workout.status !== 'active'}
              onOpen={() => onOpen('gym')}
              action={(workout.status === 'due' || workout.status === 'active') && <Button className="h-11 px-4" onClick={() => onOpen('gym')}>{workout.status === 'active' ? 'Resume' : 'Start'}</Button>}
            />
            <Row
              title="Weigh-in"
              detail={weight.lastKg === null ? 'Not logged yet' : `${weight.loggedToday ? 'Logged' : 'Last'}: ${fmtW(weight.lastKg, unit)}`}
              done={weight.loggedToday}
              onOpen={() => onOpen('progress')}
              action={!weight.loggedToday && <Button variant="outline" className="h-11 px-4" onClick={() => setSheet('weight')}>Log</Button>}
            />
          </ul>
        </Card>
      </section>

      {food.meals.length > 0 && (
        <Card className="gap-3 p-4">
          {([['Calories', food.eaten.cal, food.targets.cal, ''], ['Protein', food.eaten.protein, food.targets.protein, ' g']] as const).map(([label, v, max, u]) => (
            <div key={label} className="grid gap-1.5">
              <p className="flex justify-between"><span>{label}</span><span className="text-muted-foreground tabular-nums">{num(v)} of {num(max)}{u}</span></p>
              <Bar label={label} value={v} max={max} />
            </div>
          ))}
        </Card>
      )}

      {suggestion && (
        <Card className="gap-2 p-4">
          <h2 className="font-medium">Weekly calorie check-in</h2>
          <p className="text-muted-foreground">{suggestion.reason}</p>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" onClick={() => run(() => api('/api/goals/adjust', { method: 'POST', body: { today: today(), deltaCal: suggestion.deltaCal } }))}>
              {suggestion.deltaCal > 0 ? 'Add' : 'Cut'} {Math.abs(suggestion.deltaCal)} cal
            </Button>
            <Button variant="outline" className="h-11" onClick={() => run(() => api('/api/goals/dismiss', { method: 'POST', body: { today: today() } }))}>Not now</Button>
          </div>
        </Card>
      )}
      <InstallHint />

      {sheet === 'spend' && (
        <NumberSheet
          title="Log spending"
          label="How much did you spend?"
          initial=""
          hint="Want a category or note? Add it in Money instead."
          onClose={() => setSheet(null)}
          onSave={async (v) => {
            const amountCents = toCents(v)
            if (amountCents === null) return 'Enter an amount above $0.'
            await api('/api/money/transactions', { method: 'POST', body: { kind: 'expense', amountCents, categoryId: null, note: 'Quick add', date: today() } })
            await load()
          }}
        />
      )}
      {sheet === 'weight' && (
        <NumberSheet
          title="Weigh in"
          label={`Weight in ${unit}`}
          initial={weight.lastKg === null ? '' : String(toDisplay(weight.lastKg, unit))}
          onClose={() => setSheet(null)}
          onSave={async (v) => {
            const kg = toKg(Number(v), unit)
            if (!v.trim() || !(kg >= 20 && kg <= 300)) return `Enter a weight from ${fmtW(20, unit)} to ${fmtW(300, unit)}.`
            await api('/api/progress/weights', { method: 'PUT', body: { date: today(), weightKg: kg } })
            await load()
          }}
        />
      )}
    </div>
  )
}
