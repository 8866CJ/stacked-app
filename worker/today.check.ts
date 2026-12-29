import assert from 'node:assert/strict'
import { nextMeal, nyNow } from './today.ts'

const day = (eaten: string[] = []) => (['breakfast', 'lunch', 'snack', 'dinner', 'late'] as const).map((meal) => ({ meal, eaten: eaten.includes(meal) }))
const at = (h: number, m = 0) => h * 60 + m

assert.equal(nextMeal(day(), at(0)), 'breakfast')
assert.equal(nextMeal(day(), at(10, 29)), 'breakfast')
assert.equal(nextMeal(day(), at(10, 30)), 'lunch')
assert.equal(nextMeal(day(), at(14, 30)), 'snack')
assert.equal(nextMeal(day(), at(17)), 'dinner')
assert.equal(nextMeal(day(), at(20)), 'late')
assert.equal(nextMeal(day(['lunch']), at(11)), 'snack', 'eaten is skipped, skipped breakfast is not revisited')
assert.equal(nextMeal(day(['late']), at(23)), null)
assert.equal(nextMeal(day(['breakfast']), null), 'lunch')
assert.equal(nextMeal([{ meal: 'dinner', eaten: false }], at(8)), 'dinner', 'only planned meals')
assert.equal(nextMeal([], at(8)), null)

assert.deepEqual(nyNow(new Date('2026-12-29T03:30:00Z')), { date: '2026-12-28', minutes: at(22, 30) })
assert.deepEqual(nyNow(new Date('2026-07-01T04:05:00Z')), { date: '2026-07-01', minutes: at(0, 5) })
console.log('today ok')
