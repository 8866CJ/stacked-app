import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { api, money, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { fmtW, type PlanExercise, type Unit, type Workout } from '@/gym/units'
import { change, rollingAvg, type Entry } from '@/progress/trend'
import type { Day } from '@/food/types'

type Summary = { weeklyBudgetCents: number | null; availableCents: number | null }
type Gym = { state: { unit: Unit; active: Workout | null; plan: { template: 'A' | 'B'; exercises: PlanExercise[] } }; doneToday: boolean }
type GoalInfo = { goal: string; suggestion: { deltaCal: number; reason: string } | null }
const GOAL_NAME: Record<string, string> = { lean_bulk: 'Lean bulk', recomp: 'Recomp', maintain: 'Maintain', cut: 'Cut' }
type Data = { money: Summary; food: Day; gym: Gym; weight: { unit: Unit; rows: Entry[] }; goals: GoalInfo }

type Prompt = Event & { prompt: () => Promise<unknown> }
let installPrompt: Prompt | null = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installPrompt = e as Prompt
})

const today = () => new Date().toLocaleDateString('en-CA')
const num = (n: number) => Math.round(n).toLocaleString('en-US')

export function greeting(name?: string) {
  const h = new Date().getHours()
  const g = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  const first = name?.trim().split(/\s+/)[0]
  return first ? `${g}, ${first}` : g
}

function Tile({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <Card className="p-0">
      <button type="button" onClick={onClick} className="grid w-full gap-1 p-4 text-left">
        <span className="text-sm text-muted-foreground">{title}</span>
        {children}
      </button>
    </Card>
  )
}

function InstallHint() {
  const [hidden, setHidden] = useState(
    () => !!localStorage.getItem('stacked.installHintDismissed') || matchMedia('(display-mode: standalone)').matches || !!(navigator as unknown as { standalone?: boolean }).standalone,
  )
  if (hidden) return null
  return (
    <Card className="flex-row items-start gap-2 p-4">
      <div className="flex-1 text-sm">
        <p className="font-medium">Install Stacked</p>
        <p className="text-muted-foreground">On iPhone, open in Safari, tap Share, then Add to Home Screen.</p>
        {installPrompt && <Button className="mt-2 h-11" onClick={() => installPrompt?.prompt()}>Install app</Button>}
      </div>
      <Button variant="ghost" size="icon" className="size-11" aria-label="Dismiss" onClick={() => { localStorage.setItem('stacked.installHintDismissed', '1'); setHidden(true) }}>
        <X />
      </Button>
    </Card>
  )
}

