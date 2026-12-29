import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

export default function RestTimer({ end, total, onExtend, onClose }: { end: number; total: number; onExtend: () => void; onClose: () => void }) {
  const [now, setNow] = useState(Date.now)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [])

  const done = now >= end
  useEffect(() => {
    if (!done) return
    navigator.vibrate?.(300)
    const t = setTimeout(() => close.current(), 5000)
    return () => clearTimeout(t)
  }, [done, end])

  const left = Math.min(total, Math.ceil((end - now) / 1000)) // `now` can lag a tick behind a new rest
  return (
    <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 px-3">
      <div className="enter mx-auto max-w-lg overflow-hidden rounded-2xl bg-card shadow-lg ring-1 ring-foreground/10" role="timer">
        <div className="h-1 bg-muted">
          <div className="h-full origin-left bg-primary transition-transform duration-200 ease-linear" style={{ transform: `scaleX(${Math.min(1, Math.max(0, (end - now) / (total * 1000)))})` }} />
        </div>
        <div className="flex items-center gap-2 p-2 pl-4">
          <p className="type-title flex-1 tabular-nums">
            {done ? 'Rest done' : `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
          </p>
          <Button variant="outline" className="h-11" onClick={onExtend}>+30s</Button>
          <Button variant="ghost" className="h-11" onClick={onClose}>Skip</Button>
        </div>
      </div>
    </div>
  )
}
