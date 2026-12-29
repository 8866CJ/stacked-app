import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Burst, useLinger } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { currentUndo, onUndoChange, UNDO_MS } from '@/lib/saves'

/** One toast above the tab bar with an Undo button. Mounted once, for the whole app. Swipe down to dismiss. */
export default function UndoToast() {
  const offer = useSyncExternalStore(onUndoChange, currentUndo)
  const [back, setBack] = useState(false) // just undone: say so for a moment before it leaves
  const [focused, setFocused] = useState(false) // reached by keyboard: wait for them
  const [drag, setDrag] = useState<number | null>(null)
  const startY = useRef(0)
  const { item, leaving } = useLinger(offer, back ? 1100 : 240)
  // An open sheet covers everything outside it, so the toast lives inside the sheet while there is one.
  const [host, setHost] = useState<Element>(document.body)

  useEffect(() => {
    if (!offer) return
    setBack(false)
    const place = () => setHost(document.querySelector('dialog[open]:not([data-closing])') ?? document.body)
    place()
    const every = setInterval(place, 100)
    return () => {
      clearInterval(every)
      setFocused(false)
      setDrag(null)
    }
  }, [offer])

  const held = focused || drag !== null
  const left = useRef(UNDO_MS)
  useEffect(() => {
    left.current = UNDO_MS
  }, [offer])
  useEffect(() => {
    if (!offer || held) return
    const t0 = Date.now(), t = setTimeout(offer.end, left.current)
    return () => {
      clearTimeout(t)
      left.current -= Date.now() - t0 // holding it pauses the clock
    }
  }, [offer, held])

  if (!item) return null
  const move = (e: PointerEvent) => {
    if (drag === null) return
    const y = e.clientY - startY.current
    if (Math.abs(y) > 6) e.currentTarget.setPointerCapture(e.pointerId)
    setDrag(y > 0 ? y : y / 6) // pulls down freely, resists going up
  }
  const drop = () => {
    if (drag !== null && drag > 28) offer?.end()
    setDrag(null)
  }
  return createPortal(
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 px-3" style={{ '--from': '5.5rem' } as CSSProperties}>
      <div className={cn('mx-auto max-w-md', !leaving ? 'toast-in' : back ? 'animate-[toast-out_0.24s_0.85s_cubic-bezier(0.5,0,0.75,0)_forwards]' : 'toast-out')}>
        <div
          onPointerDown={(e) => { startY.current = e.clientY; setDrag(0) }}
          onPointerMove={move}
          onPointerUp={drop}
          onPointerCancel={() => setDrag(null)}
          onFocus={(e) => setFocused(e.target.matches(':focus-visible'))}
          onBlur={() => setFocused(false)}
          style={{ transform: `translateY(${drag ?? 0}px)` }}
          className={cn('pointer-events-auto relative flex min-h-14 touch-none items-center gap-2 overflow-hidden rounded-[1.75rem] bg-foreground py-1 pr-1.5 pl-5 text-background shadow-xl select-none', drag === null && 'transition-transform duration-300 ease-(--ease-pop)')}
        >
          {back ? (
            <p key="back" className="type-label enter flex flex-1 items-center gap-2.5">
              <span className="relative grid size-7 place-items-center">
                <Burst />
                <span className="pop grid size-7 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-4" strokeWidth={3} /></span>
              </span>
              Undone
            </p>
          ) : (
            <>
              {/* a new message slides in without the whole toast starting over */}
              <p key={item.text} className="type-label enter line-clamp-2 min-w-0 flex-1">{item.text}</p>
              <Button
                type="button"
                variant="ghost"
                disabled={leaving}
                className="h-11 shrink-0 rounded-full bg-background/15 px-5 text-background hover:bg-background/25 hover:text-background dark:hover:bg-background/25"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => { setBack(true); item.undo() }}
              >
                Undo
              </Button>
              <span
                key={`${item.text} time`}
                aria-hidden
                className="absolute inset-x-5 bottom-0 h-0.5 origin-left rounded-full bg-background/40"
                style={{ animation: `runout ${UNDO_MS}ms linear forwards`, animationPlayState: held || leaving ? 'paused' : 'running' }}
              />
            </>
          )}
        </div>
      </div>
    </div>,
    host,
  )
}
