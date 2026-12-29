import { useState } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { amount } from './amount'
import type { Food, Recipe } from './types'

/** `portions` = what the plan really has for this meal, so the amounts match a scaled-up snack. */
export default function RecipeHow({ recipe, foods, portions }: { recipe: Recipe; foods: Food[]; portions: { name: string; serving: string; servings: number }[] }) {
  const [done, setDone] = useState<number[]>([])
  const main = portions.length
    ? portions
    : recipe.components.flatMap((c) => {
        const f = foods.find((x) => x.name === c.food)
        return f ? [{ name: f.name, serving: f.serving, servings: c.servings }] : []
      })
  return (
    <div className="grid gap-6 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <p className="type-heading">{recipe.name}<span className="type-caption ml-2 text-muted-foreground">{recipe.minutes} min</span></p>
      <section className="grid gap-2">
        <h3 className="type-heading">You need</h3>
        <ul className="grid">
          {main.map((f) => (
            <li key={f.name} className="flex items-baseline justify-between gap-3 border-b py-2">
              <span>{f.name}</span><span className="type-label shrink-0 text-right tabular-nums">{amount(f)}</span>
            </li>
          ))}
        </ul>
        {recipe.pantry.length > 0 && <p className="type-caption text-muted-foreground">Plus {recipe.pantry.join(', ')}</p>}
      </section>
      <section className="grid gap-2">
        <h3 className="type-heading">Steps</h3>
        <ol className="grid gap-2">
          {recipe.steps.map((s, n) => {
            const on = done.includes(n)
            return (
              <li key={n}>
                <button type="button" aria-pressed={on} onClick={() => setDone(on ? done.filter((x) => x !== n) : [...done, n])} className="press flex min-h-11 w-full gap-3 rounded-lg py-2 text-left">
                  <span className={cn('type-label grid size-6 shrink-0 place-items-center rounded-full', on ? 'pop bg-primary text-primary-foreground' : 'bg-muted')}>
                    {on ? <Check className="size-4" strokeWidth={3} aria-hidden /> : n + 1}
                  </span>
                  <span className={cn('min-w-0 transition-opacity duration-150', on && 'opacity-50')}>{s}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>
      <section className="grid gap-2">
        <h3 className="type-label">Tips</h3>
        <ul className="type-caption grid list-disc gap-1 pl-5 text-muted-foreground">
          {recipe.tips.map((t, n) => <li key={n}>{t}</li>)}
        </ul>
      </section>
      <section className="grid gap-1">
        <h3 className="type-label">Make ahead</h3>
        <p className="type-caption text-muted-foreground">{recipe.ahead}</p>
      </section>
      {recipe.source && <a href={recipe.source.url} target="_blank" rel="noreferrer" className="type-caption flex min-h-11 items-center underline">Recipe from {recipe.source.name}</a>}
    </div>
  )
}
