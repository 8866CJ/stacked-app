import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import type { HowTo, PlanExercise } from './units'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Start and peak pictures flip every 0.8s like an animation; reduced motion shows both side by side.
function Pictures({ images, name }: { images: string[]; name: string }) {
  const [i, setI] = useState(0)
  const still = reduced()
  useEffect(() => {
    if (still || images.length < 2) return
    const t = setInterval(() => setI((n) => (n + 1) % images.length), 800)
    return () => clearInterval(t)
  }, [still, images.length])
  if (!images.length) return null
  const shown = still ? images : [images[i]]
  return (
    <div className="flex justify-center gap-2 rounded-md bg-muted p-2">
      {shown.map((src) => (
        <img key={src} src={src} alt={`${name} demonstration`} loading="lazy" className="size-44 rounded object-contain" />
      ))}
    </div>
  )
}

export function HowToPanel({ name, howTo }: { name: string; howTo: HowTo | null }) {
  if (!howTo) return <p className="text-sm text-muted-foreground">No how-to for this one yet.</p>
  return (
    <div className="flex flex-col gap-2 text-sm">
      <Pictures images={howTo.images} name={name} />
      {howTo.muscles.length > 0 && <p className="text-muted-foreground">Works: {howTo.muscles.join(', ')}</p>}
      <ol className="list-decimal space-y-1 pl-5">
        {howTo.instructions.map((s, n) => <li key={n}>{s}</li>)}
      </ol>
      {howTo.tips.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          {howTo.tips.map((s, n) => <li key={n}>{s}</li>)}
        </ul>
      )}
    </div>
  )
}

export function HowToButton({ e }: { e: PlanExercise }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" className="h-11 w-fit" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide how to' : 'How to'}
      </Button>
      {open && <HowToPanel name={e.name} howTo={e.howTo} />}
    </>
  )
}

type Option = { exerciseId: string; name: string; equipment?: string; image: string | null }
type Swaps = { current: string | null; default: Option; candidates: Option[] }

export function SwapButton({ e, onSwapped }: { e: PlanExercise; onSwapped: () => Promise<void> }) {
  const [data, setData] = useState<Swaps | null>(null)
  const [error, setError] = useState('')

  async function toggle() {
    if (data) return setData(null)
    try {
      setData(await api<Swaps>(`/api/gym/swaps/${e.slot}`))
      setError('')
    } catch (err) {
      setError((err as Error).message)
    }
  }
  async function pick(exerciseId: string | null) {
    try {
      await api(`/api/gym/swaps/${e.slot}`, { method: 'PUT', body: { exerciseId } })
      setData(null)
      await onSwapped()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const row = (o: Option, id: string | null, label: string, on: boolean) => (
    <button key={o.exerciseId} type="button" disabled={on} onClick={() => pick(id)} className="flex min-h-11 items-center gap-3 rounded-md p-1 text-left text-sm enabled:hover:bg-muted disabled:opacity-60">
      {o.image ? <img src={o.image} alt="" loading="lazy" className="size-12 shrink-0 rounded bg-muted object-contain" /> : <span className="size-12 shrink-0" />}
      <span className="flex-1">
        {o.name}
        {o.equipment && <span className="block text-xs text-muted-foreground">{o.equipment}</span>}
      </span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </button>
  )

  return (
    <>
      <Button variant="ghost" className="h-11 w-fit text-muted-foreground" aria-expanded={!!data} onClick={toggle}>
        {data ? 'Close' : 'Swap'}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {data && (
        <div className="flex flex-col gap-1">
          {row(data.default, null, data.current === null ? 'In use' : 'Use default', data.current === null)}
          {data.candidates.map((o) => row(o, o.exerciseId, data.current === o.exerciseId ? 'In use' : 'Use', data.current === o.exerciseId))}
        </div>
      )}
    </>
  )
}
