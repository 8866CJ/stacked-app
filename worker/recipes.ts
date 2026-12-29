// Our own recipes, built only from the seeded approved foods + pantry items. See recipe.ts for the format.
import { BREAKFAST_AND_SNACKS } from './recipes-breakfast.ts'
import { MAINS } from './recipes-mains.ts'

export type { MealName, Recipe } from './recipe.ts'
export const RECIPES = [...BREAKFAST_AND_SNACKS, ...MAINS]

/** Recipes whose foods are all in `names` (e.g. the user's non-archived foods). */
export const available = (names: Set<string>) => RECIPES.filter((x) => x.components.every((c) => names.has(c.food)))

/** Meals the weekly plan uses until CJ picks his own (his picks, 2026-12-28). */
export const DEFAULT_USUALS = ['pb-bagel', 'bacon-bagel', 'bacon-wrap', 'bar-apple', 'bar-milk', 'pb-toast-milk', 'pb-sandwich', 'grapes-granola', 'chicken-cup', 'beef-cup', 'chicken-wraps', 'beef-rice', 'chicken-rice', 'chicken-pasta']
/** Made from frozen cubes that need a night in the fridge. */
export const THAW = ['chicken-cup', 'beef-cup']
