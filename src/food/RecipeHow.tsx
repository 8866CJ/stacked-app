import { amount } from './amount'
import type { Food, Recipe } from './types'

/** `portions` = what the plan really has for this meal, so the amounts match a scaled-up snack. */
export default function RecipeHow({ recipe, foods, portions }: { recipe: Recipe; foods: Food[]; portions: { name: string; serving: string; servings: number }[] }) {
  const main = portions.length
    ? portions
    : recipe.components.flatMap((c) => {
        const f = foods.find((x) => x.name === c.food)
        return f ? [{ name: f.name, serving: f.serving, servings: c.servings }] : []
      })
  return (
    <div className="grid gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <p className="text-lg font-semibold">{recipe.name}<span className="ml-2 text-sm font-normal text-muted-foreground">{recipe.minutes} min</span></p>
      <section className="grid gap-2">
        <h3 className="font-medium">You need</h3>
        <ul className="grid gap-1">
          {main.map((f) => (
            <li key={f.name} className="flex justify-between gap-3 border-b pb-1">
              <span>{f.name}</span><span className="shrink-0 text-right text-muted-foreground">{amount(f)}</span>
            </li>
          ))}
        </ul>
        {recipe.pantry.length > 0 && <p className="text-sm text-muted-foreground">Plus {recipe.pantry.join(', ')}</p>}
      </section>
      <section className="grid gap-2">
        <h3 className="font-medium">Steps</h3>
        <ol className="grid list-decimal gap-2.5 pl-5 text-base marker:font-semibold marker:text-primary">
          {recipe.steps.map((s, n) => <li key={n} className="pl-1">{s}</li>)}
        </ol>
      </section>
      <section className="grid gap-1 text-sm">
        <h3 className="font-medium">Tips</h3>
        <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
          {recipe.tips.map((t, n) => <li key={n}>{t}</li>)}
        </ul>
      </section>
      <section className="grid gap-1 text-sm">
        <h3 className="font-medium">Make ahead</h3>
        <p className="text-muted-foreground">{recipe.ahead}</p>
      </section>
      {recipe.source && <a href={recipe.source.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center text-xs underline">Recipe from {recipe.source.name}</a>}
    </div>
  )
}
