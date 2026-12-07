import assert from 'node:assert/strict'
import { SEED_FOODS } from './food.ts'
import { planWeek, SCHOOL } from './mealplan.ts'
import { available, RECIPES } from './recipes.ts'

const foods = SEED_FOODS.map((f, i) => ({ id: i + 1, name: f[0], cal: f[2], protein: f[3] }))
const recipes = available(new Set(foods.map((f) => f.name)))
assert.equal(recipes.length, RECIPES.length, 'every recipe food must be a seeded food')
const T = { cal: 3200, protein: 170 }
const schoolId = foods.find((f) => f.name === SCHOOL)!.id

for (const weekStart of ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04']) {
  const p = planWeek({ weekStart, foods, targets: T, recipes })
  assert.deepEqual(p, planWeek({ weekStart, foods, targets: T, recipes }), 'deterministic')
  assert.equal(p.days.length, 7)
  p.days.forEach((d, i) => {
    assert.ok(Math.abs(d.cal - T.cal) <= 200, `${d.date} cal ${d.cal}`)
    assert.ok(d.protein >= T.protein - 20, `${d.date} protein ${d.protein}`)
    const school = p.items.filter((x) => x.date === d.date && x.foodId === schoolId)
    assert.equal(school.length, i < 5 ? 1 : 0, 'school lunch Mon-Fri only')
  })
  assert.ok(p.items.every((x) => x.servings >= 0.5 && x.servings <= 20))
  console.log(weekStart, p.days.map((d) => `${d.cal}/${d.protein}`).join(' '))
}
assert.notDeepEqual(planWeek({ weekStart: '2026-12-07', foods, targets: T, recipes }).items, planWeek({ weekStart: '2026-12-14', foods, targets: T, recipes }).items, 'weeks differ')
console.log('mealplan ok')
