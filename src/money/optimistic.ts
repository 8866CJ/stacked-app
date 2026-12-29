// Mirrors summary() in worker/money.ts so an add or delete shows at once. The server's answer always replaces it.
export type Summary = {
  weekStart: string
  weekEnd: string
  weeklyBudgetCents: number | null
  carryCents: number
  availableCents: number | null
  spentCents: number
  incomeCents: number
  savedCents: number
  byCategory: { categoryId: number | null; name: string; cents: number }[]
  weeks: { weekStart: string; spentCents: number }[]
}
export type Tx = { id: number; kind: 'income' | 'expense'; amountCents: number; categoryId: number | null; note: string; date: string }

/** The summary with `t` added (sign 1) or removed (sign -1). Only what's certain: an expense from an earlier week
 *  also changes what carries into this one, which depends on a budget anchor the app doesn't have, so that waits. */
export function applyTx(s: Summary, t: Tx, sign: 1 | -1, cats: { id: number; name: string }[]): Summary {
  const cents = sign * t.amountCents
  const thisWeek = t.date >= s.weekStart && t.date <= s.weekEnd
  if (t.kind === 'income') return thisWeek ? { ...s, incomeCents: s.incomeCents + cents } : s
  const name = cats.find((c) => c.id === t.categoryId)?.name
  if (name === 'Savings') return { ...s, savedCents: s.savedCents + cents } // not spending, any date
  const at = t.date <= s.weekEnd ? s.weeks.findLastIndex((w) => w.weekStart <= t.date) : -1
  const weeks = s.weeks.map((w, i) => (i === at ? { ...w, spentCents: w.spentCents + cents } : w))
  if (!thisWeek) return { ...s, weeks }
  const old = s.byCategory.find((c) => c.categoryId === t.categoryId)
  const row = { categoryId: t.categoryId, name: old?.name ?? name ?? 'Uncategorized', cents: (old?.cents ?? 0) + cents }
  const byCategory = (old ? s.byCategory.map((c) => (c === old ? row : c)) : [...s.byCategory, row]).filter((c) => c.cents > 0).sort((a, b) => b.cents - a.cents)
  return { ...s, weeks, byCategory, spentCents: s.spentCents + cents, availableCents: s.availableCents === null ? null : s.availableCents - cents }
}
