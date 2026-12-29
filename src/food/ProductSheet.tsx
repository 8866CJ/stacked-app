import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, toCents } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, Loading, Segmented, Sheet, Skeleton } from '@/components/ui/kit'
import { fromOff, validUpc } from './off'
import { STORES, type Store } from './share'
import { fmtDay, inOrder, num } from './types'

type Product = { product: string; upc: string | null; unit: string; size: string; servings: number; cents: number; confirmedOn: string | null; generic: boolean; per: { cal: number; protein: number; fat: number; carbs: number } }
type Info = { serving: string; grams: number | null; store: Store; costco: Product; publix: Product }
const MACROS = [['cal', 'Calories'], ['protein', 'Protein (g)'], ['fat', 'Fat (g)'], ['carbs', 'Carbs (g)']] as const
type Draft = Record<'product' | 'size' | 'servings' | 'price' | (typeof MACROS)[number][0], string>
const draft = (p: Product): Draft => ({ product: p.product, size: p.size, servings: String(p.servings), price: (p.cents / 100).toFixed(2), cal: String(p.per.cal), protein: String(p.per.protein), fat: String(p.per.fat), carbs: String(p.per.carbs) })

/** The real product behind a food: change it by barcode or by typing the label. */
export default function ProductSheet({ food, store: start, onClose, onSaved }: { food: { id: number; name: string }; store?: Store; onClose: () => void; onSaved: () => unknown }) {
  const [info, setInfo] = useState<Info | null>(null)
  const [store, setStore] = useState<Store | null>(start ?? null)
  const [d, setD] = useState<Draft | null>(null)
  const [upc, setUpc] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('') // shown by the Save button, the other one by the scanner
  const [priced, setPriced] = useState(false) // typed a price, so it counts as confirmed
  const look = useRef(0) // a slow lookup must not land on the other store's form

  function show(i: Info, s: Store) {
    look.current++
    setStore(s); setD(draft(i[s])); setUpc(i[s].upc); setPriced(false); setNote(''); setError(''); setSaveError(''); setBusy('')
  }
  useEffect(() => {
    let on = true
    api<Info>(`/api/food/foods/${food.id}/products`).then((i) => {
      if (!on) return
      setInfo(i)
      show(i, start ?? i.store)
    }).catch((e) => on && setError((e as Error).message))
    return () => { on = false }
  }, [food.id, start])

  async function lookup(find: () => Promise<string | null>) {
    const at = ++look.current, live = () => at === look.current
    setError(''); setNote('')
    try {
      const upc = await find()
      if (!live()) return
      if (!upc) return setError("Couldn't read a barcode. Get closer, or type the number under it.")
      if (!validUpc(upc)) return setError("That number doesn't look right. Check it against the package.")
      setCode(upc)
      setBusy('Looking it up…')
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${upc}?fields=product_name,brands,quantity,product_quantity,serving_size,serving_quantity,nutriments`, { signal: AbortSignal.timeout(12_000) })
      const body = res.status === 404 ? null : ((await res.json()) as { status?: number; product?: Record<string, unknown> })
      if (!live()) return
      setUpc(upc)
      if (!body?.product) return setError('That one is not in the database. Type it in from the label.')
      const l = fromOff(body.product, upc, info!.grams), got = MACROS.every(([k]) => l[k] !== null)
      // anything missing is left blank to fill in, never kept from the old product
      setD((x) => x && { product: l.product, size: l.size, servings: l.servings === null ? '' : String(l.servings), price: x.price, cal: l.cal === null ? '' : String(l.cal), protein: l.protein === null ? '' : String(l.protein), fat: l.fat === null ? '' : String(l.fat), carbs: l.carbs === null ? '' : String(l.carbs) })
      setNote(l.odd ? "Found it, but its calories don't match its protein, fat and carbs. Check them against the label."
        : got && l.servings === null ? 'Found it. Check the numbers against the label, then fill in the size and how many are in the package.'
        : !got ? 'Found it, but some numbers are missing. Fill them in from the label.'
        : `Found it. Check the numbers against the label.${info!.grams === null && l.per ? ` They are for ${l.per}.` : ''}`)
    } catch {
      if (live()) setError("Couldn't look it up. Check your connection, or type it in from the label.")
    } finally {
      if (live()) setBusy('')
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!d || !store) return
    const [servings, ...m] = [d.servings, d.cal, d.protein, d.fat, d.carbs].map(num), cents = toCents(d.price)
    if (!d.product.trim()) return setSaveError('Enter the product name.')
    if (!servings || m.some((x) => x === null)) return setSaveError('Fill in every number from the label.')
    if (cents === null) return setSaveError('Enter a price above $0.')
    look.current++
    setBusy('Saving…'); setSaveError('')
    try {
      await inOrder(() => api(`/api/food/foods/${food.id}/product`, { method: 'PUT', body: { store, product: d.product.trim(), upc, size: d.size.trim(), servings, cal: m[0], protein: m[1], fat: m[2], carbs: m[3], ...(priced && { cents }) } }))
      await onSaved()
      onClose()
    } catch (err) {
      setSaveError((err as Error).message)
      setBusy('')
    }
  }

  const now = info && store ? info[store] : null
  const field = (k: keyof Draft, label: string, text = false) => (
    <label key={k} className="type-label grid content-end gap-1">
      {label}
      <Input className="h-11 min-w-0" inputMode={text ? undefined : 'decimal'} value={d![k]} onChange={(e) => { setD({ ...d!, [k]: e.target.value }); if (k === 'price') setPriced(true) }} />
    </label>
  )

  return (
    <Sheet title={food.name} onClose={onClose}>
      {!d || !now || !store ? (
        error ? <Alert>{error}</Alert> : <Loading><div className="grid gap-3"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-40" /></div></Loading>
      ) : (
        <>
          <Segmented label="Store" options={STORES} value={store} onChange={(s) => show(info!, s)} />
          <div className="grid gap-2">
            <label className="press type-label relative flex h-12 cursor-pointer items-center justify-center rounded-lg bg-primary text-primary-foreground focus-within:ring-3 focus-within:ring-ring/50">
              {busy || 'Scan the barcode'}
              <input type="file" accept="image/*" capture="environment" className="absolute inset-0 cursor-pointer opacity-0" aria-label="Scan the barcode" disabled={!!busy}
                onChange={(e) => {
                  const photo = e.target.files?.[0]
                  e.target.value = ''
                  if (!photo) return
                  setBusy('Reading the barcode…')
                  lookup(async () => (await import('./scan')).scan(photo))
                }} />
            </label>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); lookup(async () => code.replace(/\D/g, '')) }}>
              <Input className="h-11 min-w-0" inputMode="numeric" aria-label="Barcode number" placeholder="Or type the number" value={code} onChange={(e) => setCode(e.target.value)} />
              <Button type="submit" variant="outline" className="h-11" disabled={!!busy || !code.trim()}>Look up</Button>
            </form>
          </div>
          {note && <p role="status" className="enter type-caption">{note}</p>}
          <Alert>{error}</Alert>
          <form onSubmit={save} className="grid gap-3">
            {field('product', 'Product', true)}
            <div className="grid grid-cols-2 gap-2">
              {field('size', 'Package size', true)}
              {field('price', 'Price ($)')}
            </div>
            <p className="type-caption text-muted-foreground">{now.confirmedOn ? `Price confirmed ${fmtDay(now.confirmedOn)}.` : 'Estimated price. Type the real one from your receipt.'}</p>
            <p className="type-heading">For {info!.serving}</p>
            <div className="grid grid-cols-2 gap-2">{MACROS.map(([k, label]) => field(k, label))}</div>
            {now.generic && <p className="type-caption text-muted-foreground">No label found for this one yet, so these are typical numbers.</p>}
            {field('servings', `How many of those are in 1 ${now.unit}`)}
            <Alert>{saveError}</Alert>
            <Button type="submit" className="h-12" disabled={!!busy}>{busy || 'Save'}</Button>
            <p className="type-caption text-muted-foreground">Upcoming meals use these numbers. Past days stay as they were. Barcode data from <a className="underline" href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>.</p>
          </form>
        </>
      )}
    </Sheet>
  )
}
