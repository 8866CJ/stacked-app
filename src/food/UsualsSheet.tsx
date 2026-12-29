import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { api, cached } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Alert, Loading, Sheet, Skeleton } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { inOrder, r, type Meal, type Recipe } from './types'

const GROUPS: [string, Meal[]][] = [['Breakfast', ['breakfast']], ['Lunch', ['lunch']], ['Snacks', ['snack', 'late']]]

export default function UsualsSheet({ recipes, onPlan, onClose }: { recipes: Recipe[]; onPlan: () => void; onClose: () => void }) {
  const [ids, setIds] = useState(() => cached<{ ids: string[] }>('/api/food/usuals')?.ids ?? null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // counts taps: a slower answer must not undo one, or call a changed list saved
  const seq = useRef(0)

  useEffect(() => {
    api<{ ids: string[] }>('/api/food/usuals').then((u) => !seq.current && setIds(u.ids), (e) => setError((e as Error).message))
  }, [])

  function toggle(id: string) {
    seq.current++
    setIds((x) => x && (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]))
    setSaved(false)
    setError('')
  }

  async function save() {
    const has = (m: Meal) => recipes.some((x) => x.meals.includes(m) && ids!.includes(x.id))
    if (!has('breakfast') || !has('snack')) return setError('Keep at least one breakfast and one snack.')
    const at = seq.current
    setSaving(true)
    try {
      await inOrder(() => api('/api/food/usuals', { method: 'PUT', body: { ids } }))
      // so reopening the sheet starts from what was just saved
      api('/api/food/usuals').catch(() => {})
      if (at === seq.current) setSaved(true)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
    setSaving(false)
  }

  return (
    <Sheet title="Usual meals" onClose={onClose}>
      <p className="text-muted-foreground">Pick what you would really eat. Your plan only uses these.</p>
      {!ids && !error && (
        <Loading>
          <Skeleton className="h-6 w-24" />
          {[0, 1, 2, 3, 4].map((k) => <Skeleton key={k} className="h-14" />)}
        </Loading>
      )}
      {ids && GROUPS.map(([label, meals]) => (
        <div key={label} className="grid gap-2">
          <h3 className="type-heading">{label}</h3>
          {recipes.filter((x) => x.meals.some((m) => meals.includes(m))).map((x) => {
            const on = ids.includes(x.id)
            return (
              <button key={x.id} type="button" aria-pressed={on} onClick={() => toggle(x.id)} className={cn('press flex min-h-14 items-center gap-3 rounded-lg px-3 py-2 text-left', on ? 'bg-accent text-accent-foreground' : 'bg-muted')}>
                <span className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors duration-150', on ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50 text-transparent')}>
                  <Check className="size-4" strokeWidth={3} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="type-label block">{x.name}</span>
                  <span className="type-caption block text-muted-foreground tabular-nums">{x.minutes} min, {r(x.protein)} g protein</span>
                </span>
              </button>
            )
          })}
        </div>
      ))}
      <div className="sticky bottom-0 grid gap-2 bg-background py-2">
        <Alert>{error}</Alert>
        {saved ? (
          <>
            <p role="status" className="enter type-caption text-muted-foreground">Saved.</p>
            <Button className="h-12" onClick={onPlan}>Plan my week with these</Button>
          </>
        ) : (
          <Button className="h-12" disabled={!ids || saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
        )}
      </div>
    </Sheet>
  )
}
