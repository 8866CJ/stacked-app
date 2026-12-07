import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Recipe } from './types'

export default function RecipeHow({ recipe }: { recipe?: Recipe }) {
  const [open, setOpen] = useState(false)
  if (!recipe) return null
  return (
    <div className="grid gap-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 items-center justify-between gap-2 text-left text-sm font-medium">
        <span>{recipe.name}<span className="ml-2 font-normal text-muted-foreground">How to make</span></span>
        <ChevronDown className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
          <p className="text-xs text-muted-foreground">{recipe.minutes} min{recipe.pantry.length > 0 && ` · Pantry: ${recipe.pantry.join(', ')}`}</p>
          <ol className="list-decimal pl-5">
            {recipe.steps.map((s, n) => <li key={n}>{s}</li>)}
          </ol>
          {recipe.source && <a href={recipe.source.url} target="_blank" rel="noreferrer" className="text-xs underline">Recipe from {recipe.source.name}</a>}
        </div>
      )}
    </div>
  )
}
