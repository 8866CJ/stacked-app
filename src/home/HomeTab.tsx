import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { Check, ChevronRight, Plus, X } from 'lucide-react'
import { api, cached, monday, money, toCents, today, useRefreshOnFocus } from '@/lib/api'
import { offerUndo, queued, settled } from '@/lib/saves'
import AchievementsCard from '@/achievements/AchievementsCard'
import { openAchievements } from '@/achievements/store'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Bar, Burst, Loading, Num, Sheet, Skeleton, Tick } from '@/components/ui/kit'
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
type View = Today & { suggestion: Suggestion }
/** A tap, as a change to what the server last said. Applying it twice gives the same answer. */
type Edit = (t: View) => View
type SheetKind = 'spend' | 'weight'
type Failure = { text: string; retry?: { kind: SheetKind; value: string } }

// Outside the component, so a tap still saves (and can report failing) after switching tabs.
let store: { server: Today | null; suggestion: Suggestion; edits: Edit[]; failure: Failure | null; loadError: string } = { server: null, suggestion: null, edits: [], failure: null, loadError: '' }
const listeners = new Set<() => void>()
function put(patch: Partial<typeof store>) {
  store = { ...store, ...patch }
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
let seq = 0 // only the newest load may apply

const todayPath = () => `/api/today?date=${today()}`
const goalsPath = () => `/api/goals?today=${today()}`

async function load() {
  const n = ++seq
  await settled() // read only after every save has landed
  const landed = store.edits
  const goals = api<{ suggestion: Suggestion }>(goalsPath()).then((g) => g.suggestion, () => undefined)
  try {
    const server = await api<Today>(todayPath())
    if (n !== seq) return
    put({ server, loadError: '' })
    const suggestion = await goals
    if (n !== seq) return
    put({ suggestion: suggestion === undefined ? store.suggestion : suggestion, edits: store.edits.filter((e) => !landed.includes(e)) })
  } catch (e) {
    if (n === seq) put({ loadError: (e as Error).message })
  }
}

/** Shows the change now and saves behind it. A failed save takes the change back. */
function change(edit: Edit, request: () => Promise<unknown>, failed: (why: string) => Failure) {
  put({ edits: [...store.edits, edit], failure: null })
  queued(request).then(
    () => void load(),
    (e: Error) => {
      put({ edits: store.edits.filter((x) => x !== edit), failure: failed(e.message) })
      load()
    },
  )
}

const eatEdit = (meal: Meal, eaten: boolean): Edit => (t) => {
  const i = t.food.meals.findIndex((x) => x.meal === meal), m = t.food.meals[i]
  if (!m || m.eaten === eaten) return t
  const meals = t.food.meals.map((x) => (x === m ? { ...x, eaten } : x))
  // A local guess at what's next until the server answers.
  const at = meals.findIndex((x) => x.meal === t.food.next)
  let next = t.food.next
  if (eaten && next === meal) next = meals.slice(i + 1).find((x) => !x.eaten)?.meal ?? null
  if (!eaten && (at < 0 || i < at)) next = meal
  const sign = eaten ? 1 : -1
  return { ...t, food: { ...t.food, meals, next, eaten: { cal: t.food.eaten.cal + sign * m.cal, protein: t.food.eaten.protein + sign * m.protein } } }
}

/** True the first time it's asked on a given day, so a celebration doesn't repeat. */
function firstToday(what: string) {
  const key = `stacked.cheer.${what}`
  if (localStorage.getItem(key) === today()) return false
  localStorage.setItem(key, today())
  return true
}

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

export function HomeSkeleton() {
  return (
    <Loading>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Skeleton className="mb-1 h-3.5 w-24" />
            <Skeleton className="h-11 w-44" />
          </div>
          <Skeleton className="h-11 w-24 rounded-full" />
        </div>
        <Skeleton className="h-40 rounded-xl" />
        <div className="grid gap-3">
          <Skeleton className="h-6 w-20" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-[3.125rem]" />
            <Skeleton className="h-[3.125rem]" />
          </div>
          <Card className="gap-0 px-3 py-1">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="flex h-16 items-center gap-3 border-t first:border-t-0">
                <Skeleton className="size-7 shrink-0 rounded-full" />
                <div className="grid flex-1 gap-1.5">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-4 w-40" />
                </div>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </Loading>
  )
}

function InstallHint() {
  const [hidden, setHidden] = useState(
    () => !!localStorage.getItem('stacked.installHintDismissed') || matchMedia('(display-mode: standalone)').matches || !!(navigator as unknown as { standalone?: boolean }).standalone,
  )
  if (hidden) return null
  return (
    <Card className="flex-row items-start gap-2 p-4">
      <div className="flex-1">
        <p className="type-label">Put Stacked on your home screen</p>
        <p className="type-caption text-muted-foreground">On iPhone, open it in Safari, tap Share, then Add to Home Screen.</p>
        {installPrompt && <Button className="mt-2 h-11" onClick={() => installPrompt?.prompt()}>Install app</Button>}
      </div>
      <Button variant="ghost" className="-mt-2 -mr-2 size-11" aria-label="Dismiss" onClick={() => { localStorage.setItem('stacked.installHintDismissed', '1'); setHidden(true) }}>
        <X />
      </Button>
    </Card>
  )
}

/** One number, one button: used for quick spending and the weigh-in. onSave returns what's wrong with the value, or nothing once it has taken it. */
function NumberSheet({ title, label, initial, hint, onSave, onClose }: { title: string; label: string; initial: string; hint?: string; onSave: (v: string) => string | void; onClose: () => void }) {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState('')
  const sent = useRef(false) // the sheet takes a moment to slide away: a second tap must not save again
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (sent.current) return
    const problem = onSave(value)
    if (problem) return setError(problem)
    sent.current = true
    e.currentTarget.closest('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true })) // the Sheet's own way of closing
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <label className="type-label grid gap-1 text-muted-foreground">
          {label}
          <Input data-autofocus className="h-16 text-center text-3xl font-semibold text-foreground tabular-nums md:text-3xl" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} />
        </label>
        {hint && <p className="type-caption text-muted-foreground">{hint}</p>}
        <Alert>{error}</Alert>
        <Button type="submit" className="h-12">Save</Button>
      </form>
    </Sheet>
  )
}