export default function HomeTab({ onOpen }: { onOpen: (id: string) => void }) {
  const [res, setRes] = useState<{ [K in keyof Data]?: Data[K] | null } | null>(null)

  const load = useCallback(() => {
    const d = today()
    Promise.allSettled([
      api<Summary>(`/api/money/summary?today=${d}`),
      api<Day>(`/api/food/day?date=${d}`),
      Promise.all([api<Gym['state']>('/api/gym/state'), api<Workout[]>('/api/gym/history')]),
      api<GoalInfo>(`/api/goals?today=${d}`),
      Promise.all([api<(Entry & { id: number })[]>('/api/progress/weights'), api<{ unit: Unit }>('/api/prefs')]),
    ]).then(([m, f, g, gl, w]) =>
      setRes({
        money: m.status === 'fulfilled' ? m.value : null,
        food: f.status === 'fulfilled' ? f.value : null,
        gym: g.status === 'fulfilled' ? { state: g.value[0], doneToday: g.value[1][0]?.date === d } : null,
        goals: gl.status === 'fulfilled' ? gl.value : null,
        weight: w.status === 'fulfilled' ? { rows: w.value[0], unit: w.value[1].unit } : null,
      }),
    )
  }, [])
  useEffect(load, [load])
  useRefreshOnFocus(load)

  async function goalAction(path: 'adjust' | 'dismiss', deltaCal?: number) {
    try {
      await api(`/api/goals/${path}`, { method: 'POST', body: { today: today(), deltaCal } })
    } catch {
      /* card stays; user can retry */
    }
    load()
  }

  const bad = <p className="text-sm text-muted-foreground">Couldn't load</p>
  const loading = <p className="text-sm text-muted-foreground">Loading…</p>
  const big = 'text-2xl font-bold'

  let moneyBody = loading
  let foodBody = loading
  let gymBody = loading
  let weightBody = loading
  if (res) {
    const m = res.money
    moneyBody = !m ? bad : m.availableCents === null ? <p className="font-medium">Set a weekly budget</p> : (
      <p><span className={cn(big, m.availableCents < 0 && 'text-destructive')}>{money(m.availableCents)}</span> <span className="text-sm text-muted-foreground">this week</span></p>
    )

    const f = res.food
    foodBody = !f ? bad : f.items.length === 0 ? <p className="font-medium">Nothing planned today — plan your meals</p> : (
      <>
        <p><span className={big}>{num(f.totals.protein)} / {num(f.targets.protein)} g</span> <span className="text-sm text-muted-foreground">protein</span></p>
        <div className="h-2 rounded-full bg-muted">
          <div className="h-2 rounded-full bg-primary" style={{ width: `${f.targets.protein > 0 ? Math.min(100, (f.totals.protein / f.targets.protein) * 100) : 0}%` }} />
        </div>
        <p className="text-sm text-muted-foreground">{num(f.totals.cal)} / {num(f.targets.cal)} calories{res.goals && ` · ${GOAL_NAME[res.goals.goal]}`}</p>
      </>
    )

    const g = res.gym
    if (!g) gymBody = bad
    else if (g.state.active) gymBody = <p className="font-medium">Workout {g.state.active.template} in progress — {g.state.active.sets.length} sets logged</p>
    else if (g.doneToday) gymBody = <p className="font-medium">Done today ✓</p>
    else {
      const { unit, plan } = g.state
      gymBody = (
        <>
          <p className="font-medium">Next: Workout {plan.template}</p>
          {plan.exercises.slice(0, 2).map((e) => (
            <p key={e.key} className="text-sm text-muted-foreground">{e.name} {e.targetKg === null ? '· pick starting weights' : `· ${fmtW(e.targetKg, unit)}`}</p>
          ))}
        </>
      )
    }

    const w = res.weight
    if (!w) weightBody = bad
    else if (w.rows.length === 0) weightBody = <p className="font-medium">Log your weight</p>
    else {
      const avg = rollingAvg(w.rows)
      const c = change(avg, 30, today())
      const d = c === null ? null : Math.round((w.unit === 'lb' ? c * 2.20462 : c) * 10) / 10
      weightBody = (
        <>
          <p><span className={big}>{fmtW(avg[avg.length - 1].avgKg, w.unit)}</span> <span className="text-sm text-muted-foreground">7-day avg</span></p>
          {d !== null && <p className="text-sm text-muted-foreground">30-day change {d > 0 ? '+' : ''}{d} {w.unit}</p>}
        </>
      )
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <InstallHint />
      {res?.goals?.suggestion && (
        <Card className="gap-2 p-4">
          <p className="font-medium">Weekly calorie check-in</p>
          <p className="text-sm text-muted-foreground">{res.goals.suggestion.reason}</p>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" onClick={() => goalAction('adjust', res.goals!.suggestion!.deltaCal)}>Apply ({res.goals.suggestion.deltaCal > 0 ? '+' : ''}{res.goals.suggestion.deltaCal} cal)</Button>
            <Button variant="outline" className="h-11" onClick={() => goalAction('dismiss')}>Not now</Button>
          </div>
        </Card>
      )}
      <Tile title="Money" onClick={() => onOpen('money')}>{moneyBody}</Tile>
      <Tile title="Food today" onClick={() => onOpen('food')}>{foodBody}</Tile>
      <Tile title="Gym" onClick={() => onOpen('gym')}>{gymBody}</Tile>
      <Tile title="Weight" onClick={() => onOpen('progress')}>{weightBody}</Tile>
    </div>
  )
}
