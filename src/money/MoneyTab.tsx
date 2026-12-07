import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import { api, money, toCents, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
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

const today = () => new Date().toLocaleDateString('en-CA')
const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const select =
  'h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&>option]:bg-background'

export default function MoneyTab() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [txs, setTxs] = useState<Tx[]>([])
  const [cats, setCats] = useState<Category[]>([])
  const [loadError, setLoadError] = useState('')
  const [open, setOpen] = useState(false)

  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState('')
  const [firstBudget, setFirstBudget] = useState('')
  const [budgetError, setBudgetError] = useState('')

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([
        api<Summary>(`/api/money/summary?today=${today()}`),
        api<Category[]>('/api/money/categories'),
      ])
      const t = await api<Tx[]>(`/api/money/transactions?from=${s.weeks[0].weekStart}&to=${s.weekEnd}`)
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

  async function add(e: FormEvent) {
    e.preventDefault()
    const amountCents = toCents(amount)
    if (amountCents === null) return setFormError('Enter an amount above $0.')
    if (!date) return setFormError('Pick a date.')
    setFormError('')
    try {
      await api('/api/money/transactions', {
        method: 'POST',
        body: { kind, amountCents, categoryId: kind === 'expense' && categoryId ? Number(categoryId) : null, note: note.trim(), date },
      })
      setAmount('')
      setNote('')
      await refresh()
    } catch (err) {
      setFormError((err as Error).message)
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
  const maxWeek = Math.max(1, s.weeklyBudgetCents ?? 0, ...s.weeks.map((w) => w.spentCents))

  return (
    <div className="flex flex-col gap-4">
      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}

      <CheckIn onChange={refresh} />

      {s.weeklyBudgetCents === null ? (
        <Card className="p-4">
          <form onSubmit={setBudget} className="grid gap-3">
            <p className="font-medium">Set a weekly budget to start tracking.</p>
            <Input className="h-11" inputMode="decimal" placeholder="$50" aria-label="Weekly budget" value={firstBudget} onChange={(e) => setFirstBudget(e.target.value)} />
            {budgetError && <p role="alert" className="text-sm text-destructive">{budgetError}</p>}
            <Button type="submit" className="h-11">Set weekly budget</Button>
          </form>
        </Card>
      ) : (
        <Card className="gap-1 p-4">
          <p className="text-sm text-muted-foreground">
            Left to spend · {short(s.weekStart)} – {short(s.weekEnd)}
          </p>
          <p className={cn('text-4xl font-bold tracking-tight', (s.availableCents ?? 0) < 0 && 'text-destructive')}>
            {money(s.availableCents ?? 0)}
          </p>
          <p className="text-sm text-muted-foreground">
            {money(s.weeklyBudgetCents)} budget {s.carryCents < 0 ? '−' : '+'} {money(Math.abs(s.carryCents))} carried − {money(s.spentCents)} spent
          </p>
          <p className="text-sm text-muted-foreground">Income this week: {money(s.incomeCents)}</p>
          <p className="text-sm text-muted-foreground">Saved so far: {money(s.savedCents)}</p>
        </Card>
      )}

      <Card className="p-4">
        <form onSubmit={add} className="grid gap-3">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            {(['expense', 'income'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                aria-pressed={kind === k}
                className={cn('h-11 rounded-md text-sm font-medium capitalize', kind === k ? 'bg-background text-foreground shadow' : 'text-muted-foreground')}
              >
                {k}
              </button>
            ))}
          </div>
          <Input className="h-11" inputMode="decimal" placeholder="Amount" aria-label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          {kind === 'expense' && (
            <select className={select} aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Uncategorized</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}
          <Input className="h-11" type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input className="h-11" placeholder="Note (optional)" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
          {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
          <Button type="submit" className="h-11">Add {kind}</Button>
        </form>
      </Card>

      <Card className="p-4">
        <h2 className="font-medium">Spending by category</h2>
        {s.byCategory.length === 0 ? (
          <p className="text-sm text-muted-foreground">No spending yet this week.</p>
        ) : (
          s.byCategory.map((c) => (
            <div key={c.categoryId ?? 'none'} className="grid gap-1">
              <div className="flex justify-between text-sm">
                <span>{c.name}</span>
                <span>{money(c.cents)}</span>
              </div>
              <div className="h-2 rounded-full bg-muted">
                <div className="h-2 rounded-full bg-primary" style={{ width: `${(c.cents / maxCat) * 100}%` }} />
              </div>
            </div>
          ))
        )}
      </Card>

      <Card className="p-4">
        <h2 className="font-medium">Last 8 weeks</h2>
        <div className="relative mt-2 h-36">
          {s.weeklyBudgetCents !== null && (
            <div
              className="absolute inset-x-0 border-t border-dashed border-muted-foreground"
              style={{ bottom: `${(s.weeklyBudgetCents / maxWeek) * 100}%` }}
              title="Weekly budget"
            />
          )}
          <div className="absolute inset-0 flex items-end gap-1.5">
            {s.weeks.map((w, i) => (
              <div
                key={w.weekStart}
                className={cn('flex-1 rounded-t', i === s.weeks.length - 1 ? 'bg-primary' : 'bg-muted-foreground/40')}
                style={{ height: `${(w.spentCents / maxWeek) * 100}%`, minHeight: w.spentCents ? 2 : 0 }}
                title={money(w.spentCents)}
              />
            ))}
          </div>
        </div>
        <div className="flex gap-1.5">
          {s.weeks.map((w) => (
            <span key={w.weekStart} className="flex-1 text-center text-[10px] text-muted-foreground">{short(w.weekStart)}</span>
          ))}
        </div>
        {s.weeklyBudgetCents !== null && <p className="text-xs text-muted-foreground">Dashed line = weekly budget</p>}
      </Card>

      <Card className="gap-1 p-4">
        <h2 className="font-medium">Recent entries</h2>
        {txs.length === 0 && <p className="text-sm text-muted-foreground">Nothing logged yet.</p>}
        {txs.map((t) => (
          <div key={t.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate">{t.kind === 'income' ? 'Income' : catName(t.categoryId)}{t.note && ` · ${t.note}`}</p>
              <p className="text-xs text-muted-foreground">{short(t.date)}</p>
            </div>
            <span className={cn('font-medium', t.kind === 'income' && 'text-green-500')}>
              {t.kind === 'income' ? '+' : '−'}{money(t.amountCents)}
            </span>
            <DeleteButton label="Delete entry" onDelete={() => remove(t.id)} />
          </div>
        ))}
      </Card>

      <Card className="p-4">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-11 items-center justify-between font-medium">
          Budget &amp; categories
          <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
        </button>
        {open && <Settings budgetCents={s.weeklyBudgetCents} categories={cats} onChange={refresh} />}
      </Card>
    </div>
  )
}
