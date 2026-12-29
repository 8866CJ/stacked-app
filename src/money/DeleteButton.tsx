import { useEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

// First tap arms for 3s, second tap deletes, and the toast can still take it back. A second tap within half a second is
// ignored: that's an accidental double tap. Armed, it takes its own room in the row, so it never covers the text beside it.
export default function DeleteButton({ onDelete, label }: { onDelete: () => void; label: string }) {
  const [armed, setArmed] = useState(false)
  const armedAt = useRef(0)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])

  return armed ? (
    <Button
      type="button"
      variant="destructive"
      className="enter relative h-11 shrink-0 overflow-hidden bg-destructive px-3 text-background hover:bg-destructive dark:bg-destructive dark:hover:bg-destructive"
      aria-label={`Tap again: ${label.toLowerCase()}`}
      onClick={(e) => {
        if (e.timeStamp - armedAt.current < 500) return
        setArmed(false)
        onDelete()
      }}
    >
      Delete?
      {/* Runs out as the 3 seconds do */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 origin-left scale-x-0 bg-background/60 transition-transform duration-3000 ease-linear starting:scale-x-100" />
    </Button>
  ) : (
    <Button type="button" variant="ghost" className="size-11 shrink-0" aria-label={label} onClick={(e) => { armedAt.current = e.timeStamp; setArmed(true) }}>
      <Trash2 />
    </Button>
  )
}
