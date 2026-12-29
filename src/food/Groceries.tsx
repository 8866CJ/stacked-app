import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, api, cached, monday, money, today, toCents, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Bar, Segmented } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { fmtDay, type Food } from './types'

type Item = { foodId: number; store: 'costco' | 'publix'; checked: boolean; name: string; serving: string; servings: number; costCents: number; myCostCents: number }
type List = { items: Item[]; totals: { costCents: number; myCostCents: number } }

const STORES = [['costco', 'Costco'], ['publix', 'Publix']] as const
const qty = (n: number) => String(Math.round(n * 10) / 10)
const amount = (i: Item) => (i.servings === 1 ? i.serving : `${i.serving}, ${qty(i.servings)} servings`)

export default function Groceries({ onPlan }: { onPlan: () => void }) {
  const [week, setWeek] = useState<0 | 7>(0)
  const from = addDays(monday(today()), week), to = addDays(from, 6)
  const path = `/api/food/grocery?from=${from}&to=${to}`
  const [shared, setShared] = useState('')
  const [fetched, setList] = useState<(List & { from?: string }) | null>(null)
  // never show the other week's list while this one loads
  const list = fetched?.from === from ? fetched : cached<List>(path)
  const seq = useRef(0)
  const [foods, setFoods] = useState(() => cached<Food[]>('/api/food/foods') ?? [])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [price, setPrice] = useState('')

  const refresh = useCallback(async () => {
    const req = ++seq.current
    try {
      const [l, f] = await Promise.all([api<List>(`/api/food/grocery?from=${from}&to=${addDays(from, 6)}`), api<Food[]>('/api/food/foods')])
      if (req !== seq.current) return
      setList({ ...l, from })
      setFoods(f)
      setError('')
    } catch (e) {
      if (req === seq.current) setError((e as Error).message)
    }
  }, [from])
  useEffect(() => {
    refresh()
  }, [refresh])
  useRefreshOnFocus(refresh)

  async function toggle(id: number, checked: boolean) {
    const set = (v: boolean) => setList((prev) => {
      const l = prev?.from === from ? prev : list!
      return { ...l, from, items: l.items.map((i) => (i.foodId === id ? { ...i, checked: v } : i)) }
    })
    seq.current++
    set(checked)
    try {
      await api('/api/food/grocery/check', { method: 'PUT', body: { from, foodId: id, checked } })
      await refresh()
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
    const title = `Groceries for ${fmtDay(from)} to ${fmtDay(to)}`
    const nl = String.fromCharCode(10)
    const body = STORES.filter(([s]) => sub(s).length)
      .map(([s, l]) => [l, ...sub(s).map((i) => `${i.name}: ${amount(i)}`)].join(nl))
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

  const items = [...(list?.items ?? [])].sort((a, b) => Number(a.checked) - Number(b.checked))
  const inCart = items.filter((i) => i.checked).length

  return (
    <div className="flex flex-col gap-4">
      <Segmented label="Week" options={[[0, 'This week'], [7, 'Next week']] as const} value={week} onChange={(w) => { setWeek(w); setShared(''); setError(''); setEditing(null) }} />
      <Alert>{error}</Alert>

      {!list ? (
        !error && <p className="text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <Card className="gap-3 p-4">
          <p className="text-muted-foreground">Nothing planned for {fmtDay(from)} to {fmtDay(to)}. Your list builds itself from your meals.</p>
          <Button className="h-12 text-base" onClick={onPlan}>Plan meals</Button>
        </Card>
      ) : (
        <>
          <div className="grid gap-1">
            <p className="font-medium tabular-nums">{inCart} of {items.length} in the cart</p>
            <Bar value={inCart} max={items.length} label="Items in the cart" />
            <p className="text-xs text-muted-foreground">Tap a price to change it.</p>
          </div>
          {STORES.map(([store, label]) => {
            const group = items.filter((i) => i.store === store)
            if (!group.length) return null
            return (
          <Card key={store} className="gap-0 p-4">
            <p className="flex justify-between pb-1 font-medium"><span>{label}</span><span>{money(group.reduce((a, i) => a + i.costCents, 0))}</span></p>
            {group.map((i) => {
              const done = i.checked
              return (
                <div key={i.foodId} className={cn('border-t py-1 first:border-t-0', done && 'text-muted-foreground')}>
                  <div className="flex items-center gap-1">
                    <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input type="checkbox" className="size-6 shrink-0 accent-primary" checked={done} onChange={() => toggle(i.foodId, !done)} />
                      <span className={cn('min-w-0', done && 'line-through')}>
                        <span className="block">{i.name}</span>
                        <span className="block text-xs text-muted-foreground">{amount(i)}</span>
                      </span>
                    </label>
                    <button
                      type="button"
                      aria-label={`${money(i.costCents)}, change the price of ${i.name}`}
                      aria-expanded={editing === i.foodId}
                      className="min-h-11 min-w-16 shrink-0 rounded-lg text-right text-sm tabular-nums"
                      onClick={() => {
                        const f = foods.find((x) => x.id === i.foodId)
                        setPrice(f ? (f.priceCents / 100).toFixed(2) : '')
                        setEditing(editing === i.foodId ? null : i.foodId)
                      }}
                    >
                      {money(i.costCents)}
                    </button>
                  </div>
                  {editing === i.foodId && (
                    <div className="grid gap-1 pb-2">
                      <label className="text-sm" htmlFor="price">Price for {i.serving}</label>
                      <div className="flex gap-2">
                        <Input id="price" className="h-11" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
                        <Button className="h-11" onClick={() => savePrice(i.foodId)}>Save</Button>
                        <Button variant="outline" className="h-11" onClick={() => setEditing(null)}>Cancel</Button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </Card>
            )
          })}
          <Card className="gap-2 p-4">
            <p className="font-medium tabular-nums">Estimated total {money(list.totals.costCents)}</p>
            <p className="text-muted-foreground tabular-nums">Family {money(list.totals.costCents - list.totals.myCostCents)}, you {money(list.totals.myCostCents)}</p>
            <Button variant="outline" className="h-11" onClick={share}>Share list</Button>
            {shared && <p role="status" className="text-sm text-muted-foreground">{shared}</p>}
          </Card>
        </>
      )}
    </div>
  )
}
