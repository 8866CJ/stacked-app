import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

export default function RestTimer({ end, onExtend, onClose }: { end: number; onExtend: () => void; onClose: () => void }) {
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

  const left = Math.ceil((end - now) / 1000)
  return (
    <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 px-3">
      <div className="mx-auto flex max-w-lg items-center gap-2 rounded-xl border bg-card p-2 pl-4 shadow-lg" role="timer">
        <p className="flex-1 text-2xl font-bold tabular-nums">
          {done ? 'Rest done — next set' : `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
        </p>
        <Button variant="outline" className="h-11" onClick={onExtend}>+30s</Button>
        <Button variant="ghost" className="h-11" onClick={onClose}>Skip</Button>
      </div>
    </div>
  )
}
