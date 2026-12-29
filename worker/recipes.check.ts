import assert from 'node:assert/strict'
import { SEED_FOODS } from './food.ts'
import { DEFAULT_USUALS, RECIPES, THAW } from './recipes.ts'

const foods = new Set(SEED_FOODS.map((f) => f[0])), ids = RECIPES.map((r) => r.id)
assert.equal(new Set(ids).size, ids.length, 'ids are unique')
// ids already stored in people's plans must keep working
const OLD = 'egg-bagel pb-bagel scramble-toast breakfast-burrito bacon-bagel bacon-wrap nalesniki pb-toast-milk bar-apple grapes-granola pb-apple pb-sandwich bar-milk pb-shake egg-toast chicken-cup beef-cup chicken-rice thighs-potato burgers-fries beef-rice chicken-pasta chicken-wraps nuggets-fries beef-pasta beef-potato honey-chicken'.split(' ')
for (const id of [...OLD, ...DEFAULT_USUALS, ...THAW]) assert.ok(ids.includes(id), `missing ${id}`)
for (const r of RECIPES) {
  for (const c of r.components) assert.ok(foods.has(c.food) && c.servings > 0, `${r.id}: ${c.food}`)
  assert.ok(r.steps.length >= 1 && r.tips.length >= 1 && r.tips.length <= 3 && r.ahead && r.minutes > 0 && r.meals.length, `${r.id} is incomplete`)
  assert.ok(!/[—–]/.test(JSON.stringify(r)), `${r.id}: no long dashes`)
  const steps = r.steps.join(' '), has = (f: RegExp) => r.components.some((c) => f.test(c.food))
  if (has(/Chicken (breast|thighs)/)) assert.match(steps, /165/, `${r.id}: chicken to 165F`)
  if (has(/Ground beef/)) assert.match(steps, /160/, `${r.id}: ground beef to 160F`)
  assert.ok(!r.pantry.some((p) => !/\d|pinch|splash|optional|spray/i.test(p)), `${r.id}: pantry amounts`)
}
console.log(`recipes ok (${RECIPES.length})`)
