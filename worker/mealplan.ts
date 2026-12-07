import type { MealName, Recipe } from './recipes.ts'

export const SCHOOL = 'School lunch (estimate)'
type F = { id: number; name: string; cal: number; protein: number }
export type PlanItem = { date: string; meal: MealName; foodId: number; servings: number; paidBy: 'me' | 'family'; recipe: string | null }

const at = <T>(a: T[], i: number): T | undefined => (a.length ? a[((i % a.length) + a.length) % a.length] : undefined)
const addDay = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10)

/** Deterministic week plan: same weekStart => same plan, other weeks rotate differently. */
export function planWeek({ weekStart, foods, targets, recipes }: { weekStart: string; foods: F[]; targets: { cal: number; protein: number }; recipes: Recipe[] }) {
  const byName = new Map(foods.map((f) => [f.name, f]))
  const w = Math.floor(Date.parse(weekStart) / 6048e5)
  const pool = (m: MealName) => recipes.filter((r) => r.meals.includes(m))
  const [bf, snacks, lates, lunches] = [pool('breakfast'), pool('snack'), pool('late'), pool('lunch')]
  // nuggets are a treat: only in 1 of 3 weeks
  const dinners = pool('dinner').filter((r) => r.id !== 'nuggets-fries' || w % 3 === 0)
  const week5 = Array.from({ length: Math.min(5, dinners.length) }, (_, i) => at(dinners, w * 5 + i)!)
  const school = byName.get(SCHOOL)

  type G = { r: Recipe; k: number; min: number; max: number }
  const qty = (base: number, k: number) => Math.max(0.5, Math.round(base * k * 2) / 2)
  const days = []
  const items: PlanItem[] = []

  for (let d = 0; d < 7; d++) {
    const date = addDay(weekStart, d), weekend = d >= 5
    const fixed: { meal: MealName; r: Recipe | null; k: number; paidBy: 'me' | 'family' }[] = []
    const b = weekend ? at(bf, w + 1) : at(bf, w)
    if (b) fixed.push({ meal: 'breakfast', r: b, k: 1, paidBy: 'family' })
    // Next pick in a rotation that isn't `avoid` (no same recipe twice in one day).
    const pick = (list: Recipe[], i: number, avoid?: Recipe) => {
      for (let j = 0; j < list.length; j++) if (at(list, i + j)?.id !== avoid?.id) return at(list, i + j)
      return at(list, i)
    }
    const dinner = week5[d % week5.length]
    const lunch = weekend ? pick(lunches, w + d, dinner) : undefined
    if (lunch) fixed.push({ meal: 'lunch', r: lunch, k: 1, paidBy: 'family' })
    const grp: Record<string, G | undefined> = {}
    const mk = (r: Recipe | undefined, min: number, max: number) => r && { r, k: 1, min, max }
    const snack = at(snacks, w * 2 + (d % 2))
    grp.snack = mk(snack, 0.5, 3)
    grp.late = mk(pick(lates, w * 2 + (d % 2), snack), 0.5, 3)
    grp.dinner = mk(dinner, 1, 1.5)
    const extra: Record<string, number> = {}

    const rows = () => [
      ...fixed.map((f) => ({ meal: f.meal, recipe: f.r, k: f.k, paidBy: f.paidBy })),
      ...Object.entries(grp).flatMap(([meal, g]) => (g ? [{ meal: meal as MealName, recipe: g.r, k: g.k, paidBy: 'family' as const }] : [])),
    ]
    const sums = () => {
      let cal = 0, protein = 0
      const add = (f: F | undefined, n: number) => f && ((cal += f.cal * n), (protein += f.protein * n))
      if (!weekend) add(school, 1)
      for (const x of rows()) for (const c of x.recipe!.components) add(byName.get(c.food), qty(c.servings, x.k))
      for (const [n, s] of Object.entries(extra)) add(byName.get(n), s)
      return { cal, protein }
    }
    const adjust = () => {
      for (let i = 0; i < 40; i++) {
        const gap = Math.abs(targets.cal - sums().cal)
        if (gap <= 100) return
        let best: [G, number] | undefined, bestGap = gap
        for (const g of Object.values(grp)) {
          if (!g) continue
          for (const s of [-0.5, 0.5]) {
            if (g.k + s < g.min || g.k + s > g.max) continue
            g.k += s
            const x = Math.abs(targets.cal - sums().cal)
            g.k -= s
            if (x < bestGap) [best, bestGap] = [[g, s], x]
          }
        }
        if (!best) return
        best[0].k += best[1]
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      adjust()
      // protein still short: milk (max 2 cups), then eggs (max 4)
      for (const [n, max] of [['Milk 2%', 2], ['Egg', 4]] as const)
        while (byName.has(n) && sums().protein < targets.protein - 15 && (extra[n] ?? 0) < max) extra[n] = (extra[n] ?? 0) + 1
    }

    if (school && !weekend) items.push({ date, meal: 'lunch', foodId: school.id, servings: 1, paidBy: 'me', recipe: null })
    for (const x of rows()) for (const c of x.recipe!.components) items.push({ date, meal: x.meal, foodId: byName.get(c.food)!.id, servings: qty(c.servings, x.k), paidBy: x.paidBy, recipe: x.recipe!.id })
    for (const [n, s] of Object.entries(extra)) items.push({ date, meal: 'late', foodId: byName.get(n)!.id, servings: s, paidBy: 'family', recipe: null })
    const t = sums()
    days.push({ date, cal: Math.round(t.cal), protein: Math.round(t.protein) })
  }
  return { items, days }
}
