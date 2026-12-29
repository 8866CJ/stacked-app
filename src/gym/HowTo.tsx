import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Alert, More } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import type { HowTo, PlanExercise } from './units'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Both pictures stay mounted and stacked; only the peak one fades over the start one, so nothing ever flashes.
// Reduced motion shows both side by side. Give it a key per exercise so the load state resets.
export function Pictures({ images: [start, peak], name, compact }: { images: string[]; name: string; compact?: boolean }) {
  const [startOk, setStartOk] = useState(false)
  const [peakOk, setPeakOk] = useState(false)
  const [up, setUp] = useState(false)
  const [broken, setBroken] = useState(false) // peak failed: keep just the start picture
  const still = reduced()
  const run = !still && startOk && peakOk
  useEffect(() => {
    if (!run) return
    const t = setInterval(() => setUp((u) => !u), 1100)
    return () => clearInterval(t)
  }, [run])
  if (!start) return null

  const img = (src: string, label: string, ok: (v: boolean) => void, className: string, fail?: () => void) => (
    <img
      src={src}
      alt={label}
      loading="eager"
      ref={(el) => { if (el?.complete && el.naturalWidth) ok(true) }} // already cached: onLoad may not fire
      onLoad={() => ok(true)}
      onError={fail}
      className={cn('rounded-xl object-contain', className)}
    />
  )
  if (still && peak && !broken)
    return (
      <div className={cn('mx-auto grid w-full grid-cols-2 gap-2', compact ? 'max-w-72' : 'max-w-md')}>
        {img(start, `${name}, start`, setStartOk, 'aspect-square w-full bg-muted')}
        {img(peak, `${name}, end`, setPeakOk, 'aspect-square w-full bg-muted', () => setBroken(true))}
      </div>
    )
  return (
    <div className={cn('relative mx-auto aspect-square w-full overflow-hidden rounded-xl bg-muted', compact ? 'max-w-40' : 'max-w-72')}>
      {img(start, `${name} demonstration`, setStartOk, 'absolute inset-0 size-full')}
      {peak && !broken && img(peak, '', setPeakOk, cn('absolute inset-0 size-full transition-opacity duration-[350ms]', run && up ? 'opacity-100' : 'opacity-0'), () => setBroken(true))}
    </div>
  )
}

export function Steps({ howTo }: { howTo: HowTo | null }) {
  if (!howTo) return <p className="text-sm text-muted-foreground">No how-to for this one yet.</p>
  return (
    <div className="flex flex-col gap-2 text-sm">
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

type Option = { exerciseId: string; name: string; equipment?: string; image: string | null }
type Swaps = { current: string | null; default: Option; candidates: Option[] }

export function SwapList({ e, onSwapped }: { e: PlanExercise; onSwapped: () => Promise<void> }) {
  const [data, setData] = useState<Swaps | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api<Swaps>(`/api/gym/swaps/${e.slot}`).then(setData, (err: Error) => setError(err.message))
  }, [e.slot])
  async function pick(exerciseId: string | null) {
    try {
      await api(`/api/gym/swaps/${e.slot}`, { method: 'PUT', body: { exerciseId } })
      setData((d) => d && { ...d, current: exerciseId })
      setError('')
      await onSwapped()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const row = (o: Option, id: string | null, label: string, on: boolean) => (
    <button key={o.exerciseId} type="button" disabled={on} onClick={() => pick(id)} className="flex min-h-14 items-center gap-3 rounded-lg p-1 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 enabled:hover:bg-muted">
      {o.image ? <img src={o.image} alt="" loading="lazy" className="size-12 shrink-0 rounded-lg bg-muted object-contain" /> : <span className="size-12 shrink-0" />}
      <span className="min-w-0 flex-1">
        {o.name}
        {o.equipment && <span className="block text-xs text-muted-foreground">{o.equipment}</span>}
      </span>
      <span className={cn('text-xs', on ? 'font-medium text-primary' : 'text-muted-foreground')}>{label}</span>
    </button>
  )

  return (
    <More title="Swap this move">
      <Alert>{error}</Alert>
      {!data && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
      {data && (
        <div className="flex flex-col gap-1">
          {row(data.default, null, data.current === null ? 'In use' : 'Use default', data.current === null)}
          {data.candidates.map((o) => row(o, o.exerciseId, data.current === o.exerciseId ? 'In use' : 'Use', data.current === o.exerciseId))}
        </div>
      )}
    </More>
  )
}
