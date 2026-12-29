export type MealName = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'late'
export type Recipe = {
  id: string // stored in plan_items: never rename or reuse
  name: string
  meals: MealName[]
  minutes: number
  components: { food: string; servings: number }[] // seeded foods, with macros; scaled by the weekly plan
  pantry: string[] // with amounts, "1/4 tsp salt"; no macros, not scaled
  steps: string[] // one action each; no counts of the main foods, since portions scale
  tips: string[] // taste, swaps, the usual mistake
  ahead: string // make ahead, how long it keeps, how to reheat
  source?: { name: 'TheMealDB'; url: string }
}

/** Shorthand: components as [food, servings] pairs, source as a TheMealDB id. */
export const recipe = ({ components, source, ...r }: Omit<Recipe, 'components' | 'source'> & { components: [string, number][]; source?: string }): Recipe => ({
  ...r,
  components: components.map(([food, servings]) => ({ food, servings })),
  ...(source && { source: { name: 'TheMealDB' as const, url: `https://www.themealdb.com/meal/${source}` } }),
})
