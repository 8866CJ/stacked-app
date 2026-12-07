import { useCallback, useEffect, useState } from 'react'
import { api, money, toCents, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { fmtDay, type Food } from './types'

type Item = { foodId: number; store: 'costco' | 'publix'; checked: boolean; name: string; serving: string; servings: number; costCents: number; myCostCents: number }
type List = { items: Item[]; totals: { costCents: number; myCostCents: number } }

const today = () => new Date().toLocaleDateString('en-CA')
const addDays = (d: string, n: number) => {
  const x = new Date(d + 'T00:00:00')
  x.setDate(x.getDate() + n)
  return x.toLocaleDateString('en-CA')
}
const monday = () => {
  const dow = new Date().getDay()
  return addDays(today(), dow === 0 ? -6 : 1 - dow)
}
const STORES = [['costco', 'Costco'], ['publix', 'Publix']] as const
const qty = (n: number) => String(Math.round(n * 10) / 10)

export default function Groceries() {
  const [next, setNext] = useState(false)
  const from = addDays(monday(), next ? 7 : 0), to = addDays(from, 6)
  const [shared, setShared] = useState('')
  const [list, setList] = useState<List | null>(null)
  const [foods, setFoods] = useState<Food[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [price, setPrice] = useState('')

  const refresh = useCallback(async () => {
    try {
      const [l, f] = await Promise.all([api<List>(`/api/food/grocery?from=${from}&to=${to}`), api<Food[]>('/api/food/foods')])
      setList(l)
      setFoods(f)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [from, to])
  useEffect(() => {
    refresh()
  }, [refresh])
  useRefreshOnFocus(refresh)

  async function toggle(id: number, checked: boolean) {
    const set = (v: boolean) => setList((l) => l && { ...l, items: l.items.map((i) => (i.foodId === id ? { ...i, checked: v } : i)) })
    set(checked)
    try {
      await api('/api/food/grocery/check', { method: 'PUT', body: { from, foodId: id, checked } })
    } catch (e) {
      set(!checked)
      setError((e as Error).message)
    }
  }

  async function savePrice(id: number) {
    const priceCents = toCents(price)
    if (priceCents === null) return setError('Enter a price above $0.')
    try {
      await api(`/api/food/foods/${id}`, { method: 'PATCH', body: { priceCents, date: from } })
      setEditing(null)
      await refresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function share() {
    const sub = (s: string) => list!.items.filter((i) => i.store === s)
    const title = `Groceries for ${fmtDay(from)}–${fmtDay(to)}`
    const nl = String.fromCharCode(10)
    const body = STORES.filter(([s]) => sub(s).length)
      .map(([s, l]) => [l, ...sub(s).map((i) => `${i.name} — ${qty(i.servings)} × ${i.serving}`)].join(nl))
      .join(nl + nl)
    const text = [`Parents' list`, '', body, '', `Est. total ${money(list!.totals.costCents)}`].join(nl)
    try {
      if (navigator.share) await navigator.share({ title, text })
      else {
        await navigator.clipboard.writeText(title + nl + nl + text)
        setShared('Copied')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setShared("Couldn't share")
    }
  }

  if (!list) return <p className="text-sm text-muted-foreground">{error || 'Loading…'}</p>
  const items = [...list.items].sort((a, b) => Number(a.checked) - Number(b.checked))

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {([[false, 'This week'], [true, 'Next week']] as const).map(([n, l]) => (
          <button key={l} type="button" aria-pressed={next === n} onClick={() => setNext(n)} className={cn('h-11 rounded-md text-sm font-medium', next === n ? 'bg-background text-foreground shadow' : 'text-muted-foreground')}>
            {l}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing planned for {fmtDay(from)}–{fmtDay(to)} — plan meals to build your list.</p>
      ) : (
        <>
          {STORES.map(([store, label]) => {
            const group = items.filter((i) => i.store === store)
            if (!group.length) return null
            return (
          <Card key={store} className="gap-0 p-4">
            <p className="flex justify-between pb-1 font-medium"><span>{label}</span><span>{money(group.reduce((a, i) => a + i.costCents, 0))}</span></p>
            {group.map((i) => {
              const done = i.checked
              return (
                <div key={i.foodId} className={cn('border-t py-1 first:border-t-0', done && 'opacity-50')}>
                  <div className="flex items-center gap-1">
                    <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input type="checkbox" className="size-6 shrink-0" checked={done} onChange={() => toggle(i.foodId, !done)} />
                      <span className={cn('min-w-0', done && 'line-through')}>
                        <span className="block truncate">{i.name}</span>
                        <span className="block text-xs text-muted-foreground">{qty(i.servings)} × {i.serving}</span>
                      </span>
                    </label>
                    <span className="text-sm">{money(i.costCents)}</span>
                  </div>
                  {editing === i.foodId ? (
                    <div className="flex gap-2 pb-2">
                      <Input className="h-11" inputMode="decimal" aria-label="Price per serving" value={price} onChange={(e) => setPrice(e.target.value)} />
                      <Button className="h-11" onClick={() => savePrice(i.foodId)}>Save</Button>
                      <Button variant="outline" className="h-11" onClick={() => setEditing(null)}>Cancel</Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="ml-9 min-h-8 text-xs text-muted-foreground underline"
                      onClick={() => {
                        const f = foods.find((x) => x.id === i.foodId)
                        setPrice(f ? (f.priceCents / 100).toFixed(2) : '')
                        setEditing(i.foodId)
                      }}
                    >
                      Update price
                    </button>
                  )}
                </div>
              )
            })}
          </Card>
            )
          })}
          <Card className="gap-2 p-4">
            <p className="font-medium">Est. total {money(list.totals.costCents)} · Family {money(list.totals.costCents - list.totals.myCostCents)} · You {money(list.totals.myCostCents)}</p>
            <Button variant="outline" className="h-11" onClick={share}>Share list</Button>
            {shared && <p role="status" className="text-sm text-muted-foreground">{shared}</p>}
          </Card>
        </>
      )}
    </div>
  )
}
