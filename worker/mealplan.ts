import { THAW, type MealName, type Recipe } from './recipes.ts'

export const SCHOOL = 'School lunch (estimate)'
export const FAMILY = 'Family dinner (estimate)'
type F = { id: number; name: string; cal: number; protein: number }
export type PlanItem = { date: string; meal: MealName; foodId: number; servings: number; paidBy: 'me' | 'family'; recipe: string | null }

const at = <T>(a: T[], i: number): T | undefined => (a.length ? a[((i % a.length) + a.length) % a.length] : undefined)
const addDay = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10)

/** Deterministic week plan: same weekStart => same plan, other weeks rotate differently. `recipes` = the usuals. */
export function planWeek({ weekStart, foods, targets, recipes, school }: { weekStart: string; foods: F[]; targets: { cal: number; protein: number }; recipes: Recipe[]; school: boolean }) {
  const byName = new Map(foods.map((f) => [f.name, f]))
  const w = Math.floor(Date.parse(weekStart) / 6048e5)
  const pool = (m: MealName) => recipes.filter((r) => r.meals.includes(m))
  const [bf, snacks, lates, lunches] = [pool('breakfast'), pool('snack'), pool('late'), pool('lunch')]
  const tray = school ? byName.get(SCHOOL) : undefined
  const family = byName.get(FAMILY)

  type G = { r: Recipe; k: number }
  const qty = (base: number, k: number) => Math.max(0.5, Math.round(base * k * 2) / 2)
  const days = []
  const items: PlanItem[] = []

  for (let d = 0; d < 7; d++) {
    const date = addDay(weekStart, d), weekend = d >= 5
    // bought or family food: one serving, not a recipe
    const plain: { meal: MealName; f: F; paidBy: 'me' | 'family' }[] = []
    if (tray && !weekend) plain.push({ meal: 'lunch', f: tray, paidBy: 'me' })
    if (family) plain.push({ meal: 'dinner', f: family, paidBy: 'family' })
    const fixed: { meal: MealName; r: Recipe }[] = []
    const b = weekend ? at(bf, w + 1) : at(bf, w)
    if (b) fixed.push({ meal: 'breakfast', r: b })
    const lunch = tray && !weekend ? undefined : at(lunches, w + d)
    if (lunch) fixed.push({ meal: 'lunch', r: lunch })
    const grp: Partial<Record<MealName, G>> = {}
    // A day with a cooked lunch gets no-cook snacks: less work, and the meat would double up.
    const easy = (l: Recipe[]) => { const e = l.filter((r) => !THAW.includes(r.id)); return lunch && e.length ? e : l }
    const snack = at(easy(snacks), w * 2 + (d % 2))
    const latePool = snack && THAW.includes(snack.id) ? lates.filter((r) => !THAW.includes(r.id)) : easy(lates) // one meat cup a day
    if (snack) grp.snack = { r: snack, k: 1 }
    // Next pick in the late rotation that isn't the snack (no same recipe twice in one day).
    let late: Recipe | undefined
    for (let j = 0; j < latePool.length && (!late || late === snack); j++) late = at(latePool, w * 2 + (d % 2) + j)
    if (late) grp.late = { r: late, k: 1 }
    const extra: Record<string, number> = {}

    const rows = () => [
      ...fixed.map((f) => ({ ...f, k: 1 })),
      ...Object.entries(grp).map(([meal, g]) => ({ meal: meal as MealName, r: g.r, k: g.k })),
    ]
    const sums = () => {
      let cal = 0, protein = 0
      const add = (f: F | undefined, n: number) => f && ((cal += f.cal * n), (protein += f.protein * n))
      for (const x of plain) add(x.f, 1)
      for (const x of rows()) for (const c of x.r.components) add(byName.get(c.food), qty(c.servings, x.k))
      for (const [n, s] of Object.entries(extra)) add(byName.get(n), s)
      return { cal, protein }
    }
    // Distance from the calorie target; protein far past the target counts against too (chicken lunch + beef cup adds up).
    const miss = () => { const s = sums(); return Math.abs(targets.cal - s.cal) + 4 * Math.max(0, s.protein - targets.protein - 30) }
    const adjust = () => {
      for (let i = 0; i < 40; i++) {
        const gap = miss()
        if (gap <= 100) return
        let best: [G, number] | undefined, bestGap = gap
        for (const g of Object.values(grp)) {
          for (const s of [-0.5, 0.5]) {
            if (g.k + s < 0.5 || g.k + s > (THAW.includes(g.r.id) ? 1 : 2)) continue
            g.k += s
            const x = miss()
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
      // still short: milk (max 2 cups) for calories or protein, then a protein bar. No cooking for either.
      for (const [n, max] of [['Milk 2%', 2], ['Protein bar', 1]] as const)
        while (byName.has(n) && (extra[n] ?? 0) < max && sums().cal + byName.get(n)!.cal <= targets.cal + 200 && (sums().protein < targets.protein - 15 || (n === 'Milk 2%' && sums().cal < targets.cal - 100)))
          extra[n] = (extra[n] ?? 0) + 1
    }

    for (const x of plain) items.push({ date, meal: x.meal, foodId: x.f.id, servings: 1, paidBy: x.paidBy, recipe: null })
    for (const x of rows()) for (const c of x.r.components) items.push({ date, meal: x.meal, foodId: byName.get(c.food)!.id, servings: qty(c.servings, x.k), paidBy: 'family', recipe: x.r.id })
    for (const [n, s] of Object.entries(extra)) items.push({ date, meal: 'late', foodId: byName.get(n)!.id, servings: s, paidBy: 'family', recipe: null })
    const t = sums()
    days.push({ date, cal: Math.round(t.cal), protein: Math.round(t.protein) })
  }
  return { items, days }
}
