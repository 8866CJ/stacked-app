import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, api, cached, monday, money, today, toCents, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Bar, Segmented, Sheet } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { amount } from './amount'
import { pick, STORES, toAnyList, toCsv, toJson, toText } from './share'
import { fmtDay, type Food } from './types'

type Item = { foodId: number; store: 'costco' | 'publix'; checked: boolean; name: string; serving: string; servings: number; costCents: number; myCostCents: number }
type List = { items: Item[]; totals: { costCents: number; myCostCents: number } }

export default function Groceries({ onPlan }: { onPlan: () => void }) {
  const [week, setWeek] = useState<0 | 7>(0)
  const from = addDays(monday(today()), week), to = addDays(from, 6)
  const path = `/api/food/grocery?from=${from}&to=${to}`
  const [sharing, setSharing] = useState(false)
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

  const items = [...(list?.items ?? [])].sort((a, b) => Number(a.checked) - Number(b.checked))
  const inCart = items.filter((i) => i.checked).length

  return (
    <div className="flex flex-col gap-4">
      <Segmented label="Week" options={[[0, 'This week'], [7, 'Next week']] as const} value={week} onChange={(w) => { setWeek(w); setError(''); setEditing(null) }} />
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
            <Button variant="outline" className="h-11" onClick={() => setSharing(true)}>Share list</Button>
          </Card>
          {sharing && <ShareSheet items={list.items} from={from} to={to} onClose={() => setSharing(false)} />}
        </>
      )}
    </div>
  )
}

function ShareSheet({ items, from, to, onClose }: { items: Item[]; from: string; to: string; onClose: () => void }) {
  const [onlyLeft, setOnlyLeft] = useState(true)
  const [status, setStatus] = useState('')
  const included = pick(items, onlyLeft)
  const title = `Groceries for ${fmtDay(from)} to ${fmtDay(to)}`

  // iOS only allows share and clipboard straight from the tap: build the content first, await after.
  async function run(action: () => Promise<unknown>, done = '') {
    setStatus('')
    try {
      await action()
      setStatus(done)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setStatus("Couldn't share")
    }
  }
  const copy = (text: string, done = 'Copied') => run(() => navigator.clipboard.writeText(text), done)

  function send() {
    const text = toText(included)
    if (typeof navigator.share === 'function') run(() => navigator.share({ title, text }))
    else copy(`${title}\n\n${text}`)
  }

  function save(content: string, ext: string, type: string) {
    const file = new File([content], `groceries-${from}.${ext}`, { type })
    if (navigator.canShare?.({ files: [file] })) return run(() => navigator.share({ files: [file] }))
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    setStatus(`Saved ${file.name}`)
  }

  const formats = [
    { name: 'Plain text', ext: 'txt', type: 'text/plain', build: () => toText(included), canCopy: true },
    { name: 'CSV', ext: 'csv', type: 'text/csv', build: () => toCsv(included), canCopy: false },
    { name: 'JSON', ext: 'json', type: 'application/json', build: () => toJson(included, from, to), canCopy: true },
  ]

  return (
    <Sheet title="Share list" onClose={onClose}>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" className="size-6 shrink-0 accent-primary" checked={onlyLeft} onChange={(e) => { setOnlyLeft(e.target.checked); setStatus('') }} />
        Only what's left to buy
      </label>
      {included.length === 0 ? (
        <p className="text-muted-foreground">Everything is ticked, so there is nothing left to share.</p>
      ) : (
        <div className="grid gap-3">
          <Button className="h-12 text-base" onClick={send}>Send to parents</Button>
          <div className="grid gap-1">
            <Button variant="outline" className="h-11" onClick={() => copy(toAnyList(included), 'Copied for AnyList')}>Copy for AnyList</Button>
            <p className="text-xs text-muted-foreground">In AnyList, open a list, tap Add Item, then the clipboard button, Paste, Done.</p>
          </div>
          {formats.map((f) => (
            <div key={f.ext} className="flex items-center gap-2">
              <span className="flex-1">{f.name}</span>
              <Button variant="outline" className="h-11 min-w-20" aria-label={`Share ${f.name} file`} onClick={() => save(f.build(), f.ext, f.type)}>File</Button>
              {f.canCopy ? (
                <Button variant="outline" className="h-11 min-w-20" aria-label={`Copy ${f.name}`} onClick={() => copy(f.build())}>Copy</Button>
              ) : (
                <span className="min-w-20" />
              )}
            </div>
          ))}
        </div>
      )}
      <p role="status" className="text-sm text-muted-foreground">{status}</p>
    </Sheet>
  )
}
