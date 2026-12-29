import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Minus, Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

/** Segmented switch with a sliding thumb. Give it the new value straight away from local state, never after a save. */
export function Segmented<T extends string | number>({ options, value, onChange, label }: { options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; label: string }) {
  const at = options.findIndex(([v]) => v === value)
  return (
    <div role="group" aria-label={label} className="relative grid rounded-xl bg-muted p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {at >= 0 && (
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 rounded-lg bg-card shadow-sm transition-transform duration-200 ease-(--ease-snap)"
          style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${at * 100}%)` }}
        />
      )}
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => v !== value && onChange(v)}
          className={cn('type-label relative h-11 rounded-lg px-1 outline-none transition-[color,transform] duration-150 active:scale-95 focus-visible:ring-3 focus-visible:ring-ring/50', v === value ? 'text-foreground' : 'text-muted-foreground')}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

/** Progress. `celebrate` glows once when the bar fills while on screen. */
export function Bar({ value, max, label, className, celebrate }: { value: number; max: number; label: string; className?: string; celebrate?: boolean }) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  const full = useJustBecame(share >= 1) && celebrate
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} className={cn('h-2 rounded-full bg-muted', full && 'animate-[glow_0.9s_ease-out]', className)}>
      <div className="h-full overflow-hidden rounded-full">
        <div className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-500 ease-(--ease-snap)" style={{ transform: `translateX(${(share - 1) * 100}%)` }} />
      </div>
    </div>
  )
}

/** Round tick for checklists, 44px target. Pops when ticked. */
export function Tick({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const popped = useJustBecame(checked)
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className="grid size-11 shrink-0 place-items-center rounded-full outline-none transition-transform duration-100 active:scale-85 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50">
      <span className={cn('grid size-7 place-items-center rounded-full border-2 transition-colors duration-150', checked ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50 text-transparent', popped && 'pop')}>
        <Check className="size-4" strokeWidth={3} />
      </span>
    </button>
  )
}

/** True from the moment `on` flips to true while mounted (not on first render), so arriving on a screen never replays an animation. */
export function useJustBecame(on: boolean) {
  const [state, setState] = useState({ on, just: false })
  if (state.on !== on) setState({ on, just: on })
  return state.just
}

/** Keeps the last value for a moment after it goes null, so it can animate out. */
export function useLinger<T>(value: T | null, ms = 240) {
  const [item, setItem] = useState(value)
  if (value && value !== item) setItem(value)
  useEffect(() => {
    if (value) return
    const t = setTimeout(() => setItem(null), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return { item, leaving: !value && !!item }
}

/** A number that counts to its new value instead of jumping. First render shows the value at once. */
export function Num({ value, format = (n) => Math.round(n).toLocaleString('en-US') }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = from.current, t0 = performance.now()
    if (start === value) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value
      setShown(value)
      return
    }
    let id = requestAnimationFrame(function step(t) {
      const p = Math.min(1, (t - t0) / 400), v = start + (value - start) * (1 - (1 - p) ** 3)
      from.current = p === 1 ? value : v
      setShown(from.current)
      if (p < 1) id = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(id)
  }, [value])
  return <span aria-label={format(value)}>{format(shown)}</span>
}

/** Small spray of dots behind an icon, for the few moments worth celebrating. Parent must be `relative`. */
export const Burst = () => (
  <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
    {Array.from({ length: 10 }, (_, i) => (
      <span key={i} className={cn('col-start-1 row-start-1 size-1.5 rounded-full opacity-0', i % 2 ? 'bg-primary' : 'bg-gold')} style={{ '--a': `${i * 36}deg`, animation: 'burst 0.6s ease-out' } as CSSProperties} />
    ))}
  </span>
)

/** Placeholder block. Size it like the thing it stands for: <Skeleton className="h-10 w-32" /> */
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton', className)} />
/** Wrap a screen's skeletons in this: it tells screen readers once and keeps the blocks out of their way. */
export const Loading = ({ children }: { children: ReactNode }) => (
  <div role="status" aria-label="Loading" className="flex flex-col gap-4">{children}</div>
)

/** Big minus / number / plus control. The number can also be typed. */
export function Stepper({ label, suffix, value, step, min = 0, onChange, decimal = true }: { label: string; suffix?: string; value: string; step: number; min?: number; onChange: (v: string) => void; decimal?: boolean }) {
  const bump = (d: number) => onChange(String(Math.max(min, Math.round(((Number(value) || 0) + d) * 100) / 100)))
  return (
    <div className="grid gap-1">
      <span className="type-caption text-center text-muted-foreground">{label}{suffix && ` (${suffix})`}</span>
      <div className="flex items-center rounded-xl bg-muted">
        <Button type="button" variant="ghost" className="size-12 shrink-0" aria-label={`Less ${label.toLowerCase()}`} onClick={() => bump(-step)}><Minus /></Button>
        <input inputMode={decimal ? 'decimal' : 'numeric'} aria-label={suffix ? `${label} in ${suffix}` : label} value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} className="h-12 w-full min-w-0 rounded-md bg-transparent text-center text-2xl font-semibold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
        <Button type="button" variant="ghost" className="size-12 shrink-0" aria-label={`More ${label.toLowerCase()}`} onClick={() => bump(step)}><Plus /></Button>
      </div>
    </div>
  )
}

/** Bottom sheet. Render it only while open: {open && <Sheet …/>}. It slides out, then calls onClose. Focus trap and Esc come from <dialog>. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!, opener = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus() // showModal picks the close button otherwise
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
      d.close()
      opener?.focus()
    }
  }, [])
  const leave = () => {
    const d = ref.current
    if (!d || d.dataset.closing !== undefined) return
    d.dataset.closing = ''
    setTimeout(onClose, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150)
  }
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); leave() }} onClick={(e) => e.target === ref.current && leave()} className="sheet rounded-t-3xl bg-background text-foreground">
      <div className="grid grid-cols-1 gap-4 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="type-title">{title}</h2>
          <Button variant="ghost" className="-mr-2 size-11" aria-label="Close" onClick={leave}><X /></Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

/** Collapsed-by-default section (native <details>). */
export function More({ title, children, open }: { title: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-xl bg-card ring-1 ring-foreground/10">
      <summary className="flex type-label press min-h-14 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <Plus className="size-5 text-muted-foreground transition-transform duration-200 ease-(--ease-snap) group-open:rotate-45" />
      </summary>
      <div className="enter grid grid-cols-1 gap-3 px-4 pb-4">{children}</div>
    </details>
  )
}

export const Alert = ({ children }: { children?: ReactNode }) => (children ? <p role="alert" className="type-label shake text-destructive">{children}</p> : null)
