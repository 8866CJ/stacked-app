// Grocery list formats. Pure functions, no '@/' imports, so node can run share.check.ts.

export type Store = 'costco' | 'publix'
export type Pack = { unit: string; units: string; size: string; cents: number }
/** pack is null for a food with no known package */
export type ShareItem = { store: Store; checked: boolean; name: string; packs: number; pack: Pack | null; costCents: number }

export const STORES = [['costco', 'Costco'], ['publix', 'Publix']] as const
const storeName = (s: Store) => STORES.find(([v]) => v === s)![1]

export const pick = <T extends ShareItem>(items: T[], onlyLeft: boolean) => (onlyLeft ? items.filter((i) => !i.checked) : items)
export const totalCents = (items: ShareItem[]) => items.reduce((a, i) => a + i.costCents, 0)
export const dollars = (cents: number) => `$${Math.round(cents / 100)}`
export const packCount = (packs: number, p: Pack) => `${packs} ${packs === 1 ? p.unit : p.units}`
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

export function toText(items: ShareItem[]) {
  const groups = STORES.flatMap(([s, label]) => {
    const mine = items.filter((i) => i.store === s)
    if (!mine.length) return []
    const lines = mine.map((i) => oneLine(`- ${i.name}${i.pack ? `, ${packCount(i.packs, i.pack)}${i.pack.size && ` (${i.pack.size})`}` : ''}`))
    return [[`${label}, about ${dollars(totalCents(mine))}`, ...lines].join('\n')]
  })
  return [`Parents' list`, ...groups, `About ${dollars(totalCents(items))} total`].join('\n\n')
}

// One item per line with no headings, which is all AnyList documents for pasting.
export const toAnyList = (items: ShareItem[]) =>
  items.map((i) => oneLine(`${i.name} (${i.pack ? `${packCount(i.packs, i.pack)}, ` : ''}${storeName(i.store)})`)).join('\n')

const row = (i: ShareItem) => ({
  name: i.name,
  store: i.store,
  packages: i.pack ? i.packs : null,
  unit: i.pack?.unit ?? null,
  size: i.pack?.size ?? null,
  packagePrice: i.pack ? i.pack.cents / 100 : null,
  estimatedCost: i.costCents / 100,
})

function cell(v: string | number | null) {
  let s = String(v ?? '')
  if (typeof v === 'string' && /^\s*[=+\-@]/.test(s)) s = `'${s}` // spreadsheets run these as formulas
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function toCsv(items: ShareItem[]) {
  const rows = items.map((i) => {
    const r = row(i)
    return [r.name, r.store, r.packages, r.unit, r.size, r.packagePrice?.toFixed(2) ?? null, r.estimatedCost.toFixed(2)]
  })
  // toFixed makes the prices strings; they never start with a formula character
  return [['name', 'store', 'packages', 'unit', 'size', 'packagePrice', 'estimatedCost'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
}

export const toJson = (items: ShareItem[], from: string, to: string) => JSON.stringify({ from, to, items: items.map(row), estimatedTotal: totalCents(items) / 100 }, null, 2)
