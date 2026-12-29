import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

// First tap arms for 3s, second tap deletes. The armed pill lies over the row, so nothing moves.
export default function DeleteButton({ onDelete, label }: { onDelete: () => void; label: string }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])

  return (
    <span className="relative size-11 shrink-0">
      {armed ? (
        <Button
          type="button"
          variant="destructive"
          className="enter absolute top-0 right-0 z-10 h-11 overflow-hidden bg-destructive px-3 text-background hover:bg-destructive dark:bg-destructive dark:hover:bg-destructive"
          onClick={() => {
            setArmed(false)
            onDelete()
          }}
        >
          Tap again to delete
          {/* Runs out as the 3 seconds do */}
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 origin-left scale-x-0 bg-background/60 transition-transform duration-3000 ease-linear starting:scale-x-100" />
        </Button>
      ) : (
        <Button type="button" variant="ghost" className="size-11" aria-label={label} onClick={() => setArmed(true)}>
          <Trash2 />
        </Button>
      )}
    </span>
  )
}
