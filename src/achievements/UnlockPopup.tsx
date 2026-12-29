import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { X } from 'lucide-react'
import { api } from '@/lib/api'
import { authClient } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Burst, useLinger } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import AchievementsPage from './AchievementsPage'
import Medal from './Medal'
import { iconFor } from './icons'
import { OPEN, load, openAchievements, useData } from './store'
import { toToast, type Toast } from './types'

// Kept outside the component: nothing pops up twice, even if telling the server failed.
const shown = new Set<string>()

/** A sheet is open (it covers everything), someone is typing, or the app is in the background. */
function busyNow() {
  const el = document.activeElement
  const typing = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|range|file|color)$/.test(el.type))
  return typing || document.visibilityState !== 'visible' || !!document.querySelector('dialog[open]')
}

function Popups() {
  const data = useData()
  const [toast, setToast] = useState<Toast | null>(null)
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const from = useRef({ x: 0, y: 0, moved: false })

  useEffect(() => {
    let timer = setTimeout(load, 800)
    const saved = () => {
      clearTimeout(timer)
      timer = setTimeout(() => load(true), 1200)
    }
    window.addEventListener('stacked:saved', saved)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('stacked:saved', saved)
    }
  }, [])

  const waiting = data?.fresh.filter((f) => !shown.has(f.key)) ?? []
  const watching = !!toast || waiting.length > 0

  // While there is something to show: hold it back until the screen is free.
  useEffect(() => {
    if (!watching) return
    const step = () => {
      const now = busyNow()
      setBusy(now)
      // an updater, so running twice can't skip one
      if (!now) setToast((t) => t ?? toToast(data?.fresh.filter((f) => !shown.has(f.key)) ?? []))
    }
    step()
    const every = setInterval(step, 300)
    return () => clearInterval(every)
  }, [watching, data])

  // on screen now: tell the server, once
  useEffect(() => {
    if (!toast || shown.has(toast.keys[0])) return
    toast.keys.forEach((k) => shown.add(k))
    api('/api/achievements/seen', { method: 'POST', body: { keys: toast.keys } }).catch(() => {})
  }, [toast])

  const close = () => {
    setToast(null)
    setDrag(null)
    setFocused(false)
  }
  const [focused, setFocused] = useState(false) // reached by keyboard: stay until they move on
  const held = drag !== null || focused
  useEffect(() => {
    if (!toast || busy || held) return
    const t = setTimeout(close, 4000)
    return () => clearTimeout(t)
  }, [toast, busy, held])

  const down = (e: PointerEvent) => {
    from.current = { x: e.clientX, y: e.clientY, moved: false }
    setDrag({ x: 0, y: 0 })
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const x = e.clientX - from.current.x, y = Math.min(0, e.clientY - from.current.y)
    if (Math.abs(x) > 8 || y < -8) {
      from.current.moved = true
      // keep getting the moves once the finger leaves the toast
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    setDrag({ x, y })
  }
  const up = () => {
    if (drag && (drag.y < -24 || Math.abs(drag.x) > 60)) close()
    else setDrag(null)
  }

  const { item, leaving } = useLinger(busy ? null : toast)

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-50 mx-auto max-w-lg px-3" style={{ '--from': '-6rem' } as CSSProperties}>
      {item && (
        <div key={item.keys[0]} className={leaving ? 'toast-out' : 'toast-in'}>
          <div
            onFocus={(e) => setFocused(e.target.matches(':focus-visible'))}
            onBlur={() => setFocused(false)}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => setDrag(null)}
            style={{ transform: `translate(${drag?.x ?? 0}px, ${drag?.y ?? 0}px)` }}
            className={cn('pointer-events-auto flex touch-none items-center gap-1 rounded-[1.75rem] bg-card p-2 shadow-xl ring-1 ring-foreground/10 select-none', !drag && 'transition-transform duration-300 ease-(--ease-pop)')}
          >
            <button
              type="button"
              onClick={() => {
                if (from.current.moved) return
                close()
                openAchievements()
              }}
              className="press flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl p-1 max-[359px]:gap-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="relative shrink-0">
                <Burst />
                <Medal icon={iconFor(item.kind, item.id)} tier={item.kind === 'badge' ? item.tier : 'p'} className="pop" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="type-label line-clamp-2">{item.title}</span>
                <span className="type-caption line-clamp-2 text-muted-foreground">{item.text}</span>
              </span>
            </button>
            <Button variant="ghost" className="size-11 shrink-0 text-muted-foreground" aria-label="Dismiss" onPointerDown={(e) => e.stopPropagation()} onClick={close}>
              <X />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Mount once. Pops up what was just unlocked, and shows the page when openAchievements() is called. No pop-ups when logged out. */
export default function UnlockPopup() {
  const { data: session, isPending } = authClient.useSession()
  const [page, setPage] = useState(false)
  // listening out here: the card can be tapped before the session has answered
  useEffect(() => {
    const open = () => setPage(true)
    window.addEventListener(OPEN, open)
    return () => window.removeEventListener(OPEN, open)
  }, [])
  return (
    <>
      {session && <Popups />}
      {page && (session || isPending) && <AchievementsPage onClose={() => setPage(false)} />}
    </>
  )
}
