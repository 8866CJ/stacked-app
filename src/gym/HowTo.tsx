import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { Alert, Loading, More, Skeleton } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { idle, queued, type HowTo, type PlanExercise } from './units'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Small picture in a fixed grey box; fades in when it arrives. */
export const Thumb = ({ src }: { src?: string | null }) => (
  <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-muted">
    {src && (
      <img
        key={src}
        src={src}
        alt=""
        ref={(el) => { if (el?.complete) el.classList.remove('opacity-0') }} // already cached: no fade
        onLoad={(ev) => ev.currentTarget.classList.remove('opacity-0')}
        className="size-full object-contain opacity-0 transition-opacity duration-200"
      />
    )}
  </span>
)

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
      {img(start, `${name} demonstration`, setStartOk, cn('absolute inset-0 size-full transition-opacity duration-200', !startOk && 'opacity-0'))}
      {peak && !broken && img(peak, '', setPeakOk, cn('absolute inset-0 size-full transition-opacity duration-[350ms]', run && up ? 'opacity-100' : 'opacity-0'), () => setBroken(true))}
    </div>
  )
}

export function Steps({ howTo }: { howTo: HowTo | null }) {
  if (!howTo) return <p className="type-caption text-muted-foreground">No how-to for this one yet.</p>
  return (
    <div className="type-body flex flex-col gap-2">
      {howTo.muscles.length > 0 && <p className="type-caption text-muted-foreground">Works: {howTo.muscles.join(', ')}</p>}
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

export function SwapList({ e, onSwapped }: { e: PlanExercise; onSwapped: () => Promise<unknown> }) {
  const url = `/api/gym/swaps/${e.slot}`
  const [data, setData] = useState<Swaps | null>(null)
  const [error, setError] = useState('')
  const tap = useRef(0)
  const saved = useRef<string | null>(null) // what the server has

  useEffect(() => {
    idle()
      .then(() => api<Swaps>(url))
      .then((d) => { saved.current = d.current; setData(d) }, (err: Error) => setError(err.message))
  }, [url])

  // The label moves on the tap; saves go out in tap order and only the last one reloads or rolls back.
  function pick(exerciseId: string | null) {
    const n = ++tap.current
    const show = (current: string | null) => setData((d) => d && { ...d, current })
    show(exerciseId)
    setError('')
    queued(async () => {
      await api(url, { method: 'PUT', body: { exerciseId } })
      saved.current = exerciseId
    }).then(
      () => { if (n === tap.current) onSwapped() },
      (err: Error) => {
        if (n !== tap.current) return
        show(saved.current)
        setError(err.message)
        onSwapped()
      },
    )
  }

  const row = (o: Option, id: string | null, label: string, on: boolean) => (
    <button key={o.exerciseId} type="button" disabled={on} onClick={() => pick(id)} className="press flex min-h-14 items-center gap-3 rounded-lg p-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 enabled:hover:bg-muted">
      <Thumb src={o.image} />
      <span className="min-w-0 flex-1">
        <span className="type-label block">{o.name}</span>
        {o.equipment && <span className="type-caption block text-muted-foreground">{o.equipment}</span>}
      </span>
      <span className={cn('type-caption', on ? 'text-primary' : 'text-muted-foreground')}>{label}</span>
    </button>
  )

  return (
    <More title="Swap this move">
      <Alert>{error}</Alert>
      {!data && !error && (
        <Loading>
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </Loading>
      )}
      {data && (
        <div className="enter flex flex-col gap-1">
          {row(data.default, null, data.current === null ? 'In use' : 'Use default', data.current === null)}
          {data.candidates.map((o) => row(o, o.exerciseId, data.current === o.exerciseId ? 'In use' : 'Use', data.current === o.exerciseId))}
        </div>
      )}
    </More>
  )
}
