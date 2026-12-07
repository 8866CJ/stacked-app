import { useState } from 'react'
import { ChartLine, Dumbbell, House, LogOut, Utensils, Wallet, type LucideIcon } from 'lucide-react'
import { authClient } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import Login from './Login'
import HomeTab, { greeting } from './home/HomeTab'
import FoodTab from './food/FoodTab'
import GymTab from './gym/GymTab'
import MoneyTab from './money/MoneyTab'
import ProgressTab from './progress/ProgressTab'

const tabs: { id: string; label: string; icon: LucideIcon; blurb: string }[] = [
  { id: 'home', label: 'Home', icon: House, blurb: '' },
  { id: 'money', label: 'Money', icon: Wallet, blurb: 'Income, spending and your weekly budget.' },
  { id: 'food', label: 'Food', icon: Utensils, blurb: 'Meal plans, cost per meal and macros.' },
  { id: 'gym', label: 'Gym', icon: Dumbbell, blurb: 'Your program, workout log and PRs.' },
  { id: 'progress', label: 'Progress', icon: ChartLine, blurb: 'Weight log and trends.' },
]

export default function App() {
  const { data: session, isPending } = authClient.useSession()
  const [tab, setTab] = useState(() => tabs.find((t) => t.id === localStorage.getItem('stacked.tab')) ?? tabs[0])
  const open = (id: string) => {
    localStorage.setItem('stacked.tab', id)
    setTab(tabs.find((t) => t.id === id) ?? tabs[0])
  }

  if (isPending) return null
  if (!session) return <Login />

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      <header className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
        <h1 className="text-2xl font-bold tracking-tight">{tab.id === 'home' ? greeting(session.user.name) : tab.label}</h1>
        <Button variant="ghost" size="icon" aria-label="Log out" onClick={() => authClient.signOut()}>
          <LogOut />
        </Button>
      </header>

      <main className="flex-1 px-5 pb-28">
        {tab.id === 'home' ? (
          <HomeTab onOpen={open} />
        ) : tab.id === 'money' ? (
          <MoneyTab />
        ) : tab.id === 'food' ? (
          <FoodTab />
        ) : tab.id === 'gym' ? (
          <GymTab />
        ) : tab.id === 'progress' ? (
          <ProgressTab />
        ) : (
          <>
            <p className="text-muted-foreground">{tab.blurb}</p>
            <p className="mt-6 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Coming soon.
            </p>
          </>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {tabs.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => open(t.id)}
                aria-current={t.id === tab.id ? 'page' : undefined}
                className={cn(
                  'flex w-full flex-col items-center gap-1 py-3 text-[11px]',
                  t.id === tab.id ? 'text-foreground' : 'text-muted-foreground',
                )}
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
