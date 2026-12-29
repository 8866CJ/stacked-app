import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, api, cached, monday, money, today, toCents, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, Bar, Loading, More, Num, Segmented, Sheet, Skeleton } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { amount } from './amount'
import ProductSheet from './ProductSheet'
import { dollars, packCount, pick, STORES, toAnyList, toCsv, toJson, toText, totalCents, type ShareItem, type Store } from './share'
import { fmtDay, inOrder, type Food } from './types'
import { offerUndo } from '@/lib/saves'

type Item = ShareItem & {
  foodId: number
  food: string
  confirmedOn: string | null
  serving: string
  servings: number
  other: { store: Store; costCents: number } | null
  moving?: boolean // moved to the other store; its package there isn't known until the reload
}
type Have = { foodId: number; name: string; left: number; serving: string }
/** `adding`: said "We're out", waiting for the server to price it */
type List = { items: Item[]; have: Have[]; adding?: Have[]; totals: { costCents: number; schoolCents: number } }
// A change shown before the server has it. Each one must be safe to apply twice.
type Patch = { from: string; apply: (l: List) => List }

const listPath = (from: string) => `/api/food/grocery?from=${from}&to=${addDays(from, 6)}`
const storeName = (s: Store) => STORES.find(([v]) => v === s)![1]
const change = (l: List, id: number, f: (i: Item) => Item): List => ({ ...l, items: l.items.map((i) => (i.foodId === id ? f(i) : i)) })

export const GrocerySkeleton = () => (
  <Loading>
    <div className="flex flex-col gap-6">
      <div className="grid gap-1">
        <Skeleton className="h-11 w-48" />
        <Skeleton className="h-2" />
        <Skeleton className="h-4 w-40" />
      </div>
      <Card className="gap-0 p-4">
        <Skeleton className="mb-1 h-6 w-24" />
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <div key={k} className="flex h-13 items-center gap-3 border-t first:border-t-0">
            <Skeleton className="size-6 shrink-0" />
            <Skeleton className="h-8 flex-1" />
            <Skeleton className="h-4 w-12" />
          </div>
        ))}
      </Card>
    </div>
  </Loading>
)

