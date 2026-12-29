import assert from 'node:assert/strict'
import { SEED_FOODS } from './food.ts'
import { FAMILY, planWeek, SCHOOL } from './mealplan.ts'
import { available, DEFAULT_USUALS, RECIPES } from './recipes.ts'

const foods = SEED_FOODS.map((f, i) => ({ id: i + 1, name: f[0], cal: f[2], protein: f[3] }))
const all = available(new Set(foods.map((f) => f.name)))
assert.equal(all.length, RECIPES.length, 'every recipe food must be a seeded food')
const recipes = all.filter((r) => DEFAULT_USUALS.includes(r.id))
assert.equal(recipes.length, DEFAULT_USUALS.length, 'every default usual is a recipe')
const T = { cal: 3200, protein: 170 }
const idOf = (n: string) => foods.find((f) => f.name === n)!.id
const range = (a: number[]) => `${Math.min(...a)}-${Math.max(...a)}`

for (const school of [true, false]) {
  const cals: number[] = [], proteins: number[] = []
  for (let n = 0; n < 12; n++) {
    const weekStart = new Date(Date.parse('2026-12-07') + n * 6048e5).toISOString().slice(0, 10)
    const args = { weekStart, foods, targets: T, recipes, school }
    const p = planWeek(args)
    assert.deepEqual(p, planWeek(args), 'deterministic')
    assert.equal(p.days.length, 7)
    p.days.forEach((d, i) => {
      cals.push(d.cal)
      proteins.push(d.protein)
      assert.ok(Math.abs(d.cal - T.cal) <= 200, `${d.date} cal ${d.cal}`)
      assert.ok(d.protein >= 140 && d.protein <= 230, `${d.date} protein ${d.protein}`)
      const day = p.items.filter((x) => x.date === d.date)
      const tray = day.filter((x) => x.foodId === idOf(SCHOOL))
      assert.equal(tray.length, school && i < 5 ? 1 : 0, 'school lunch on school weekdays only')
      assert.equal(day.filter((x) => x.meal === 'lunch' && x.recipe).length > 0, !(school && i < 5), 'otherwise a usual lunch')
      const dinner = day.filter((x) => x.meal === 'dinner')
      assert.deepEqual(dinner.map((x) => [x.foodId, x.servings, x.paidBy, x.recipe]), [[idOf(FAMILY), 1, 'family', null]])
      assert.ok(day.every((x) => x.recipe === null || DEFAULT_USUALS.includes(x.recipe)), 'usuals only')
    })
    assert.ok(p.items.every((x) => x.servings >= 0.5 && x.servings <= 6))
  }
  console.log(`school ${school}: cal ${range(cals)}, protein ${range(proteins)}`)
}
const one = (weekStart: string) => planWeek({ weekStart, foods, targets: T, recipes, school: true }).items.map((x) => [x.meal, x.foodId, x.servings])
assert.notDeepEqual(one('2026-12-07'), one('2026-12-14'), 'weeks differ')
// usuals with no breakfast or snack: those meals are just skipped
const thin = planWeek({ weekStart: '2026-12-07', foods, targets: T, recipes: recipes.filter((r) => r.id === 'chicken-rice'), school: false })
assert.ok(thin.items.every((x) => x.meal !== 'breakfast' && x.meal !== 'snack'))
assert.ok(planWeek({ weekStart: '2026-12-07', foods, targets: T, recipes: [], school: true }).items.length)
console.log('mealplan ok')
