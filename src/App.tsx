import { useState } from 'react'
import { ChartLine, Dumbbell, House, Settings as Gear, Utensils, Wallet, type LucideIcon } from 'lucide-react'
import { authClient } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import Login from './Login'
import HomeTab, { greeting } from './home/HomeTab'
import FoodTab from './food/FoodTab'
import type { Meal } from './food/types'
import GymTab from './gym/GymTab'
import MoneyTab from './money/MoneyTab'
import ProgressTab from './progress/ProgressTab'
import Settings from './settings/Settings'

const tabs: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Today', icon: House },
  { id: 'food', label: 'Food', icon: Utensils },
  { id: 'gym', label: 'Workout', icon: Dumbbell },
  { id: 'money', label: 'Money', icon: Wallet },
  { id: 'progress', label: 'Weight', icon: ChartLine },
]

export default function App() {
  const { data: session, isPending } = authClient.useSession()
  // Always opens on Today: that's where the next thing to do is.
  const [tab, setTab] = useState(tabs[0])
  const [settings, setSettings] = useState(false)
  const [checked, setChecked] = useState(false)
  const [version, setVersion] = useState(0) // bumped to remount the tab after a units change
  const [meal, setMeal] = useState<Meal | null>(null) // opens Food straight on this meal
  const open = (id: string, m: Meal | null = null) => {
    setMeal(m)
    setTab(tabs.find((t) => t.id === id) ?? tabs[0])
    window.scrollTo(0, 0)
  }

  // Blank only until the first answer. Later re-checks must not unmount what's on screen (typed text, a running workout).
  if (!checked && !isPending) setChecked(true)
  if (!checked && isPending) return null
  if (!session) return <Login />

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      <header className="flex items-center justify-between gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
        <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight">{tab.id === 'home' ? greeting(session.user.name) : tab.label}</h1>
        <Button variant="ghost" className="-mr-2 size-11 text-muted-foreground" aria-label="Settings" onClick={() => setSettings(true)}>
          <Gear className="size-5" />
        </Button>
      </header>

      <main key={version} className="flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
        {tab.id === 'home' ? <HomeTab onOpen={open} /> : tab.id === 'money' ? <MoneyTab /> : tab.id === 'food' ? <FoodTab initialMeal={meal} /> : tab.id === 'gym' ? <GymTab /> : <ProgressTab />}
      </main>

      {settings && <Settings onClose={() => setSettings(false)} onUnit={() => setVersion((v) => v + 1)} />}

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {tabs.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => open(t.id)}
                aria-current={t.id === tab.id ? 'page' : undefined}
                className={cn('flex w-full flex-col items-center gap-1 py-2.5 text-[11px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset', t.id === tab.id ? 'text-primary' : 'text-muted-foreground')}
              >
                <t.icon className="size-6" />
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
