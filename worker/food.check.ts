import assert from 'node:assert/strict'
import { itemTotals, scale } from './food.ts'

const egg = { cal: 70, protein: 6, fat: 5, carbs: 0, priceCents: 30 }
const a = scale(egg, 2.5)
assert.deepEqual(a, { cal: 175, protein: 15, fat: 12.5, carbs: 0, costCents: 75 })
const t = itemTotals([
  { paidBy: 'me', logged: false, ...a },
  { paidBy: 'me', logged: true, ...scale(egg, 1) },
  { paidBy: 'family', logged: false, ...scale(egg, 1) },
])
assert.deepEqual(t, { cal: 315, protein: 27, fat: 22.5, carbs: 0, costCents: 135, myCostCents: 105, unloggedMyCostCents: 75 })
console.log('food ok')
