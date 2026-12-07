// Run: node worker/budget.check.ts
import assert from 'node:assert/strict'
import { addDays, available, carryInto, reconcile, weekStart, weeksBetween } from './budget.ts'

assert.equal(weekStart('2026-12-07'), '2026-12-07') // Monday
assert.equal(weekStart('2026-12-13'), '2026-12-07') // Sunday
assert.equal(weekStart('2026-12-10'), '2026-12-07') // mid-week
assert.equal(weekStart('2027-01-01'), '2026-12-28') // across year boundary
assert.equal(addDays('2026-12-28', 7), '2027-01-04')
assert.equal(weeksBetween('2026-12-28', '2027-01-18'), 3)

// $100/wk anchored at 12-07, no carry. Spent $60 in week 1 -> $40 leftover rolls forward.
let s = { weeklyBudgetCents: 10000, anchorWeek: '2026-12-07', anchorCarryCents: 0 }
let carry = carryInto('2026-12-14', s, 6000)
assert.equal(carry, 4000)
assert.equal(available(s, carry, 1000), 13000)

// Overspend: $150 in week 1 -> -$50 carry.
carry = carryInto('2026-12-14', s, 15000)
assert.equal(carry, -5000)
assert.equal(available(s, carry, 0), 5000)

// Two weeks: spent 60 then 130 -> carry 40, then 40+100-130 = 10
assert.equal(carryInto('2026-12-21', s, 19000), 1000)

// Budget change in week 12-21 (carry 10 computed with OLD settings) doesn't re-price the past.
const newCarry = carryInto('2026-12-21', s, 19000)
const s2 = { weeklyBudgetCents: 20000, anchorWeek: '2026-12-21', anchorCarryCents: newCarry }
assert.equal(carryInto('2026-12-21', s2, 0), 1000) // same carry into the change week
assert.equal(carryInto('2026-12-28', s2, 5000), 1000 + 20000 - 5000)

// Reconcile: prev $230, +$400 paycheck, -$80 savings, now $500 -> $50 untracked spending.
assert.deepEqual(reconcile(23000, 40000, 8000, 50000), { spent: 5000, income: 0 })
assert.deepEqual(reconcile(23000, 0, 0, 23000), { spent: 0, income: 0 }) // zero diff
assert.deepEqual(reconcile(1000, 0, 0, 3000), { spent: 0, income: 2000 }) // extra income
assert.deepEqual(reconcile(-1000, 0, 500, -2000), { spent: 500, income: 0 }) // negative balances
assert.deepEqual(reconcile(0, 0, 0, -700), { spent: 700, income: 0 })

console.log('budget checks passed')
