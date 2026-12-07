import { useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { api, money, toCents } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DeleteButton from './DeleteButton'

export type Category = { id: number; name: string }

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
        body: { weeklyBudgetCents: cents, today: new Date().toLocaleDateString('en-CA') },
      })
      setBudget('')
    })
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
        <p className="text-sm text-muted-foreground">
          Weekly budget{budgetCents !== null && `: ${money(budgetCents)}`}
        </p>
        <div className="flex gap-2">
          <Input className="h-11" inputMode="decimal" placeholder="New amount" value={budget} onChange={(e) => setBudget(e.target.value)} />
          <Button type="submit" className="h-11">Save</Button>
        </div>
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
          <Input className="h-11" placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <Button type="submit" className="h-11">Add</Button>
        </form>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
