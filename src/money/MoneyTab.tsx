import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, cached, money, toCents, today, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Bar, More, Segmented } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import CheckIn from './CheckIn'
import DeleteButton from './DeleteButton'
import Settings, { type Category } from './Settings'

type Summary = {
  weekStart: string
  weekEnd: string
  weeklyBudgetCents: number | null
  carryCents: number
  availableCents: number | null
  spentCents: number
  incomeCents: number
  savedCents: number
  byCategory: { categoryId: number | null; name: string; cents: number }[]
  weeks: { weekStart: string; spentCents: number }[]
}
type Tx = { id: number; kind: 'income' | 'expense'; amountCents: number; categoryId: number | null; note: string; date: string }

const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const summaryPath = () => `/api/money/summary?today=${today()}`
const txPath = (s: Summary) => `/api/money/transactions?from=${s.weeks[0].weekStart}&to=${s.weekEnd}`

function Weeks({ weeks, budget }: { weeks: Summary['weeks']; budget: number | null }) {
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
          {weeks.map((w) => (
            <div key={w.weekStart} onClick={() => setPicked(w.weekStart)} className="flex flex-1 cursor-pointer items-end justify-center">
              <div
                className={cn('w-full max-w-6 rounded-t', w === last ? 'bg-primary' : w === sel ? 'bg-muted-foreground/70' : 'bg-muted-foreground/30')}
                style={{ height: `${(w.spentCents / max) * 100}%`, minHeight: w.spentCents ? 2 : 0 }}
              />
            </div>
          ))}
        </div>
        {budget !== null && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted-foreground" style={{ bottom: `${(budget / max) * 100}%` }}>
            <span className="absolute left-full top-0 -translate-y-1/2 pl-1 text-[10px] tabular-nums text-muted-foreground">{budgetText}</span>
          </div>
        )}
      </div>
      <div aria-hidden className={cn('flex gap-1', budget !== null && 'mr-12')}>
        {weeks.map((w, i) => (
          <span key={w.weekStart} className="flex min-w-0 flex-1 justify-center whitespace-nowrap text-[10px] text-muted-foreground">
            {(weeks.length - 1 - i) % 2 === 0 ? short(w.weekStart) : ''}
          </span>
        ))}
      </div>
      <p aria-live="polite" className="tabular-nums">
        {sel === last ? 'This week' : `Week of ${short(sel.weekStart)}`}: <span className="font-medium">{money(sel.spentCents)}</span>
      </p>
      {budget !== null && <p className="text-xs text-muted-foreground">Dashed line is your weekly budget.</p>}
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

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([api<Summary>(summaryPath()), api<Category[]>('/api/money/categories')])
      const t = await api<Tx[]>(txPath(s))
      setSummary(s)
      setCats(c)
      setTxs(t)
      setLoadError('')
    } catch (e) {
      setLoadError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])
  useRefreshOnFocus(refresh)

  // A remembered or deleted category that no longer exists counts as none.
  const selected = cats.some((c) => String(c.id) === categoryId) ? categoryId : ''

  async function add(e: FormEvent) {
    e.preventDefault()
    const amountCents = toCents(amount)
    const day = date ?? today()
    setAdded('')
    if (amountCents === null) return setFormError('Enter an amount above $0.')
    if (!day) return setFormError('Pick a date.')
    setFormError('')
    setSaving(true)
    try {
      await api('/api/money/transactions', {
        method: 'POST',
        body: { kind, amountCents, categoryId: kind === 'expense' && selected ? Number(selected) : null, note: note.trim(), date: day },
      })
      if (kind === 'expense') localStorage.setItem('stacked.category', selected)
      setAmount('')
      setNote('')
      setAdded(`Added ${money(amountCents)}`)
      await refresh()
    } catch (err) {
      setFormError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function setBudget(e: FormEvent) {
    e.preventDefault()
    const cents = toCents(firstBudget)
    if (cents === null) return setBudgetError('Enter a budget above $0.')
    try {
      await api('/api/money/budget', { method: 'PUT', body: { weeklyBudgetCents: cents, today: today() } })
      setBudgetError('')
      await refresh()
    } catch (err) {
      setBudgetError((err as Error).message)
    }
  }

  async function remove(id: number) {
    try {
      await api(`/api/money/transactions/${id}`, { method: 'DELETE' })
      await refresh()
    } catch (e) {
      setLoadError((e as Error).message)
    }
  }

  if (!summary) return <p className="text-sm text-muted-foreground">{loadError || 'Loading…'}</p>

  const s = summary
  const catName = (id: number | null) => cats.find((c) => c.id === id)?.name ?? 'Uncategorized'
  const maxCat = Math.max(1, ...s.byCategory.map((c) => c.cents))
  const available = s.availableCents ?? 0
  const pot = available + s.spentCents // budget plus carry

  return (
    <div className="flex flex-col gap-4">
      <Alert>{loadError}</Alert>

      {s.weeklyBudgetCents === null ? (
        <Card className="p-4">
          <form onSubmit={setBudget} className="grid gap-3">
            <label htmlFor="first-budget" className="font-medium">Set a weekly budget to start tracking.</label>
            <Input id="first-budget" className="h-11" inputMode="decimal" placeholder="$50" value={firstBudget} onChange={(e) => setFirstBudget(e.target.value)} />
            <Alert>{budgetError}</Alert>
            <Button type="submit" className="h-11">Set weekly budget</Button>
          </form>
        </Card>
      ) : (
        <Card className="gap-2 p-4">
          <p className="flex flex-wrap justify-between gap-x-2 text-muted-foreground">
            <span>Left this week</span>
            <span className="text-xs">{short(s.weekStart)} to {short(s.weekEnd)}</span>
          </p>
          <p className={cn('text-4xl font-semibold tracking-tight tabular-nums', available < 0 && 'text-destructive')}>{money(available)}</p>
          <Bar value={s.spentCents} max={Math.max(1, pot)} label="Spent this week" />
          <p className="tabular-nums">Spent {money(s.spentCents)} of {money(pot)}</p>
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
            {([['Carried', s.carryCents], ['Income', s.incomeCents], ['Saved so far', s.savedCents]] as const).map(([label, cents]) => (
              <div key={label} className="flex gap-1">
                <dt>{label}</dt>
                <dd>{money(cents)}</dd>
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
                    className={cn('h-11 max-w-full truncate rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card')}
                  >
                    {c.name}
                  </button>
                )
              })}
            </div>
          )}
          <details>
            <summary className="flex h-11 cursor-pointer list-none items-center text-muted-foreground underline underline-offset-4 [&::-webkit-details-marker]:hidden">
              {date && date !== today() ? `Dated ${short(date)}` : 'Add date or note'}
            </summary>
            <div className="grid gap-3">
              <label className="grid gap-1 text-muted-foreground">
                Date
                <Input className="h-11 text-foreground" type="date" value={date ?? today()} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label className="grid gap-1 text-muted-foreground">
                Note (optional)
                <Input className="h-11 text-foreground" value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            </div>
          </details>
          <Alert>{formError}</Alert>
          <Button type="submit" className="h-12 text-base" disabled={saving}>{saving ? 'Saving…' : `Add ${kind}`}</Button>
          <p role="status" className="text-center text-muted-foreground empty:hidden">{added}</p>
        </form>
      </Card>

      <CheckIn onChange={refresh} />

      <Card className="p-4">
        <h2 className="font-medium">This week by category</h2>
        {s.byCategory.length === 0 ? (
          <p className="text-muted-foreground">No spending yet this week.</p>
        ) : (
          s.byCategory.map((c) => (
            <div key={c.categoryId ?? 'none'} className="grid gap-1">
              <div className="flex justify-between gap-2">
                <span className="min-w-0 truncate">{c.name}</span>
                <span className="tabular-nums">{money(c.cents)}</span>
              </div>
              <div className="h-2 rounded-full bg-muted">
                <div className="h-2 rounded-full bg-primary" style={{ width: `${(c.cents / maxCat) * 100}%` }} />
              </div>
            </div>
          ))
        )}
      </Card>

      <Card className="gap-2 p-4">
        <h2 className="font-medium">Last 8 weeks</h2>
        <Weeks weeks={s.weeks} budget={s.weeklyBudgetCents} />
      </Card>

      <Card className="gap-1 p-4">
        <h2 className="font-medium">Recent entries</h2>
        {txs?.length === 0 && <p className="text-muted-foreground">Nothing logged yet.</p>}
        {(all ? txs : txs?.slice(0, 8))?.map((t) => (
          <div key={t.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate">{t.kind === 'income' ? 'Income' : catName(t.categoryId)}{t.note && ` · ${t.note}`}</p>
              <p className="text-xs text-muted-foreground">{short(t.date)}</p>
            </div>
            <span className={cn('font-medium tabular-nums', t.kind === 'income' && 'text-primary')}>
              {t.kind === 'income' ? '+' : '−'}{money(t.amountCents)}
            </span>
            <DeleteButton label="Delete entry" onDelete={() => remove(t.id)} />
          </div>
        ))}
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
