import { useEffect, useRef, type ReactNode } from 'react'
import { Check, Minus, Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

/** iOS-style segmented switch. */
export function Segmented<T extends string | number>({ options, value, onChange, label }: { options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cn('h-11 rounded-lg px-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50', v === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export function Bar({ value, max, label, className }: { value: number; max: number; label: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className={cn('h-2 overflow-hidden rounded-full bg-muted', className)}>
      <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Round tick button for checklists. 44px target, 28px circle. */
export function Tick({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className="grid size-11 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50">
      <span className={cn('grid size-7 place-items-center rounded-full border-2 transition-colors', checked ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50 text-transparent')}>
        <Check className="size-4" strokeWidth={3} />
      </span>
    </button>
  )
}

/** Big minus / number / plus control. The number can also be typed. */
export function Stepper({ label, suffix, value, step, min = 0, onChange, decimal = true }: { label: string; suffix?: string; value: string; step: number; min?: number; onChange: (v: string) => void; decimal?: boolean }) {
  const bump = (d: number) => onChange(String(Math.max(min, Math.round(((Number(value) || 0) + d) * 100) / 100)))
  return (
    <div className="grid gap-1">
      <span className="text-center text-xs text-muted-foreground">{label}{suffix && ` (${suffix})`}</span>
      <div className="flex items-center rounded-xl bg-muted">
        <Button type="button" variant="ghost" className="size-12 shrink-0" aria-label={`Less ${label.toLowerCase()}`} onClick={() => bump(-step)}><Minus /></Button>
        <input inputMode={decimal ? 'decimal' : 'numeric'} aria-label={suffix ? `${label} in ${suffix}` : label} value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} className="h-12 w-full min-w-0 rounded-md bg-transparent text-center text-2xl font-semibold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
        <Button type="button" variant="ghost" className="size-12 shrink-0" aria-label={`More ${label.toLowerCase()}`} onClick={() => bump(step)}><Plus /></Button>
      </div>
    </div>
  )
}

/** Bottom sheet. Render it only while open: {open && <Sheet …/>}. Focus trap and Esc come from <dialog>. */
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
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => e.target === ref.current && onClose()} className="sheet rounded-t-3xl bg-background text-foreground">
      <div className="grid gap-4 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          <Button variant="ghost" className="-mr-2 size-11" aria-label="Close" onClick={onClose}><X /></Button>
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
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <Plus className="size-5 text-muted-foreground transition-transform group-open:rotate-45" />
      </summary>
      <div className="grid grid-cols-1 gap-3 px-4 pb-4">{children}</div>
    </details>
  )
}

export const Alert = ({ children }: { children?: ReactNode }) => (children ? <p role="alert" className="text-sm text-destructive">{children}</p> : null)
