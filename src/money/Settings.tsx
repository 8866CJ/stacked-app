import { useEffect, useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { api, cached, money, today, toCents } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert } from '@/components/ui/kit'
import DeleteButton from './DeleteButton'

export type Category = { id: number; name: string }
type Prefs = { savingsPct: number; payWeeks: number }

export default function Settings({
  budgetCents,
  categories,
  onChange,
}: {
  budgetCents: number | null
  categories: Category[]
  onChange: () => Promise<void>
}) {
  const [budget, setBudget] = useState('')
  const [newCat, setNewCat] = useState('')
  const [edits, setEdits] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [prefs, setPrefs] = useState(() => {
    const p = cached<Prefs>('/api/money/prefs')
    return { savingsPct: String(p?.savingsPct ?? 20), payWeeks: String(p?.payWeeks ?? 2) }
  })
  useEffect(() => {
    api<Prefs>('/api/money/prefs')
      .then((p) => setPrefs({ savingsPct: String(p.savingsPct), payWeeks: String(p.payWeeks) }))
      .catch((e) => setError((e as Error).message))
  }, [])

  async function run(fn: () => Promise<unknown>) {
    setError('')
    try {
      await fn()
      await onChange()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function saveBudget(e: FormEvent) {
    e.preventDefault()
    const cents = toCents(budget)
    if (cents === null) return setError('Enter a budget above $0.')
    run(async () => {
      await api('/api/money/budget', {
        method: 'PUT',
        body: { weeklyBudgetCents: cents, today: today() },
      })
      setBudget('')
    })
  }

  function savePrefs(e: FormEvent) {
    e.preventDefault()
    run(() => api('/api/money/prefs', { method: 'PUT', body: { savingsPct: Number(prefs.savingsPct), payWeeks: Number(prefs.payWeeks) } }))
  }

  function addCat(e: FormEvent) {
    e.preventDefault()
    const name = newCat.trim()
    if (!name) return
    run(async () => {
      await api('/api/money/categories', { method: 'POST', body: { name } })
      setNewCat('')
    })
  }

  return (
    <div className="grid gap-5 pt-2">
      <form onSubmit={saveBudget} className="grid gap-2">
        <label htmlFor="budget" className="text-sm text-muted-foreground">
          New weekly budget{budgetCents !== null && ` (now ${money(budgetCents)})`}
        </label>
        <div className="flex gap-2">
          <Input id="budget" className="h-11" inputMode="decimal" placeholder="$0" value={budget} onChange={(e) => setBudget(e.target.value)} />
          <Button type="submit" className="h-11">Save</Button>
        </div>
        <p className="text-xs text-muted-foreground">Set automatically when you check in with a paycheck.</p>
      </form>

      <form onSubmit={savePrefs} className="grid gap-2">
        <div className="grid grid-cols-2 items-end gap-2">
          <label className="grid gap-1 text-sm text-muted-foreground">
            Savings per paycheck (%)
            <Input className="h-11 text-foreground" inputMode="numeric" value={prefs.savingsPct} onChange={(e) => setPrefs({ ...prefs, savingsPct: e.target.value })} />
          </label>
          <label className="grid gap-1 text-sm text-muted-foreground">
            Weeks between paychecks
            <Input className="h-11 text-foreground" inputMode="numeric" value={prefs.payWeeks} onChange={(e) => setPrefs({ ...prefs, payWeeks: e.target.value })} />
          </label>
        </div>
        <Button type="submit" variant="secondary" className="h-11">Save paycheck settings</Button>
      </form>

      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">Categories</p>
        {categories.map((c) => {
          const val = edits[c.id] ?? c.name
          return (
            <div key={c.id} className="flex items-center gap-2">
              <Input className="h-11" aria-label="Category name" value={val} onChange={(e) => setEdits({ ...edits, [c.id]: e.target.value })} />
              {val.trim() !== c.name && val.trim() !== '' && (
                <Button
                  variant="secondary"
                  className="size-11"
                  aria-label="Save name"
                  onClick={() =>
                    run(async () => {
                      await api(`/api/money/categories/${c.id}`, { method: 'PATCH', body: { name: val.trim() } })
                      setEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== String(c.id))))
                    })
                  }
                >
                  <Check />
                </Button>
              )}
              <DeleteButton label={`Delete ${c.name}`} onDelete={() => run(() => api(`/api/money/categories/${c.id}`, { method: 'DELETE' }))} />
            </div>
          )
        })}
        <form onSubmit={addCat} className="mt-2 flex gap-2">
          <Input className="h-11" placeholder="New category" aria-label="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <Button type="submit" className="h-11">Add</Button>
        </form>
      </div>

      <Alert>{error}</Alert>
    </div>
  )
}
