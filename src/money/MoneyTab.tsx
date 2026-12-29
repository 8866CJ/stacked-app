import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, cached, money, toCents, today, useRefreshOnFocus } from '@/lib/api'
import { undoable, UNDONE } from '@/lib/saves'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Bar, Loading, More, Num, Segmented, Skeleton } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import CheckIn from './CheckIn'
import DeleteButton from './DeleteButton'
import { applyTx, type Summary, type Tx } from './optimistic'
import Settings, { type Category } from './Settings'

const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const summaryPath = () => `/api/money/summary?today=${today()}`
const txPath = (s: Summary) => `/api/money/transactions?from=${s.weeks[0].weekStart}&to=${s.weekEnd}`
const newestFirst = (a: Tx, b: Tx) => b.date.localeCompare(a.date) || b.id - a.id
const why = (e: unknown, what: string) => `${what}: ${e instanceof TypeError ? "can't reach the server." : (e as Error).message}`
// Ids for rows the server hasn't numbered yet: above any real id, so they sort first within their day.
const TEMP = 1e15
let nextTemp = TEMP

export function MoneySkeleton() {
  return (
    <Loading>
      <div className="flex flex-col gap-6">
        <Skeleton className="h-48 rounded-xl" />
        <Skeleton className="h-107 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-36 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    </Loading>
  )
}

function Weeks({ weeks, budget, grow }: { weeks: Summary['weeks']; budget: number | null; grow: boolean }) {
  const [picked, setPicked] = useState<string | null>(null)
  const last = weeks[weeks.length - 1]
  const sel = weeks.find((w) => w.weekStart === picked) ?? last
  const max = Math.max(1, budget ?? 0, ...weeks.map((w) => w.spentCents))
  const budgetText = budget === null ? '' : money(budget).replace(/\.00$/, '')
  const summary = `Spending by week. ${weeks.map((w) => `Week of ${short(w.weekStart)}: ${money(w.spentCents)}`).join('. ')}.${budget === null ? '' : ` Weekly budget ${budgetText}.`}`
  return (
    <>
      <div className={cn('relative mt-2 h-32', budget !== null && 'mr-12')}>
        <div role="img" aria-label={summary} className="absolute inset-0 flex gap-1">
          {weeks.map((w) => {
            const share = w.spentCents / max
            return (
              <div key={w.weekStart} onClick={() => setPicked(w.weekStart)} className={cn('press flex flex-1 cursor-pointer justify-center rounded-md', w.weekStart === picked && 'bg-muted')}>
                <div className="h-full w-full max-w-6 overflow-hidden">
                  {/* Full height, slid down to its share: grows and rescales with transform only */}
                  <div
                    className={cn('h-full rounded-t transition-transform duration-200 ease-(--ease-snap)', grow && 'starting:translate-y-full', w.weekStart === picked && w !== last ? 'bg-foreground' : w === last ? 'bg-primary' : 'bg-muted-foreground/30')}
                    style={{ transform: share ? `translateY(min(${(1 - share) * 100}%, calc(100% - 2px)))` : 'translateY(100%)' }}
                  />
                </div>
              </div>
            )
          })}
        </div>
        {budget !== null && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted-foreground" style={{ bottom: `${(budget / max) * 100}%` }}>
            <span className="absolute left-full top-0 -translate-y-1/2 pl-1 text-[11px] tabular-nums text-muted-foreground">{budgetText}</span>
          </div>
        )}
      </div>
      <div aria-hidden className={cn('flex gap-1', budget !== null && 'mr-12')}>
        {weeks.map((w, i) => (
          <span key={w.weekStart} className="flex min-w-0 flex-1 justify-center whitespace-nowrap text-[11px] text-muted-foreground">
            {(weeks.length - 1 - i) % 2 === 0 ? short(w.weekStart) : ''}
          </span>
        ))}
      </div>
      <p aria-live="polite" className="type-label tabular-nums">
        {sel === last ? 'This week' : `Week of ${short(sel.weekStart)}`}: {money(sel.spentCents)}
      </p>
      {budget !== null && <p className="type-caption text-muted-foreground">Dashed line is your weekly budget.</p>}
    </>
  )
}

