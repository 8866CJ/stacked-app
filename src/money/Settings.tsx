import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { api, cached, money, today, toCents } from '@/lib/api'
import { undoable, UNDONE } from '@/lib/saves'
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
  const [busy, setBusy] = useState<string[]>([]) // saves in flight, by control
  const [gone, setGone] = useState<number[]>([]) // categories being deleted
  const [initial] = useState(() => new Set(categories.map((c) => c.id)))
  const typedPrefs = useRef(false) // a late first answer must not overwrite what was typed
  const editPrefs = (next: typeof prefs) => {
    typedPrefs.current = true
    setPrefs(next)
  }
  useEffect(() => {
    api<Prefs>('/api/money/prefs')
      .then((p) => { if (!typedPrefs.current) setPrefs({ savingsPct: String(p.savingsPct), payWeeks: String(p.payWeeks) }) })
      .catch((e) => setError((e as Error).message))
  }, [])

  async function run(key: string, fn: () => Promise<unknown>) {
    if (busy.includes(key)) return false
    setBusy((b) => [...b, key])
    setError('')
    try {
      await fn()
      await onChange()
      return true
    } catch (e) {
      if (e !== UNDONE) setError((e as Error).message)
      return false
    } finally {
      setBusy((b) => b.filter((k) => k !== key))
    }
  }

  function saveBudget(e: FormEvent) {
    e.preventDefault()
    const cents = toCents(budget)
    if (cents === null) return setError('Enter a budget above $0.')
    run('budget', async () => {
      await api('/api/money/budget', {
        method: 'PUT',
        body: { weeklyBudgetCents: cents, today: today() },
      })
      setBudget('')
    })
  }

  function savePrefs(e: FormEvent) {
    e.preventDefault()
    run('prefs', () => api('/api/money/prefs', { method: 'PUT', body: { savingsPct: Number(prefs.savingsPct), payWeeks: Number(prefs.payWeeks) } }))
  }

  function addCat(e: FormEvent) {
    e.preventDefault()
    const name = newCat.trim()
    if (!name) return
    run('add', async () => {
      await api('/api/money/categories', { method: 'POST', body: { name } })
      setNewCat('')
    })
  }

  async function rename(id: number, name: string) {
    const ok = await run(`name${id}`, () => api(`/api/money/categories/${id}`, { method: 'PATCH', body: { name } }))
    // Kept until the list shows the new name, so the old one never flashes back.
    if (ok) setEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([k, v]) => k !== String(id) || v.trim() !== name)))
  }

  // Leaves at once; comes back if the delete fails.
  async function removeCat(id: number) {
    setGone((g) => [...g, id])
    await run(`del${id}`, () => undoable(`${categories.find((c) => c.id === id)?.name ?? 'Category'} deleted`, () => api(`/api/money/categories/${id}`, { method: 'DELETE' })))
    setGone((g) => g.filter((x) => x !== id))
  }

  return (
    <div className="grid gap-6 pt-2">
      <form onSubmit={saveBudget} className="grid gap-2">
        <label htmlFor="budget" className="type-label text-muted-foreground">
          New weekly budget{budgetCents !== null && ` (now ${money(budgetCents)})`}
        </label>
        <div className="flex gap-2">
          <Input id="budget" className="h-11" inputMode="decimal" placeholder="$0" value={budget} onChange={(e) => setBudget(e.target.value)} />
          <Button type="submit" variant="secondary" className="h-11 w-24" disabled={busy.includes('budget')}>{busy.includes('budget') ? 'Saving…' : 'Save'}</Button>
        </div>
        <p className="type-caption text-muted-foreground">Set automatically when you check in with a paycheck.</p>
      </form>

      <form onSubmit={savePrefs} className="grid gap-2">
        <div className="grid grid-cols-2 items-end gap-2">
          <label className="type-label grid gap-1 text-muted-foreground">
            Savings per paycheck (%)
            <Input className="h-11 text-foreground" inputMode="numeric" value={prefs.savingsPct} onChange={(e) => editPrefs({ ...prefs, savingsPct: e.target.value })} />
          </label>
          <label className="type-label grid gap-1 text-muted-foreground">
            Weeks between paychecks
            <Input className="h-11 text-foreground" inputMode="numeric" value={prefs.payWeeks} onChange={(e) => editPrefs({ ...prefs, payWeeks: e.target.value })} />
          </label>
        </div>
        <Button type="submit" variant="secondary" className="h-11" disabled={busy.includes('prefs')}>{busy.includes('prefs') ? 'Saving…' : 'Save paycheck settings'}</Button>
      </form>

      <div className="grid gap-1">
        <p className="type-label text-muted-foreground">Categories</p>
        {categories.filter((c) => !gone.includes(c.id)).map((c) => {
          const val = edits[c.id] ?? c.name
          return (
            <div key={c.id} className={initial.has(c.id) ? 'flex items-center gap-2' : 'enter flex items-center gap-2'}>
              <Input className="h-11" aria-label="Category name" value={val} onChange={(e) => setEdits({ ...edits, [c.id]: e.target.value })} />
              {val.trim() !== c.name && val.trim() !== '' && (
                <Button
                  variant="secondary"
                  className="size-11"
                  aria-label="Save name"
                  disabled={busy.includes(`name${c.id}`)}
                  onClick={() => rename(c.id, val.trim())}
                >
                  <Check />
                </Button>
              )}
              <DeleteButton label={`Delete ${c.name}`} onDelete={() => removeCat(c.id)} />
            </div>
          )
        })}
        <form onSubmit={addCat} className="mt-2 flex gap-2">
          <Input className="h-11" placeholder="New category" aria-label="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <Button type="submit" variant="secondary" className="h-11 w-24" disabled={busy.includes('add')}>{busy.includes('add') ? 'Adding…' : 'Add'}</Button>
        </form>
      </div>

      <Alert>{error}</Alert>
    </div>
  )
}
