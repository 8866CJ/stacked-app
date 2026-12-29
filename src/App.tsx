import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChartLine, Dumbbell, House, Settings as Gear, Utensils, Wallet, type LucideIcon } from 'lucide-react'
import { authClient } from '@/lib/auth'
import { api, cached, today } from '@/lib/api'
import { flush } from '@/lib/saves'
import UndoToast from './components/UndoToast'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import Login from './Login'
import HomeTab, { greeting } from './home/HomeTab'
import FoodTab from './food/FoodTab'
import type { Meal } from './food/types'
import GymTab from './gym/GymTab'
import MoneyTab from './money/MoneyTab'
import ProgressTab from './progress/ProgressTab'
import Settings from './settings/Settings'
import UnlockPopup from './achievements/UnlockPopup'

const tabs: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Today', icon: House },
  { id: 'food', label: 'Food', icon: Utensils },
  { id: 'gym', label: 'Workout', icon: Dumbbell },
  { id: 'money', label: 'Money', icon: Wallet },
  { id: 'progress', label: 'Weight', icon: ChartLine },
]

// Set while logged in, so the next launch can draw the app's outline before the session answers.
const SIGNED_IN = 'stacked.signedIn'

const idle = () => new Promise<void>((done) => (window.requestIdleCallback ? window.requestIdleCallback(() => done(), { timeout: 2000 }) : setTimeout(done, 300)))

/** Fill the other tabs' caches, one request at a time, so they open with their numbers. Same paths the tabs ask for. */
async function prefetch(stopped: () => boolean) {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
  const get = async <T,>(path: string) => {
    await idle()
    if (stopped()) return null
    return cached<T>(path) ?? api<T>(path).catch(() => null)
  }
  const d = today()
  const place = localStorage.getItem('stacked.place') === 'gym' ? 'gym' : 'home'
  for (const path of [`/api/food/day?date=${d}`, '/api/food/foods', '/api/food/recipes', `/api/gym/state?place=${place}`, '/api/gym/history', '/api/gym/prs']) await get(path)
  const summary = await get<{ weeks: { weekStart: string }[]; weekEnd: string }>(`/api/money/summary?today=${d}`)
  if (summary) await get(`/api/money/transactions?from=${summary.weeks[0].weekStart}&to=${summary.weekEnd}`)
  for (const path of ['/api/money/categories', '/api/money/checkins/last', '/api/progress/weights', '/api/prefs']) await get(path)
}

export default function App() {
  const { data: session, isPending, error } = authClient.useSession()
  // Always opens on Today: that's where the next thing to do is.
  const [tab, setTab] = useState(tabs[0])
  const [switched, setSwitched] = useState(false) // nothing animates on first paint
  const [settings, setSettings] = useState(false)
  const [checked, setChecked] = useState(false)
  const [version, setVersion] = useState(0) // bumped to remount the tab after a units change
  const [meal, setMeal] = useState<Meal | null>(null) // opens Food straight on this meal
  const scrolls = useRef<Record<string, number>>({})
  const scrollTo = useRef(0)

  // The tab bar returns to where you were in a tab; a link from inside a screen starts at the top.
  const open = (id: string, m: Meal | null = null, fromBar = false) => {
    setMeal(m)
    flush() // the next screen should show what's really there
    if (id === tab.id) return window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    scrolls.current[tab.id] = window.scrollY
    scrollTo.current = fromBar ? (scrolls.current[id] ?? 0) : 0
    setSwitched(true)
    setTab(tabs.find((t) => t.id === id) ?? tabs[0])
  }
  useLayoutEffect(() => {
    window.scrollTo(0, scrollTo.current)
  }, [tab])

  const signedIn = !!session
  useEffect(() => {
    if (signedIn) localStorage.setItem(SIGNED_IN, '1')
    else if (!isPending && !error) localStorage.removeItem(SIGNED_IN)
  }, [signedIn, isPending, error])

  useEffect(() => {
    if (!signedIn) return
    let stopped = false
    const t = setTimeout(() => prefetch(() => stopped), 1000) // Today's own requests go first
    return () => {
      stopped = true
      clearTimeout(t)
    }
  }, [signedIn, version])

  // Only until the first answer. Later re-checks must not unmount what's on screen (typed text, a running workout).
  if (!checked && !isPending) setChecked(true)
  const booting = !checked && isPending
  // Nothing for someone who may be logged out; the app's outline for someone who was logged in last time.
  if (booting && !localStorage.getItem(SIGNED_IN)) return null
  if (!booting && !session) return <Login />

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      <header className="flex items-center justify-between gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
        <h1 className="type-title min-w-0 flex-1 truncate">
          {tab.id !== 'home' ? tab.label : session ? greeting(session.user.name) : <Skeleton className="h-8 w-52" />}
        </h1>
        <Button variant="ghost" className="-mr-2 size-11 text-muted-foreground" aria-label="Settings" onClick={() => setSettings(true)}>
          <Gear className="size-5" />
        </Button>
      </header>

      <main key={version} className="flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
        <div key={tab.id} className={switched ? 'enter' : undefined}>
          {tab.id === 'home' ? <HomeTab onOpen={open} /> : tab.id === 'money' ? <MoneyTab /> : tab.id === 'food' ? <FoodTab initialMeal={meal} /> : tab.id === 'gym' ? <GymTab /> : <ProgressTab />}
        </div>
      </main>

      {session && <UnlockPopup />}
      <UndoToast />
      {settings && <Settings onClose={() => setSettings(false)} onUnit={() => setVersion((v) => v + 1)} />}

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {tabs.map((t) => {
            const on = t.id === tab.id
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => open(t.id, null, true)}
                  aria-current={on ? 'page' : undefined}
                  className={cn('press type-caption flex w-full flex-col items-center gap-0.5 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset', on ? 'text-primary' : 'text-muted-foreground')}
                >
                  <span className={cn('grid h-7 w-14 place-items-center rounded-full', on && 'bg-accent', on && switched && 'pop')}>
                    <t.icon className="size-6" />
                  </span>
                  {t.label}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
