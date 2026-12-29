import { Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
// The same progression rule the server uses. The refreshed plan can't say what goes up: at the gym it is already the other template.
import { EXERCISES, HOME_EXERCISES, nextTargetKg } from '../../worker/program.ts'
import { bestPrs, fmtW, prText, type PlanExercise, type Records, type Unit, type Workout } from './units'

/** This week's three workout dots. `popNew` pops the newest one. */
export function WeekDots({ week, popNew }: { week: number; popNew?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {[0, 1, 2].map((i) => (
        <span key={i} aria-hidden className={cn('size-3 rounded-full', i < week ? 'bg-primary' : 'bg-muted', popNew && i === week - 1 && 'pop [animation-delay:300ms] [animation-fill-mode:backwards]')} />
      ))}
      <span className="type-caption ml-1 text-muted-foreground tabular-nums">{week} of 3 this week</span>
    </div>
  )
}

export type Finished = { workout: Workout; exercises: PlanExercise[]; records: Records; unit: Unit; week: number; newDay: boolean }

export default function Summary({ workout, exercises, records, unit, week, newDay, onClose }: Finished & { onClose: () => void }) {
  const done = exercises.flatMap((e) => {
    const sets = workout.sets.filter((s) => s.exercise === e.key)
    return sets.length ? [{ e, sets }] : []
  })
  const prs = done.flatMap(({ e }) => (bestPrs(records, e.key)?.list ?? []).slice(0, 1).map((p) => prText(p, e.name, unit)))
  const up = done.flatMap(({ e, sets }) => {
    const rule = [...EXERCISES, ...HOME_EXERCISES].find((x) => x.slot === e.slot)
    if (!rule) return []
    const weights = sets.map((s) => s.weightKg)
    const next = nextTargetKg([{ weightKg: Math.min(...weights), sets }], { ...rule, sets: e.sets, reps: e.reps }, unit)
    const lifted = Math.max(...weights)
    return next !== null && next > lifted + 0.01 ? [{ name: e.name, lifted, next }] : []
  })
  const count = workout.sets.length

  return (
    <Sheet title="Workout done" onClose={onClose}>
      <div className="grid gap-6">
        <div className="grid gap-2">
          <p>
            <span className="type-display">{count}</span> <span className="text-muted-foreground">{count === 1 ? 'set' : 'sets'} done</span>
          </p>
          <WeekDots week={week} popNew={newDay} />
        </div>
        {prs.length > 0 && (
          <div className="grid gap-2">
            <h3 className="type-heading">New records</h3>
            {prs.map((line) => (
              <p key={line} className="type-label flex items-center gap-2 tabular-nums">
                <Trophy className="pop size-5 shrink-0 text-gold" />
                {line}
              </p>
            ))}
          </div>
        )}
        {up.length > 0 && (
          <div className="grid gap-2">
            <h3 className="type-heading">Heavier next time</h3>
            {up.map((u) => (
              <p key={u.name} className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="type-label">{u.name}</span>
                <span className="type-caption text-muted-foreground tabular-nums">{fmtW(u.lifted, unit)} to {fmtW(u.next, unit)}</span>
              </p>
            ))}
          </div>
        )}
        {/* Closing through the sheet's own button keeps its slide-out. */}
        <Button className="h-14 w-full" onClick={(e) => e.currentTarget.closest('dialog')?.querySelector<HTMLButtonElement>('[aria-label="Close"]')?.click()}>
          Done
        </Button>
      </div>
    </Sheet>
  )
}
