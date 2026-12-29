import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

// One tap. The caller deletes through undoable(), so the toast can take it back.
export default function DeleteButton({ onDelete, label }: { onDelete: () => void; label: string }) {
  return (
    <Button type="button" variant="ghost" className="size-11 shrink-0" aria-label={label} onClick={onDelete}>
      <Trash2 />
    </Button>
  )
}
