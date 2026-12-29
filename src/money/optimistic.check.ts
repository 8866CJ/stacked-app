// node src/money/optimistic.check.ts
import assert from 'node:assert'
import { applyTx, type Summary, type Tx } from './optimistic.ts'

const cats = [{ id: 1, name: 'Food' }, { id: 7, name: 'Savings' }]
const s: Summary = {
  weekStart: '2026-12-28', weekEnd: '2027-01-03', weeklyBudgetCents: 5000, carryCents: 0, availableCents: 5000,
  spentCents: 0, incomeCents: 0, savedCents: 0, byCategory: [],
  weeks: [{ weekStart: '2026-12-21', spentCents: 0 }, { weekStart: '2026-12-28', spentCents: 0 }],
}
const tx = (over: Partial<Tx>): Tx => ({ id: 1, kind: 'expense', amountCents: 1200, categoryId: 1, note: '', date: '2026-12-29', ...over })

const a = applyTx(s, tx({}), 1, cats)
assert.deepStrictEqual([a.availableCents, a.spentCents, a.weeks[1].spentCents], [3800, 1200, 1200])
assert.deepStrictEqual(a.byCategory, [{ categoryId: 1, name: 'Food', cents: 1200 }])
assert.deepStrictEqual(applyTx(a, tx({}), -1, cats), s) // removing is the exact inverse (rollback relies on it)

assert.deepStrictEqual(applyTx(s, tx({ categoryId: 7 }), 1, cats), { ...s, savedCents: 1200 })
const lastWeek = applyTx(s, tx({ date: '2026-12-27' }), 1, cats)
assert.deepStrictEqual([lastWeek.availableCents, lastWeek.spentCents, lastWeek.weeks[0].spentCents], [5000, 0, 1200])
assert.deepStrictEqual(applyTx(s, tx({ date: '2027-01-04' }), 1, cats), s) // next week
assert.deepStrictEqual(applyTx(s, tx({ date: '2026-12-01' }), 1, cats), s) // before the chart
assert.deepStrictEqual(applyTx(s, tx({ kind: 'income' }), 1, cats), { ...s, incomeCents: 1200 })
assert.deepStrictEqual(applyTx(s, tx({ kind: 'income', date: '2026-12-27' }), 1, cats), s)
console.log('optimistic ok')
