import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import { currentUndo, onUndoChange, UNDO_MS } from '@/lib/saves'

/** One toast above the tab bar with an Undo button. Mounted once, for the whole app. */
export default function UndoToast() {
  const offer = useSyncExternalStore(onUndoChange, currentUndo)
  const [paused, setPaused] = useState(false) // reached by keyboard: wait for them
  // An open sheet covers everything outside it, so the toast lives inside the sheet while there is one.
  const [host, setHost] = useState<Element>(document.body)

  useEffect(() => {
    if (!offer) return
    const place = () => setHost(document.querySelector('dialog[open]:not([data-closing])') ?? document.body)
    place()
    const every = setInterval(place, 100)
    return () => {
      clearInterval(every)
      setPaused(false)
    }
  }, [offer])
  useEffect(() => {
    if (!offer || paused) return
    const t = setTimeout(offer.end, UNDO_MS)
    return () => clearTimeout(t)
  }, [offer, paused])

  if (!offer) return null
  return createPortal(
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 px-3">
      <div
        key={offer.text}
        onFocus={(e) => setPaused(e.target.matches(':focus-visible'))}
        onBlur={() => setPaused(false)}
        className="enter pointer-events-auto relative mx-auto flex min-h-14 max-w-md items-center gap-2 overflow-hidden rounded-2xl bg-foreground py-1 pr-1.5 pl-4 text-background shadow-lg"
      >
        <p className="type-label line-clamp-2 min-w-0 flex-1">{offer.text}</p>
        <Button type="button" variant="ghost" className="h-11 shrink-0 px-4 font-semibold text-background underline underline-offset-4 hover:bg-background/15 hover:text-background dark:hover:bg-background/15" onClick={offer.undo}>
          Undo
        </Button>
        {!paused && <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 origin-left animate-[runout_5s_linear_forwards] bg-background/40" />}
      </div>
    </div>,
    host,
  )
}
