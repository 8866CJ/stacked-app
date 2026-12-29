// Static recipes built only from the seeded approved foods + pantry items (pantry has no macros).
export type MealName = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'late'
export type Recipe = {
  id: string
  name: string
  meals: MealName[]
  components: { food: string; servings: number }[]
  pantry: string[]
  steps: string[]
  minutes: number
  source?: { name: 'TheMealDB'; url: string }
}

const r = (id: string, name: string, meals: MealName[], minutes: number, components: [string, number][], pantry: string[], steps: string[], source?: string): Recipe => ({
  id, name, meals, minutes, pantry, steps,
  components: components.map(([food, servings]) => ({ food, servings })),
  ...(source && { source: { name: 'TheMealDB' as const, url: `https://www.themealdb.com/meal/${source}` } }),
})

export const RECIPES: Recipe[] = [
  // breakfast
  r('egg-bagel', 'Egg & bagel sandwich', ['breakfast'], 10, [['Egg', 3], ['Bagel', 1], ['Milk 2%', 1]], ['salt', 'pepper', 'oil spray'],
    ['Toast the bagel.', 'Spray a pan, cook the eggs over medium heat 2-3 min per side.', 'Season, put the eggs in the bagel. Drink the milk.']),
  r('pb-bagel', 'PB bagel + milk', ['breakfast'], 5, [['Bagel', 1], ['Peanut butter', 2], ['Milk 2%', 1]], [],
    ['Toast the bagel.', 'Spread the peanut butter on it.', 'Serve with a cold glass of milk.']),
  r('scramble-toast', 'Scrambled eggs, toast & apple', ['breakfast'], 10, [['Egg', 4], ['Bread', 3], ['Apple', 1], ['Milk 2%', 1]], ['salt', 'pepper', 'oil spray'],
    ['Whisk the eggs with salt and pepper.', 'Spray a pan, cook on medium, stirring, until just set (about 3 min).', 'Toast the bread. Serve with the apple and milk.']),
  r('breakfast-burrito', 'Egg breakfast burrito', ['breakfast'], 10, [['Egg', 3], ['Flour tortilla', 2], ['Milk 2%', 1]], ['salt', 'pepper', 'oil spray', 'ketchup (optional)'],
    ['Scramble the eggs in a sprayed pan with salt and pepper.', 'Warm the tortillas 15 sec each in the microwave.', 'Spoon the eggs in, roll up. Wrap in foil to take it with you.']),
  r('bacon-bagel', 'Bacon, egg & cheddar bagel', ['breakfast'], 8, [['Bagel', 1], ['Precooked bacon', 2], ['Egg', 2], ['White cheddar', 2]], ['salt', 'pepper', 'oil spray'],
    ['Toast the bagel.', 'Fry the eggs in a sprayed pan, 2-3 min per side.', 'Microwave the 4 bacon strips about 20 sec.', 'Stack the eggs, bacon and cheddar on the bagel.']),
  r('bacon-wrap', 'Bacon, egg & cheese wrap', ['breakfast'], 7, [['Flour tortilla', 1], ['Bacon crumbles', 1], ['Egg', 2], ['Shredded Mexican cheese', 1]], ['salt', 'pepper', 'oil spray'],
    ['Scramble the eggs in a sprayed pan on medium, about 3 min.', 'Stir in the bacon and cheese for the last 30 sec.', 'Warm the tortilla 15 sec in the microwave, fill and roll.']),
  r('nalesniki', 'Egg crepes with peanut butter', ['breakfast'], 20, [['Egg', 3], ['Milk 2%', 1], ['Peanut butter', 1]], ['flour', 'butter', 'sugar (pinch)', 'salt'],
    ['Whisk 3 eggs, 1/2 cup flour, 1/2 cup milk, a splash of water and a pinch of salt until smooth. Makes 3-4 crepes.', 'Melt a little butter in a non-stick pan on medium. Pour in a thin layer, swirling.', 'Flip when the edges lift and the top is dry. Spread with peanut butter and roll up.'],
    '53022'),
  // snacks / late snacks
  r('pb-toast-milk', 'PB toast + milk', ['snack', 'late'], 5, [['Bread', 2], ['Peanut butter', 1], ['Milk 2%', 1]], [],
    ['Toast the bread.', 'Spread the peanut butter.', 'Serve with milk.']),
  r('bar-apple', 'Protein bar + apple', ['snack'], 1, [['Protein bar', 1], ['Apple', 1]], [], ['Eat the bar, slice the apple. Easy to carry.']),
  r('grapes-granola', 'Grapes + granola bar', ['snack'], 1, [['Green grapes', 1], ['Granola bar', 1]], [], ['Rinse the grapes and eat with the bar.']),
  r('pb-apple', 'PB apple slices + milk', ['snack'], 3, [['Apple', 1], ['Peanut butter', 1], ['Milk 2%', 1]], [], ['Slice the apple.', 'Dip in peanut butter. Serve with milk.']),
  r('pb-sandwich', 'PB sandwich + apple', ['snack', 'late'], 3, [['Bread', 2], ['Peanut butter', 1], ['Apple', 1]], [], ['Make a peanut butter sandwich.', 'Eat with the apple.']),
  r('bar-milk', 'Protein bar + milk', ['late'], 1, [['Protein bar', 1], ['Milk 2%', 1]], [], ['Eat the bar with a glass of milk.']),
  r('pb-shake', 'Peanut butter milk shake', ['late'], 3, [['Milk 2%', 2], ['Peanut butter', 1]], ['ice (optional)'], ['Blend the milk and peanut butter (with ice if you like) until smooth.']),
  r('egg-toast', 'Egg & toast', ['late'], 8, [['Egg', 2], ['Bread', 2]], ['salt', 'pepper', 'oil spray'],
    ['Fry or scramble the eggs in a sprayed pan (3 min).', 'Toast the bread, season, and eat.']),
  r('chicken-cup', 'Air-fried chicken cup', ['snack', 'late'], 12, [['Chicken breast', 1.5]], ['salt', 'pepper', 'garlic powder', 'oil spray'],
    ['Night before: move a bag of frozen cubes to the fridge.', 'Spray and season the cubes.', 'Air fryer 400F, 8-10 min, shaking once, until 165F inside.']),
  r('beef-cup', 'Air-fried beef cup', ['snack', 'late'], 12, [['Ground beef 85/15', 1.5]], ['salt', 'pepper', 'garlic powder'],
    ['Night before: move a bag of frozen cubes to the fridge.', 'Season the cubes.', 'Air fryer 400F, 8-10 min, shaking once, until 160F inside.']),
  // dinners / weekend lunches
  r('chicken-rice', 'Chicken rice bowl with broccoli', ['lunch', 'dinner'], 25, [['Chicken breast', 2], ['White rice', 2], ['Broccoli', 1]], ['salt', 'pepper', 'garlic powder', 'oil spray', 'soy sauce'],
    ['Season the chicken with salt, pepper and garlic powder.', 'Air fryer 400F for 14-16 min, flipping once, until 165F inside. Rest 5 min, slice.', 'Microwave the broccoli with a splash of water 3 min.', 'Serve over rice with a little soy sauce.']),
  r('thighs-potato', 'Air-fryer chicken thighs + potato', ['dinner'], 35, [['Chicken thighs (boneless)', 2], ['Potato', 2], ['Side salad', 1]], ['salt', 'pepper', 'paprika', 'oil spray'],
    ['Poke the potatoes, microwave 5 min, then cut in wedges and spray with oil.', 'Season the thighs with salt, pepper and paprika.', 'Air fryer 400F: thighs 18-20 min (165F inside), wedges 10 min alongside, shaking once.', 'Serve with the salad.']),
  r('burgers-fries', 'Burgers & fries', ['dinner'], 25, [['Ground beef 85/15', 2], ['Hamburger bun', 2], ['Fries (frozen)', 2]], ['salt', 'pepper', 'ketchup'],
    ['Make 2 patties from the beef, salt and pepper both sides.', 'Pan on medium-high 4-5 min per side until 160F inside.', 'Air fry the fries at 400F, 10-12 min, shaking once.', 'Toast the buns, build the burgers.']),
  r('beef-rice', 'Beef & rice bowl', ['lunch', 'dinner'], 20, [['Ground beef 85/15', 2], ['White rice', 2], ['Broccoli', 1]], ['salt', 'pepper', 'garlic powder', 'soy sauce'],
    ['Brown the beef in a pan 6-8 min, breaking it up. Drain the fat.', 'Season with salt, pepper, garlic powder and a splash of soy sauce.', 'Microwave the broccoli 3 min.', 'Serve over warm rice.']),
  r('chicken-pasta', 'Chicken pasta', ['lunch', 'dinner'], 25, [['Chicken breast', 2], ['Pasta', 2], ['Bread', 1]], ['salt', 'pepper', 'garlic powder', 'butter (1 tsp)', 'oil spray'],
    ['Boil the pasta in salted water 9-10 min, drain.', 'Cut the chicken in cubes, season, cook in a sprayed pan 6-7 min until no pink.', 'Toss with pasta and butter. Toast the bread as a side.']),
  r('chicken-wraps', 'Chicken wraps + salad', ['lunch', 'dinner'], 20, [['Chicken breast', 2], ['Flour tortilla', 2], ['Side salad', 1]], ['salt', 'pepper', 'paprika', 'oil spray'],
    ['Season the chicken with salt, pepper and paprika.', 'Air fryer 400F, 12-14 min, flipping once (165F inside). Slice.', 'Warm the tortillas, fill with chicken. Salad on the side.']),
  r('nuggets-fries', 'Nuggets & fries (treat)', ['dinner'], 15, [['Chicken nuggets (frozen)', 2], ['Fries (frozen)', 2], ['Apple', 1]], ['ketchup'],
    ['Air fry nuggets at 400F for 8-10 min.', 'Air fry fries at 400F for 10-12 min, shaking once.', 'Serve with ketchup and an apple.']),
  r('beef-pasta', 'Beef pasta', ['lunch', 'dinner'], 25, [['Ground beef 85/15', 2], ['Pasta', 2]], ['salt', 'pepper', 'garlic powder', 'butter (1 tsp)'],
    ['Boil the pasta in salted water 9-10 min, drain.', 'Brown the beef 6-8 min, drain fat, season with salt, pepper and garlic powder.', 'Mix together with the butter.']),
  r('beef-potato', 'Baked potato with ground beef', ['lunch', 'dinner'], 25, [['Potato', 2], ['Ground beef 85/15', 2], ['Broccoli', 1]], ['salt', 'pepper', 'butter (1 tsp)', 'garlic powder'],
    ['Poke the potatoes and microwave 8-10 min until soft.', 'Brown the beef 6-8 min, season with salt, pepper, garlic powder.', 'Split the potatoes, add butter and the beef. Microwave the broccoli 3 min on the side.']),
  r('honey-chicken', 'Honey balsamic chicken, broccoli & potatoes', ['lunch', 'dinner'], 40, [['Chicken breast', 2], ['Potato', 2], ['Broccoli', 1.5]], ['salt', 'pepper', 'olive oil', 'garlic', 'balsamic vinegar', 'honey', 'butter (1 tsp)'],
    ['Oven 425F. Cut potatoes in wedges, toss with oil, salt and pepper; roast 5 min.', 'Add broccoli tossed with garlic and oil; roast 15-20 min more until crispy.', 'Season chicken, pan-cook in oil 5-6 min per side until cooked through. Set aside.', 'Simmer 1 tbsp balsamic, 1 tbsp honey and a splash of water 2-3 min until glossy. Stir in butter, spoon over chicken.'],
    '52993'),
]

/** Recipes whose foods are all in `names` (e.g. the user's non-archived foods). */
export const available = (names: Set<string>) => RECIPES.filter((x) => x.components.every((c) => names.has(c.food)))

/** Meals the weekly plan uses until CJ picks his own (his picks, 2026-12-28). */
export const DEFAULT_USUALS = ['pb-bagel', 'bacon-bagel', 'bacon-wrap', 'bar-apple', 'bar-milk', 'pb-toast-milk', 'pb-sandwich', 'grapes-granola', 'chicken-cup', 'beef-cup', 'chicken-wraps', 'beef-rice', 'chicken-rice', 'chicken-pasta']
/** Made from frozen cubes that need a night in the fridge. */
export const THAW = ['chicken-cup', 'beef-cup']