export default function Groceries({ onPlan }: { onPlan: () => void }) {
  const [week, setWeek] = useState<0 | 7>(0)
  const from = addDays(monday(today()), week), to = addDays(from, 6)
  const [sharing, setSharing] = useState(false)
  const [lists, setLists] = useState<Record<string, List>>({})
  const [pending, setPending] = useState<Patch[]>([])
  // bumped by every save: an answer asked for before it is out of date
  const seq = useRef(0)
  const [foods, setFoods] = useState(() => cached<Food[]>('/api/food/foods') ?? [])
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [price, setPrice] = useState('')
  const [product, setProduct] = useState<Item | null>(null)
  const [moved, setMoved] = useState<number | null>(null)
  const [arrive] = useState(() => !cached(listPath(monday(today()))))

  const stored = lists[from] ?? cached<List>(listPath(from))
  const list = stored && pending.filter((p) => p.from === from).reduce((l, p) => p.apply(l), stored)

  const load = useCallback(async (start: string) => {
    const at = seq.current
    const l = await api<List>(listPath(start))
    if (at === seq.current) setLists((all) => ({ ...all, [start]: l }))
  }, [])
  const refresh = useCallback(async () => {
    try {
      const [, f] = await Promise.all([load(from), api<Food[]>('/api/food/foods')])
      setFoods(f)
      setLoadError('')
    } catch (e) {
      setLoadError((e as Error).message)
    }
  }, [from, load])
  useEffect(() => {
    refresh()
    load(addDays(monday(today()), week ? 0 : 7)).catch(() => {}) // the other week, ready to switch to
  }, [refresh, load, week])

  // Ticked items sink only on the next load, never out from under a finger.
  const [sunk, setSunk] = useState<{ from: string; ids: number[] } | null>(null)
  if (list && sunk?.from !== from) setSunk({ from, ids: list.items.filter((i) => i.checked).map((i) => i.foodId) })
  useRefreshOnFocus(() => refresh().then(() => setSunk(null)))

  // Shows the change now, saves in tap order, drops it again if the save fails. Also runs from the undo toast.
  async function save(at: string, apply: Patch['apply'], job: () => Promise<unknown>) {
    const patch = { from: at, apply }
    seq.current++
    setPending((x) => [...x, patch])
    setError('')
    try {
      await inOrder(job)
      setLists((all) => {
        const l = all[at] ?? cached<List>(listPath(at))
        return l ? { ...all, [at]: apply(l) } : all
      })
    } catch (e) {
      setError((e as Error).message)
    }
    seq.current++
    setPending((x) => x.filter((p) => p !== patch))
    load(at).catch(() => {})
  }

  const toggle = (id: number, checked: boolean) =>
    save(from, (l) => change(l, id, (i) => ({ ...i, checked })), () => api('/api/food/grocery/check', { method: 'PUT', body: { from, foodId: id, checked } }))

  function move(item: Item, store: Store) {
    const id = item.foodId, at = from
    const put = (to: Store) => () => api('/api/food/grocery/store', { method: 'PUT', body: { foodId: id, store: to, from: at } })
    setOpen(null)
    setMoved(id)
    save(at, (l) => change(l, id, (i) => (i.store === store ? i : { ...i, store, pack: null, moving: true, costCents: i.other?.costCents ?? i.costCents, other: { store: i.store, costCents: i.costCents } })), put(store))
    offerUndo(`Moved ${item.name} to ${storeName(store)}`, () => {
      setMoved(id)
      save(at, (l) => change(l, id, (i) => ({ ...item, checked: i.checked })), put(item.store))
    })
  }

  function weAreOut(h: Have) {
    const at = from
    const put = (out: boolean) => () => api('/api/food/grocery/out', { method: 'PUT', body: { from: at, foodId: h.foodId, out } })
    const others = <T extends { foodId: number }>(rows: T[] = []) => rows.filter((x) => x.foodId !== h.foodId)
    setMoved(h.foodId)
    save(at, (l) => (l.have.some((x) => x.foodId === h.foodId) ? { ...l, have: others(l.have), adding: [...others(l.adding), h] } : l), put(true))
    offerUndo(`Added ${h.name} to the list`, () =>
      save(at, (l) => ({ ...l, items: others(l.items), adding: others(l.adding), have: [...others(l.have), h] }), put(false)),
    )
  }

  function openRow(i: Item) {
    const cents = i.pack ? i.pack.cents : foods.find((f) => f.id === i.foodId)?.priceCents
    setPrice(cents === undefined ? '' : (cents / 100).toFixed(2))
    setError('')
    setOpen(open === i.foodId ? null : i.foodId)
  }

  function savePrice(item: Item) {
    const cents = toCents(price), id = item.foodId, at = from
    if (cents === null) return setError('Enter a price above $0.')
    setOpen(null)
    if (item.pack)
      save(at, (l) => change(l, id, (i) => (i.pack && i.store === item.store ? { ...i, confirmedOn: today(), pack: { ...i.pack, cents }, costCents: i.packs * cents } : i)), () =>
        api('/api/food/grocery/price', { method: 'PUT', body: { foodId: id, store: item.store, packCents: cents, from: at } }),
      )
    else
      save(at, (l) => change(l, id, (i) => ({ ...i, costCents: Math.round(i.servings * cents) })), async () => {
        await api(`/api/food/foods/${id}`, { method: 'PATCH', body: { priceCents: cents, date: at } })
        setFoods((all) => all.map((f) => (f.id === id ? { ...f, priceCents: cents } : f)))
      })
  }

  const low = sunk?.ids ?? []
  const items = [...(list?.items ?? [])].sort((a, b) => Number(low.includes(a.foodId)) - Number(low.includes(b.foodId)))
  const have = list?.have ?? [], adding = list?.adding ?? []
  const inCart = items.filter((i) => i.checked).length
  const groups = STORES.map(([store, label]) => ({ store, label, rows: items.filter((i) => i.store === store) })).filter((g) => g.rows.length)

  return (
    <div className="flex flex-col gap-6">
      <Segmented label="Week" options={[[0, 'This week'], [7, 'Next week']] as const} value={week} onChange={(w) => { setWeek(w); setError(''); setOpen(null); setMoved(null) }} />
      <Alert>{error || loadError}</Alert>

      {!list ? (
        !loadError && <GrocerySkeleton />
      ) : !items.length && !have.length && !adding.length ? (
        <Card className="enter gap-3 p-4">
          <p className="text-muted-foreground">Nothing planned for {fmtDay(from)} to {fmtDay(to)}. Your list builds itself from your meals.</p>
          <Button className="h-12" onClick={onPlan}>Plan meals</Button>
        </Card>
      ) : (
        <div className={cn('flex flex-col gap-6', arrive && 'stagger')}>
          {items.length > 0 ? (
            <div key={from} className="grid gap-1">
              <p><span className="type-display"><Num value={inCart} /></span> <span className="text-muted-foreground">of {items.length} in the cart</span></p>
              <Bar value={inCart} max={items.length} label="Items in the cart" />
            </div>
          ) : (
            !adding.length && <p className="text-muted-foreground">Nothing to buy this week.</p>
          )}
          {groups.map((g) => (
            <Card key={g.store} className="gap-0 p-4">
              <p className="type-heading flex justify-between pb-1"><span>{g.label}</span><span className="tabular-nums">{money(totalCents(g.rows))}</span></p>
              {g.rows.map((i) => {
                const done = i.checked
                return (
                  <div key={i.foodId} className={cn('border-t py-1 transition-colors duration-150 first-of-type:border-t-0', done && 'text-muted-foreground', moved === i.foodId && 'enter')}>
                    <div className="flex items-center gap-1">
                      <label className="press flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg">
                        <input type="checkbox" className="size-6 shrink-0 accent-primary" checked={done} onChange={() => toggle(i.foodId, !done)} />
                        <span className={cn('min-w-0 wrap-break-word', done && 'line-through')}>
                          <span className="type-label block">{i.name}</span>
                          <span className="type-caption block">
                            {i.pack ? (
                              <>{packCount(i.packs, i.pack)} <span className="text-muted-foreground">{i.pack.size}</span></>
                            ) : (
                              <span className="text-muted-foreground">{i.moving ? 'Finding the package…' : amount(i)}</span>
                            )}
                          </span>
                        </span>
                      </label>
                      <button
                        type="button"
                        aria-label={`${money(i.costCents)}, change the price of ${i.name}`}
                        aria-expanded={open === i.foodId}
                        className="press type-caption min-h-11 min-w-16 shrink-0 rounded-lg text-right tabular-nums"
                        onClick={() => openRow(i)}
                      >
                        {money(i.costCents)}
                      </button>
                    </div>
                    {open === i.foodId && !i.moving && (
                      <div className="enter grid gap-2 pt-1 pb-2">
                        <form className="grid gap-1" onSubmit={(e) => { e.preventDefault(); savePrice(i) }}>
                          <label className="type-label" htmlFor="price">
                            Price for {i.pack ? `1 ${i.pack.unit}${i.pack.size && `, ${i.pack.size}`}` : i.serving}
                          </label>
                          <div className="flex gap-2">
                            <Input id="price" className="h-11 min-w-0" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
                            <Button type="submit" className="h-11 min-w-20">Save</Button>
                          </div>
                        </form>
                        {i.pack && <Button variant="outline" className="h-11" onClick={() => setProduct(i)}>Change product or scan it</Button>}
                        {i.other && (
                          <Button variant="outline" className="h-11" onClick={() => move(i, i.other!.store)}>
                            Move to {storeName(i.other.store)}, about {money(i.other.costCents)}
                          </Button>
                        )}
                        <p className="type-caption text-muted-foreground">{i.pack && (i.confirmedOn ? `Price confirmed ${fmtDay(i.confirmedOn)}. ` : 'Estimated price. ')}This week needs {amount(i)}.</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </Card>
          ))}
          {adding.length > 0 && (
            <Card className="enter gap-1 p-4">
              {adding.map((h) => (
                <p key={h.foodId} className="type-label flex justify-between gap-2"><span>{h.name}</span><span className="type-caption text-muted-foreground">Adding…</span></p>
              ))}
            </Card>
          )}
          {have.length > 0 && (
            <More title={`Already have (${have.length})`}>
              <ul className="grid gap-2">
                {have.map((h) => (
                  <li key={h.foodId} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 wrap-break-word">
                      <span className="type-label block">{h.name}</span>
                      <span className="type-caption block text-muted-foreground">About {amount({ serving: h.serving, servings: h.left })} left</span>
                    </span>
                    <Button variant="outline" className="h-11" aria-label={`We're out of ${h.name}`} onClick={() => weAreOut(h)}>We're out</Button>
                  </li>
                ))}
              </ul>
            </More>
          )}
          {items.length > 0 && (
            <Card className="gap-2 p-4">
              <p className="type-heading tabular-nums">About {dollars(totalCents(items))} at checkout</p>
              <div className="type-caption grid gap-1 text-muted-foreground tabular-nums">
                <p>{groups.map((g) => `${g.label} ${dollars(totalCents(g.rows))}`).join(', ')}</p>
                {list.totals.schoolCents > 0 && <p>Plus {money(list.totals.schoolCents)} for school lunches</p>}
                <p>{items.filter((i) => i.confirmedOn).length} of {items.length} prices confirmed. Tap a price to enter the real one.</p>
              </div>
              <Button variant="outline" className="h-11" onClick={() => setSharing(true)}>Share list</Button>
            </Card>
          )}
        </div>
      )}
      {product && <ProductSheet food={{ id: product.foodId, name: product.food }} store={product.store} onClose={() => setProduct(null)} onSaved={() => { seq.current++; setOpen(null); return refresh() }} />}
      {sharing && list && <ShareSheet items={list.items} from={from} to={to} onClose={() => setSharing(false)} />}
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
      <label className="press type-label flex min-h-11 cursor-pointer items-center gap-3 rounded-lg">
        <input type="checkbox" className="size-6 shrink-0 accent-primary" checked={onlyLeft} onChange={(e) => { setOnlyLeft(e.target.checked); setStatus('') }} />
        Only what's left to buy
      </label>
      {included.length === 0 ? (
        <p className="text-muted-foreground">Everything is ticked, so there is nothing left to share.</p>
      ) : (
        <div className="grid gap-3">
          <Button className="h-12" onClick={send}>Send to parents</Button>
          <div className="grid gap-1">
            <Button variant="outline" className="h-11" onClick={() => copy(toAnyList(included), 'Copied for AnyList')}>Copy for AnyList</Button>
            <p className="type-caption text-muted-foreground">In AnyList, open a list, tap Add Item, then the clipboard button, Paste, Done.</p>
          </div>
          {formats.map((f) => (
            <div key={f.ext} className="flex items-center gap-2">
              <span className="type-label flex-1">{f.name}</span>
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
      <p role="status" key={status} className="enter type-caption text-muted-foreground">{status}</p>
    </Sheet>
  )
}
