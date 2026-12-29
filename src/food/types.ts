export type Food = { id: number; name: string; serving: string; cal: number; protein: number; fat: number; carbs: number; priceCents: number; prevPriceCents?: number | null; priceChangedOn?: string | null }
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
