export type Food = { id: number; name: string; serving: string; cal: number; protein: number; fat: number; carbs: number; priceCents: number; prevPriceCents?: number | null; priceChangedOn?: string | null; product?: string | null; confirmedOn?: string | null }
export type Meal = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'late'
export type Item = {
  id: number
  meal: Meal
  foodId: number
  name: string
  serving: string
  servings: number
  paidBy: 'me' | 'family'
  logged: boolean
  recipe: string | null
  cal: number
  protein: number
  fat: number
  carbs: number
  costCents: number
}
export type Recipe = {
  id: string
  name: string
  meals: Meal[]
  components: { food: string; servings: number }[]
  pantry: string[]
  steps: string[]
  tips: string[]
  ahead: string
  minutes: number
  source?: { name: string; url: string }
  cal: number
  protein: number
}
export type Targets = { cal: number; protein: number; fat: number; carbs: number }
export type MealSummary = { meal: Meal; title: string; name: string; recipe: string | null; cal: number; protein: number; eaten: boolean }
export type EatOut = { id: string; place: string; name: string; cal: number; protein: number; fat: number; carbs: number }
export type Day = {
  date: string
  targets: Targets
  items: Item[]
  totals: { cal: number; protein: number; fat: number; carbs: number; costCents: number; myCostCents: number; unloggedMyCostCents: number }
  meals: MealSummary[]
  eaten: Targets
  dinnerIdea: string | null
}

export const select =
  'h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&>option]:bg-background'

export const r = (n: number) => Math.round(n)
/** non-negative number from text, null if invalid */
export function num(s: string): number | null {
  const n = Number(s.trim().replace(/^\$/, ''))
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null
}

export const fmtDay = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export const MEALS: [Meal, string][] = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['snack', 'After-school snack'],
  ['dinner', 'Dinner'],
  ['late', 'Late snack'],
]

const r1 = (n: number) => Math.round(n * 10) / 10
/** n servings of a one-serving food, rounded the way the server does it */
export const scaled = (f: { cal: number; protein: number; fat: number; carbs: number; priceCents: number }, n: number) => ({
  cal: r(f.cal * n), protein: r1(f.protein * n), fat: r1(f.fat * n), carbs: r1(f.carbs * n), costCents: r(f.priceCents * n),
})

/** Meal rows and totals from the items, for showing a change before the server answers. */
export function recount(day: Day): Day {
  const add = (list: Item[], k: 'cal' | 'protein' | 'fat' | 'carbs' | 'costCents') => r1(list.reduce((a, i) => a + i[k], 0))
  const meals = MEALS.flatMap(([meal, title]) => {
    const mine = day.items.filter((i) => i.meal === meal)
    if (!mine.length) return []
    const old = day.meals.find((m) => m.meal === meal) ?? { meal, title, name: mine.map((i) => i.name).join(' + '), recipe: mine[0].recipe, eaten: false }
    return [{ ...old, cal: add(mine, 'cal'), protein: add(mine, 'protein') }]
  })
  const my = day.items.filter((i) => i.paidBy === 'me')
  const totals = {
    cal: add(day.items, 'cal'), protein: add(day.items, 'protein'), fat: add(day.items, 'fat'), carbs: add(day.items, 'carbs'),
    costCents: add(day.items, 'costCents'), myCostCents: add(my, 'costCents'), unloggedMyCostCents: add(my.filter((i) => !i.logged), 'costCents'),
  }
  return { ...day, meals, totals }
}

// Saves go one at a time, so the server ends on the last tap (also across tab switches).
export { queued as inOrder } from '../lib/saves.ts'
