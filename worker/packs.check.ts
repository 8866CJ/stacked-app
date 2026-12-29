import assert from 'node:assert/strict'
import { SEED_FOODS } from './food.ts'
import { FAMILY, SCHOOL } from './mealplan.ts'
import { cheaper, leftAt, PACKS, perServing } from './packs.ts'

for (const [name, , , , , , cents] of SEED_FOODS) {
  if (name === SCHOOL || name === FAMILY) continue
  assert.ok(PACKS[name], `${name} has no package`)
  assert.equal(cents, perServing(name), `${name}: seed price is the baseline`)
  for (const s of ['costco', 'publix'] as const) assert.ok(PACKS[name][s].servings > 0 && PACKS[name][s].cents > 0)
}
// keeps: cheapest per serving, however little is needed
assert.equal(cheaper('Chicken breast', 1), 'costco')
assert.equal(cheaper('Peanut butter', 40), 'publix')
// spoils: cheapest for the week
assert.equal(cheaper('Broccoli', 2), 'publix')
assert.equal(cheaper('Broccoli', 14), 'costco')

const need = (n: number) => () => n
assert.equal(leftAt('2026-12-28', [], need(3), 99), 0)
assert.equal(leftAt('2026-12-28', [{ from: '2026-12-28', servings: 24, out: 0 }], need(3), 99), 0, "this week's shopping isn't a leftover yet")
assert.equal(leftAt('2027-01-04', [{ from: '2026-12-28', servings: 24, out: 0 }], need(10), 99), 14)
assert.equal(leftAt('2027-01-11', [{ from: '2026-12-28', servings: 24, out: 0 }], need(10), 99), 4)
assert.equal(leftAt('2027-01-18', [{ from: '2026-12-28', servings: 24, out: 0 }], need(10), 99), 0, 'never negative')
// it goes bad
assert.equal(leftAt('2027-01-04', [{ from: '2026-12-28', servings: 16, out: 0 }], need(2), 9), 14)
assert.equal(leftAt('2027-01-11', [{ from: '2026-12-28', servings: 16, out: 0 }], need(2), 9), 0)
// old stock is used first, so the new gallon is what's left
assert.equal(leftAt('2027-01-11', [{ from: '2026-12-28', servings: 16, out: 0 }, { from: '2027-01-04', servings: 16, out: 0 }], need(10), 9), 12)
// "we're out" clears it from that week on
assert.equal(leftAt('2027-01-04', [{ from: '2026-12-28', servings: 24, out: 0 }, { from: '2027-01-04', servings: 0, out: 1 }], need(1), 99), 0)
assert.equal(leftAt('2027-01-11', [{ from: '2026-12-28', servings: 24, out: 0 }, { from: '2027-01-04', servings: 24, out: 1 }], need(4), 99), 20)
console.log('packs ok')
