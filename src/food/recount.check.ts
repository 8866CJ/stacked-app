// node src/food/recount.check.ts
import assert from 'node:assert/strict'
import { inOrder, recount, scaled, type Day, type Item } from './types.ts'

const food = { cal: 120, protein: 26, fat: 1.5, carbs: 0, priceCents: 90 }
const item: Item = { id: 1, meal: 'lunch', foodId: 1, name: 'Chicken', serving: '4 oz', servings: 1.5, paidBy: 'me', logged: false, recipe: null, ...scaled(food, 1.5) }
const day = recount({ items: [item], meals: [{ meal: 'dinner', name: 'gone' }] } as unknown as Day)
assert.deepEqual(day.meals.map((m) => [m.meal, m.name, m.cal, m.protein, m.eaten]), [['lunch', 'Chicken', 180, 39, false]])
assert.equal(day.totals.unloggedMyCostCents, 135)

// saves run in order even when an earlier one is slower or fails
const order: number[] = []
const slow = inOrder(() => new Promise((_, no) => setTimeout(() => (order.push(1), no(new Error('x'))), 20)))
const fast = inOrder(async () => order.push(2))
await assert.rejects(slow)
await fast
assert.deepEqual(order, [1, 2])
console.log('ok')
