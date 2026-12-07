import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

// First tap arms for 3s, second tap deletes.
export default function DeleteButton({ onDelete, label }: { onDelete: () => void; label: string }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])

  return armed ? (
    <Button variant="destructive" className="h-11 px-3" onClick={onDelete}>
      Tap again to delete
    </Button>
  ) : (
    <Button variant="ghost" className="size-11" aria-label={label} onClick={() => setArmed(true)}>
      <Trash2 />
    </Button>
  )
}