export default function MoneyTab() {
  const [summary, setSummary] = useState(() => cached<Summary>(summaryPath()))
  const [txs, setTxs] = useState<Tx[] | null>(() => {
    const s = cached<Summary>(summaryPath())
    return s && cached<Tx[]>(txPath(s))
  })
  const [cats, setCats] = useState(() => cached<Category[]>('/api/money/categories') ?? [])
  const [loadError, setLoadError] = useState('')
  const [all, setAll] = useState(false)

  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState(() => localStorage.getItem('stacked.category') ?? '')
  const [date, setDate] = useState<string | null>(null) // null = today
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [added, setAdded] = useState('')
  const [firstBudget, setFirstBudget] = useState('')
  const [budgetError, setBudgetError] = useState('')
  const [savingBudget, setSavingBudget] = useState(false)
  const [listError, setListError] = useState('')
  const [first] = useState(() => !cached(summaryPath())) // entrance animations only when there was nothing to show
  const seq = useRef(0) // only the newest reload may land
  const writing = useRef(0) // adds and deletes in flight: an answer fetched meanwhile could undo or double them
  const addedAt = useRef(0)
  const [rowKeys] = useState(() => new Map<number, number>()) // real id -> temporary id, so a saved row isn't remounted
  const [newCats] = useState(() => new Set<number | null>())

  const refresh = useCallback(async () => {
    const n = ++seq.current
    try {
      const [s, c] = await Promise.all([api<Summary>(summaryPath()), api<Category[]>('/api/money/categories')])
      const t = await api<Tx[]>(txPath(s))
      if (n !== seq.current || writing.current) return
      setSummary(s)
      setCats(c)
      setTxs(t)
      setLoadError('')
    } catch (e) {
      if (n === seq.current) setLoadError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])
  useRefreshOnFocus(refresh)

  // A remembered or deleted category that no longer exists counts as none.
  const selected = cats.some((c) => String(c.id) === categoryId) ? categoryId : ''

  // Puts an entry on screen (1) or takes it off (-1), ahead of the server.
  function show(t: Tx, sign: 1 | -1) {
    setSummary((s) => s && applyTx(s, t, sign, cats))
    const listed = summary !== null && t.date >= summary.weeks[0].weekStart && t.date <= summary.weekEnd
    setTxs((list) => {
      if (sign === -1) return list && list.filter((x) => x.id !== t.id)
      return listed ? [t, ...(list ?? []).filter((x) => x.id !== t.id)].sort(newestFirst) : list
    })
  }

  // Every write ends in a reload, which is what settles the numbers.
  async function write(fn: () => Promise<void>) {
    writing.current++
    seq.current++
    try {
      await fn()
    } finally {
      writing.current--
      refresh()
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    // The field empties the moment Add is tapped, so the second half of a double tap is ignored here.
    if (saving || (!amount && Date.now() - addedAt.current < 600)) return
    const amountCents = toCents(amount)
    const day = date ?? today()
    setAdded('')
    if (amountCents === null) return setFormError('Enter an amount above $0.')
    if (!day) return setFormError('Pick a date.')
    const body = { kind, amountCents, categoryId: kind === 'expense' && selected ? Number(selected) : null, note: note.trim(), date: day }
    const temp: Tx = { id: ++nextTemp, ...body }
    addedAt.current = Date.now()
    setFormError('')
    setSaving(true)
    setAmount('')
    setNote('')
    newCats.add(body.categoryId)
    show(temp, 1)
    await write(async () => {
      try {
        const row = await api<Tx>('/api/money/transactions', { method: 'POST', body })
        rowKeys.set(row.id, temp.id)
        setTxs((list) => list && list.map((t) => (t.id === temp.id ? row : t)))
        if (kind === 'expense') localStorage.setItem('stacked.category', selected)
        setAdded(`Added ${money(amountCents)}`)
      } catch (err) {
        show(temp, -1)
        setAmount((now) => now || amount)
        setNote((now) => now || note)
        setFormError(why(err, 'Not added'))
      } finally {
        setSaving(false)
      }
    })
  }

  async function setBudget(e: FormEvent) {
    e.preventDefault()
    if (savingBudget) return
    const cents = toCents(firstBudget)
    if (cents === null) return setBudgetError('Enter a budget above $0.')
    setSavingBudget(true)
    try {
      await api('/api/money/budget', { method: 'PUT', body: { weeklyBudgetCents: cents, today: today() } })
      setBudgetError('')
      await refresh()
    } catch (err) {
      setBudgetError((err as Error).message)
    } finally {
      setSavingBudget(false)
    }
  }

  async function remove(t: Tx) {
    setListError('')
    show(t, -1)
    await write(async () => {
      try {
        await undoable(`${t.kind === 'income' ? 'Income' : catName(t.categoryId)} ${money(t.amountCents)} deleted`, () => api(`/api/money/transactions/${t.id}`, { method: 'DELETE' }))
      } catch (err) {
        show(t, 1)
        if (err !== UNDONE) setListError(why(err, 'Not deleted'))
      }
    })
  }

  if (!summary) return loadError ? <Alert>{loadError}</Alert> : <MoneySkeleton />

  const s = summary
  const catName = (id: number | null) => cats.find((c) => c.id === id)?.name ?? 'Uncategorized'
  const maxCat = Math.max(1, ...s.byCategory.map((c) => c.cents))
  const available = s.availableCents ?? 0
  const pot = available + s.spentCents // budget plus carry

  return (
    <div className={cn('flex flex-col gap-6', first && 'stagger')}>
      <Alert>{loadError}</Alert>

      {s.weeklyBudgetCents === null ? (
        <Card className="p-4">
          <form onSubmit={setBudget} className="grid gap-3">
            <label htmlFor="first-budget" className="type-heading">Set a weekly budget to start tracking.</label>
            <Input id="first-budget" className="h-11" inputMode="decimal" placeholder="$50" value={firstBudget} onChange={(e) => setFirstBudget(e.target.value)} />
            <Alert>{budgetError}</Alert>
            <Button type="submit" className="h-11" disabled={savingBudget}>{savingBudget ? 'Saving…' : 'Set weekly budget'}</Button>
          </form>
        </Card>
      ) : (
        <Card className="gap-3 p-4">
          <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-muted-foreground">
            <span className="type-label">Left this week</span>
            <span className="type-caption">{short(s.weekStart)} to {short(s.weekEnd)}</span>
          </p>
          <p className={cn('type-display', available < 0 && 'text-destructive')}><Num value={available} format={money} /></p>
          <Bar value={s.spentCents} max={Math.max(1, pot)} label="Spent this week" />
          <p className="tabular-nums">Spent <Num value={s.spentCents} format={money} /> of {money(pot)}</p>
          <dl className="type-caption flex flex-wrap gap-x-4 gap-y-1 tabular-nums text-muted-foreground">
            {([['Carried', s.carryCents], ['Income', s.incomeCents], ['Saved so far', s.savedCents]] as const).map(([label, cents]) => (
              <div key={label} className="flex gap-1">
                <dt>{label}</dt>
                <dd><Num value={cents} format={money} /></dd>
              </div>
            ))}
          </dl>
        </Card>
      )}

      <Card className="p-4">
        <form onSubmit={add} className="grid gap-3">
          <Segmented label="Entry type" options={[['expense', 'Expense'], ['income', 'Income']] as const} value={kind} onChange={setKind} />
          <Input className="h-14 text-center text-2xl font-semibold tabular-nums md:text-2xl" inputMode="decimal" placeholder="$0.00" aria-label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          {kind === 'expense' && cats.length > 0 && (
            <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
              {cats.map((c) => {
                const on = selected === String(c.id)
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setCategoryId(on ? '' : String(c.id))}
                    className={cn('type-label press h-11 max-w-full truncate rounded-full border px-4 outline-none [transition-property:transform] focus-visible:ring-3 focus-visible:ring-ring/50', on ? 'border-primary bg-primary text-primary-foreground active:bg-primary!' : 'bg-card')}
                  >
                    {c.name}
                  </button>
                )
              })}
            </div>
          )}
          <div className="relative">
            <details>
              <summary className="type-label press flex h-11 w-fit cursor-pointer list-none items-center rounded-lg text-muted-foreground underline underline-offset-4 [&::-webkit-details-marker]:hidden">
                {date && date !== today() ? `Dated ${short(date)}` : 'Add date or note'}
              </summary>
              <div className="enter grid gap-3">
                <label className="type-label grid gap-1 text-muted-foreground">
                  Date
                  <Input className="h-11 text-foreground" type="date" value={date ?? today()} onChange={(e) => setDate(e.target.value)} />
                </label>
                <label className="type-label grid gap-1 text-muted-foreground">
                  Note (optional)
                  <Input className="h-11 text-foreground" value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
              </div>
            </details>
            {/* Sits beside the line above, so showing it moves nothing */}
            <p role="status" className="type-caption pointer-events-none absolute top-0 right-0 flex h-11 items-center tabular-nums text-muted-foreground">
              {added && <span className="enter">{added}</span>}
            </p>
          </div>
          <Alert>{formError}</Alert>
          <Button type="submit" className="h-12" disabled={saving}>{saving ? 'Adding…' : `Add ${kind}`}</Button>
        </form>
      </Card>

      <CheckIn onChange={refresh} />

      <Card className="gap-3 p-4">
        <h2 className="type-heading">This week by category</h2>
        {s.byCategory.length === 0 ? (
          <p className="text-muted-foreground">No spending yet this week.</p>
        ) : (
          s.byCategory.map((c) => (
            <div key={c.categoryId ?? 'none'} className={cn('grid gap-1', newCats.has(c.categoryId) && 'enter')}>
              <div className="type-label flex justify-between gap-2">
                <span className="min-w-0 truncate">{c.name}</span>
                <span className="tabular-nums"><Num value={c.cents} format={money} /></span>
              </div>
              <Bar value={c.cents} max={maxCat} label={c.name} />
            </div>
          ))
        )}
      </Card>

      <Card className="gap-2 p-4">
        <h2 className="type-heading">Last 8 weeks</h2>
        <Weeks weeks={s.weeks} budget={s.weeklyBudgetCents} grow={first} />
      </Card>

      <Card className="gap-2 p-4">
        <h2 className="type-heading">Recent entries</h2>
        <Alert>{listError}</Alert>
        {txs?.length === 0 && <p className="text-muted-foreground">Nothing logged yet.</p>}
        {(all ? txs : txs?.slice(0, 8))?.map((t) => {
          const key = rowKeys.get(t.id) ?? t.id
          return (
            <div key={key} className={cn('flex items-center gap-2', key > TEMP && 'enter')}>
              <div className="min-w-0 flex-1">
                <p className="type-label truncate">{t.kind === 'income' ? 'Income' : catName(t.categoryId)}{t.note && ` · ${t.note}`}</p>
                <p className="type-caption text-muted-foreground">{short(t.date)}</p>
              </div>
              <span className="type-label tabular-nums">
                {t.kind === 'income' ? '+' : '−'}{money(t.amountCents)}
              </span>
              {t.id > TEMP ? <span className="size-11 shrink-0" /> : <DeleteButton label="Delete entry" onDelete={() => remove(t)} />}
            </div>
          )
        })}
        {!all && (txs?.length ?? 0) > 8 && (
          <Button variant="ghost" className="h-11" onClick={() => setAll(true)}>Show all</Button>
        )}
      </Card>

      <More title="Budget and categories">
        <Settings budgetCents={s.weeklyBudgetCents} categories={cats} onChange={refresh} />
      </More>
    </div>
  )
}
