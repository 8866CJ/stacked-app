// Run: node src/food/amount.check.ts
import assert from 'node:assert/strict'
import { amount } from './amount.ts'

const a = (serving: string, servings: number) => amount({ serving, servings })
assert.equal(a('4 oz raw', 2), '8 oz raw')
assert.equal(a('4 oz raw', 1.5), '6 oz raw')
assert.equal(a('1 large', 3), '3 large')
assert.equal(a('1 cup', 1), '1 cup')
assert.equal(a('1 cup', 21), '21 cups')
assert.equal(a('1 cup cooked', 0.5), '1/2 cup cooked')
assert.equal(a('1/4 cup', 1), '1/4 cup')
assert.equal(a('1/4 cup', 5), '1 1/4 cups')
assert.equal(a('2 strips', 2), '4 strips')
assert.equal(a('5 pieces', 0.2), '1 piece')
assert.equal(a('2 tbsp', 16.5), '33 tbsp')
assert.equal(a('2 cups greens', 1), '2 cups greens')
assert.equal(a('one scoop', 1), 'one scoop')
assert.equal(a('one scoop', 2), '2 x one scoop')
console.log('amount ok')