function Row({ tick, title, detail, done, onOpen, action }: { tick?: ReactNode; title: string; detail: string; done?: boolean; onOpen: () => void; action?: ReactNode }) {
  return (
    <li className="flex min-h-16 items-center gap-1 border-t py-1 first:border-t-0">
      {tick}
      <button type="button" onClick={onOpen} className="press flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="min-w-0 flex-1">
          <span className="type-caption block text-muted-foreground">{title}</span>
          <span className={cn('type-label line-clamp-2', done && 'text-muted-foreground')}>{detail}</span>
        </span>
        {!action && <ChevronRight className="size-5 shrink-0 text-muted-foreground" />}
      </button>
      {action}
    </li>
  )
}

export default function HomeTab({ onOpen }: { onOpen: (id: string, meal?: Meal) => void }) {
  const state = useSyncExternalStore(subscribe, () => store)
  const [firstLoad] = useState(() => !cached(todayPath()))
  const [sheet, setSheet] = useState<{ kind: SheetKind; value?: string } | null>(null)
  const [planning, setPlanning] = useState(false)
  const [school, setSchool] = useState(() => localStorage.getItem('stacked.school') !== '0')
  const [swapped, setSwapped] = useState(false) // a tap changed what's next
  const [cheer, setCheer] = useState({ meals: false, protein: false })
  const lastAte = useRef(-Infinity)

  useEffect(() => {
    load()
  }, [])
  useRefreshOnFocus(load)

  // An emptied cache (units changed, logged out, a new day) means the stored answer is stale.
  const hit = cached<Today>(todayPath())
  const server = hit && (state.server ?? hit)
  const empty = !hit
  useEffect(() => {
    if (empty) load() // past midnight with the app open: nothing stored for the new day yet
  }, [empty])
  const failure = state.failure
  const problem = failure?.text ?? state.loadError

  if (!server) return state.loadError ? <Alert>{state.loadError}</Alert> : <HomeSkeleton />

  const suggestion = state.server ? state.suggestion : (cached<{ suggestion: Suggestion }>(goalsPath())?.suggestion ?? null)
  const view = state.edits.reduce<View>((t, edit) => edit(t), { ...server, suggestion })
  const { food, workout, weight, unit } = view
  const next = food.meals.find((m) => m.meal === food.next && !m.eaten)
  const allEaten = food.meals.length > 0 && food.meals.every((m) => m.eaten)
  const workoutText = {
    active: 'Workout in progress',
    done: 'Done for today',
    rest: 'Rest day, you trained yesterday',
    'week-done': `All ${workout.goal} done this week`,
    due: `20 min at home, ${workout.doneThisWeek} of ${workout.goal} this week`,
  }[workout.status]
  const available = view.money.availableCents

  function eat(m: MealSummary, eaten: boolean) {
    const date = today()
    const edit = eatEdit(m.meal, eaten)
    const after = edit(view)
    if (after.food.next !== view.food.next) setSwapped(true)
    const reached = view.food.eaten.protein < food.targets.protein && after.food.eaten.protein >= food.targets.protein
    setCheer({
      meals: eaten && after.food.meals.every((x) => x.eaten) && firstToday('meals'),
      protein: eaten && (cheer.protein || (reached && firstToday('protein'))),
    })
    change(edit, () => api('/api/food/eaten', { method: 'PUT', body: { date, meal: m.meal, eaten } }), (why) => ({ text: `Couldn't save ${m.title.toLowerCase()}. ${why}` }))
  }

  function ateNext(m: MealSummary, at: number) {
    // the card moves on to the next meal at once, so a double tap would tick two
    if (at - lastAte.current < 500) return
    lastAte.current = at
    eat(m, true)
  }

  function answerCheckIn(deltaCal: number | null) {
    const date = today()
    const cal = food.targets.cal + (deltaCal ?? 0)
    change(
      (t) => ({ ...t, suggestion: null, food: { ...t.food, targets: { ...t.food.targets, cal } } }),
      () => (deltaCal === null ? api('/api/goals/dismiss', { method: 'POST', body: { today: date } }) : api('/api/goals/adjust', { method: 'POST', body: { today: date, deltaCal } })),
      (why) => ({ text: why }),
    )
  }

  function spend(value: string) {
    const amountCents = toCents(value)
    if (amountCents === null) return 'Enter an amount above $0.'
    const date = today()
    const left = available === null ? null : available - amountCents
    change(
      (t) => ({ ...t, money: { ...t.money, availableCents: left } }),
      async () => {
        const row = await api<{ id: number }>('/api/money/transactions', { method: 'POST', body: { kind: 'expense', amountCents, categoryId: null, note: 'Quick add', date } })
        offerUndo(`Logged ${money(amountCents)}`, () =>
          change(
            (t) => ({ ...t, money: { ...t.money, availableCents: t.money.availableCents === null ? null : t.money.availableCents + amountCents } }),
            () => api(`/api/money/transactions/${row.id}`, { method: 'DELETE' }),
            (why) => ({ text: `Couldn't undo ${money(amountCents)}. ${why}` }),
          ))
      },
      (why) => ({ text: `Couldn't save ${money(amountCents)}. ${why}`, retry: { kind: 'spend', value } }),
    )
  }

  function weighIn(value: string) {
    const kg = toKg(Number(value), unit)
    if (!value.trim() || !(kg >= 20 && kg <= 300)) return `Enter a weight from ${fmtW(20, unit)} to ${fmtW(300, unit)}.`
    const date = today()
    change(
      (t) => ({ ...t, weight: { loggedToday: true, lastKg: kg } }),
      () => api('/api/progress/weights', { method: 'PUT', body: { date, weightKg: kg } }),
      (why) => ({ text: `Couldn't save ${value.trim()} ${unit}. ${why}`, retry: { kind: 'weight', value } }),
    )
  }

  async function planWeek() {
    setPlanning(true)
    put({ failure: null })
    try {
      await api('/api/food/plan-week', { method: 'POST', body: { weekStart: monday(today()), today: today(), replace: false, school } })
      await load()
      setPlanning(false)
    } catch (e) {
      // Later days are already planned: Food has the "replace?" question.
      if ((e as Error).message.includes('already has meals')) return onOpen('food')
      put({ failure: { text: (e as Error).message } })
      setPlanning(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {problem && (
        <div className="grid justify-items-start gap-2">
          <Alert key={problem}>{problem}</Alert>
          {failure?.retry && (
            <Button variant="outline" className="h-11" onClick={() => { put({ failure: null }); setSheet(failure.retry!) }}>Try again</Button>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => onOpen('money')} className="press min-w-0 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="type-caption block text-muted-foreground">{available === null ? 'Money' : 'Left this week'}</span>
          <span className={cn('block', available === null ? 'type-title' : 'type-display', available !== null && available < 0 && 'text-destructive')}>
            {available === null ? 'Set a budget' : <Num value={available} format={money} />}
          </span>
        </button>
        <Button variant="outline" className="h-11 rounded-full px-4" onClick={() => setSheet({ kind: 'spend' })}><Plus />Spent</Button>
      </div>

      {food.meals.length === 0 ? (
        <Card className="gap-3 p-5">
          <h2 className="type-heading">Plan your meals in one tap</h2>
          <p className="text-muted-foreground">Fills the rest of this week with food you like and makes the shopping list.</p>
          <label className="press flex min-h-11 items-center gap-3 rounded-lg">
            <input type="checkbox" className="size-6 accent-primary" checked={school} onChange={(e) => { setSchool(e.target.checked); localStorage.setItem('stacked.school', e.target.checked ? '1' : '0') }} />
            School this week
          </label>
          <Button className="h-12" disabled={planning} onClick={planWeek}>{planning ? 'Planning…' : 'Plan my week'}</Button>
        </Card>
      ) : next ? (
        <Card className="gap-3 bg-accent p-5 text-accent-foreground ring-0">
          <div key={next.meal} className={swapped ? 'enter' : undefined}>
            <p className="type-caption">Next up: {next.title.toLowerCase()}</p>
            <h2 className="type-heading text-foreground">{next.name}</h2>
            <p className="type-caption tabular-nums">{num(next.cal)} cal, {num(next.protein)} g protein</p>
          </div>
          <Button className="h-12" onClick={(e) => ateNext(next, e.timeStamp)}>
            I ate this
          </Button>
        </Card>
      ) : allEaten ? (
        // After a tap it keeps the height of the card it replaces, so the list under your finger stays put.
        <Card className={cn('flex-row items-center justify-center gap-3 px-4', swapped && 'enter min-h-40')}>
          {cheer.meals && (
            <span className="relative grid size-11 shrink-0 place-items-center">
              <Burst />
              <span className="pop grid size-9 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-5" strokeWidth={3} /></span>
            </span>
          )}
          <p role="status" className="type-heading">All meals eaten today.</p>
        </Card>
      ) : null}

      <section aria-label="Today" className="grid gap-3">
        <h2 className="type-heading">Today</h2>
        {food.meals.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {([['Calories', food.eaten.cal, food.targets.cal, '', false], ['Protein', food.eaten.protein, food.targets.protein, ' g', true]] as const).map(([label, v, max, u, protein]) => (
              <div key={label} className="grid content-start gap-1.5">
                <div>
                  <p className="type-caption flex items-center gap-1 text-muted-foreground">
                    {label}
                    {protein && v >= max && <Check aria-hidden className={cn('size-4 text-primary', cheer.protein && 'pop')} strokeWidth={3} />}
                  </p>
                  <p className="type-label tabular-nums"><Num value={v} /> of {num(max)}{u}</p>
                </div>
                <Bar label={label} value={v} max={max} celebrate={protein && cheer.protein} />
              </div>
            ))}
          </div>
        )}
        <Card className="gap-0 px-3 py-1">
          <ul className={firstLoad ? 'stagger' : undefined}>
            {food.meals.map((m) => (
              <Row key={m.meal} title={m.title} detail={m.name} done={m.eaten} onOpen={() => onOpen('food', m.meal)} tick={<Tick checked={m.eaten} label={`${m.title} eaten`} onChange={(v) => eat(m, v)} />} />
            ))}
            {food.thaw && <Row title="Tonight" detail={`Move meat to the fridge for tomorrow: ${food.thaw.toLowerCase()}`} onOpen={() => onOpen('food')} />}
            <Row
              title="Workout"
              detail={workoutText}
              done={workout.status !== 'due' && workout.status !== 'active'}
              onOpen={() => onOpen('gym')}
              // one primary button on screen: the card above has it when there is one
              action={(workout.status === 'due' || workout.status === 'active') && <Button variant={next || food.meals.length === 0 ? 'outline' : 'default'} className="h-11 px-4" onClick={() => onOpen('gym')}>{workout.status === 'active' ? 'Resume' : 'Start'}</Button>}
            />
            <Row
              title="Weigh-in"
              detail={weight.lastKg === null ? 'Not logged yet' : `${weight.loggedToday ? 'Logged' : 'Last'}: ${fmtW(weight.lastKg, unit)}`}
              done={weight.loggedToday}
              onOpen={() => onOpen('progress')}
              action={!weight.loggedToday && <Button variant="outline" className="h-11 px-4" onClick={() => setSheet({ kind: 'weight' })}>Log</Button>}
            />
          </ul>
        </Card>
      </section>

      <AchievementsCard onOpen={openAchievements} />

      {view.suggestion && (
        <Card className="gap-2 p-4">
          <h2 className="type-heading">Weekly calorie check-in</h2>
          <p className="text-muted-foreground">{view.suggestion.reason}</p>
          <div className="flex gap-2">
            <Button variant="secondary" className="h-11 flex-1" onClick={() => answerCheckIn(view.suggestion!.deltaCal)}>
              {view.suggestion.deltaCal > 0 ? 'Add' : 'Cut'} {Math.abs(view.suggestion.deltaCal)} cal
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => answerCheckIn(null)}>Not now</Button>
          </div>
        </Card>
      )}
      <InstallHint />

      {sheet?.kind === 'spend' && (
        <NumberSheet
          title="Log spending"
          label="How much did you spend?"
          initial={sheet.value ?? ''}
          hint="Want a category or note? Add it in Money instead."
          onClose={() => setSheet(null)}
          onSave={spend}
        />
      )}
      {sheet?.kind === 'weight' && (
        <NumberSheet
          title="Weigh in"
          label={`Weight in ${unit}`}
          initial={sheet.value ?? (weight.lastKg === null ? '' : String(toDisplay(weight.lastKg, unit)))}
          onClose={() => setSheet(null)}
          onSave={weighIn}
        />
      )}
    </div>
  )
}
