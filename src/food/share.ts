// Grocery list formats. Pure functions, no '@/' imports, so node can run share.check.ts.
export type ShareItem = { store: 'costco' | 'publix'; checked: boolean; name: string; serving: string; servings: number; costCents: number }

export const STORES = [['costco', 'Costco'], ['publix', 'Publix']] as const

const qty = (n: number) => String(Math.round(n * 10) / 10)
export const amount = (i: Pick<ShareItem, 'serving' | 'servings'>) => (i.servings === 1 ? i.serving : `${i.serving}, ${qty(i.servings)} servings`)

export const pick = <T extends ShareItem>(items: T[], onlyLeft: boolean) => (onlyLeft ? items.filter((i) => !i.checked) : items)
const totalCents = (items: ShareItem[]) => items.reduce((a, i) => a + i.costCents, 0)
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

export function toText(items: ShareItem[]) {
  const groups = STORES.map(([s, label]) => [label, ...items.filter((i) => i.store === s).map((i) => `${i.name}: ${amount(i)}`)])
    .filter((g) => g.length > 1)
    .map((g) => g.join('\n'))
  return [`Parents' list`, ...groups, `Est. total $${(totalCents(items) / 100).toFixed(2)}`].join('\n\n')
}

// One item per line, which is all AnyList documents for pasting. The amount goes last in
// parentheses so a serving count is not mistaken for a number of packages.
export const toAnyList = (items: ShareItem[]) => items.map((i) => oneLine(`${i.name} (${amount(i)})`)).join('\n')

function cell(v: string | number) {
  let s = String(v)
  if (typeof v === 'string' && /^\s*[=+\-@]/.test(s)) s = `'${s}` // spreadsheets run these as formulas
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function toCsv(items: ShareItem[]) {
  const rows = [['name', 'store', 'serving', 'servings', 'estimatedCost'], ...items.map((i) => [i.name, i.store, i.serving, i.servings, (i.costCents / 100).toFixed(2)])]
  return rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

export const toJson = (items: ShareItem[], from: string, to: string) =>
  JSON.stringify(
    {
      from,
      to,
      items: items.map((i) => ({ name: i.name, store: i.store, serving: i.serving, servings: i.servings, estimatedCost: i.costCents / 100 })),
      estimatedTotal: totalCents(items) / 100,
    },
    null,
    2,
  )
