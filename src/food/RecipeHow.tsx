import type { Recipe } from './types'

export default function RecipeHow({ recipe }: { recipe: Recipe }) {
  return (
    <div className="grid gap-2 rounded-xl bg-muted p-3 text-sm">
      <p className="font-medium">{recipe.name}<span className="ml-2 font-normal text-muted-foreground">{recipe.minutes} min</span></p>
      {recipe.pantry.length > 0 && <p className="text-muted-foreground">Pantry: {recipe.pantry.join(', ')}</p>}
      <ol className="grid list-decimal gap-1 pl-5">
        {recipe.steps.map((s, n) => <li key={n}>{s}</li>)}
      </ol>
      {recipe.source && <a href={recipe.source.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center text-xs underline">Recipe from {recipe.source.name}</a>}
    </div>
  )
}
