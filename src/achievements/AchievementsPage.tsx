import { Fragment, useState } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, Bar, Loading, Sheet, Skeleton } from '@/components/ui/kit'
import { cn } from '@/lib/utils'
import { WeekDots } from '@/gym/Summary'
import Medal from './Medal'
import { iconFor } from './icons'
import { retry, useAchievements } from './store'
import { TIERS, closestFirst, num, progressText, streakText, type Achievements, type Badge, type Group } from './types'

const GROUPS: [Group, string][] = [['workout', 'Workout'], ['food', 'Food'], ['money', 'Money'], ['weight', 'Weigh-ins'], ['all', 'Challenges']]

function earnedOn(date: string) {
  const d = new Date(date.length === 10 ? `${date}T00:00:00` : date)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

function Details({ badge }: { badge: Badge }) {
  return (
    <div id={`badge-${badge.id}`} className="enter col-span-full grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <p>{badge.how}</p>
      <ul className="grid gap-2">
        {TIERS.map((tier, i) => {
          const got = badge.tier > i, date = badge.dates[i]
          return (
            <li key={tier} className="flex items-center gap-3">
              <Medal icon={iconFor('badge', badge.id)} tier={got ? i + 1 : 0} className="size-9" />
              <span className="min-w-0 flex-1">
                <span className="type-label block">{tier}</span>
                <span className="type-caption block text-muted-foreground tabular-nums">
                  {num(badge.goals[i])} {badge.goals[i] === 1 ? badge.unit.replace(/s$/, '') : badge.unit}
                </span>
              </span>
              <span className="type-caption shrink-0 text-muted-foreground tabular-nums">
                {got ? (date ? earnedOn(date) : 'Earned') : `${num(Math.min(badge.value, badge.goals[i]))} of ${num(badge.goals[i])}`}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Content({ data }: { data: Achievements }) {
  const [open, setOpen] = useState<string | null>(null)
  const { level, streak, challenges, daysLeft, badges } = data
  return (
    <div className="grid grid-cols-1 gap-6">
      <section aria-label="Level" className="grid gap-2">
        <div className="flex items-baseline gap-3">
          <p className="flex items-baseline gap-2">
            <span className="text-muted-foreground">Level</span>
            <span className="type-display">{level.n}</span>
          </p>
          <p className="type-heading min-w-0 truncate">{level.name}</p>
        </div>
        <Bar label="XP to the next level" value={level.into} max={level.need} />
        <p className="type-caption text-muted-foreground tabular-nums">
          {num(Math.max(0, level.need - level.into))} XP to level {level.n + 1}. {num(level.xp)} XP so far.
        </p>
      </section>

      <section aria-label="This week's challenges" className="grid gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="type-heading">This week</h3>
          <span className="type-caption text-muted-foreground">{daysLeft <= 1 ? 'Last day' : `${daysLeft} days left`}</span>
        </div>
        {challenges.map((c) => (
          <div key={c.id} className="grid gap-1.5">
            <div className="flex items-start justify-between gap-3">
              <p className="type-label min-w-0">{c.title}</p>
              <span className="type-caption flex shrink-0 items-center gap-1 text-muted-foreground tabular-nums">
                {c.complete ? (
                  <>
                    <Check aria-hidden className="size-4 text-primary" strokeWidth={3} />
                    Done, +{c.xp} XP
                  </>
                ) : (
                  `${num(Math.min(c.done, c.goal))} of ${num(c.goal)}, ${c.xp} XP`
                )}
              </span>
            </div>
            <Bar label={c.title} value={c.complete ? c.goal : c.done} max={c.goal} />
          </div>
        ))}
      </section>

      <section aria-label="Streak" className="grid gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="type-heading">{streak.weeks > 0 ? streakText(streak) : streak.best > 0 ? 'Start a new streak' : 'Start a streak'}</h3>
          {streak.best > streak.weeks && <span className="type-caption shrink-0 text-muted-foreground">Best: {streak.best} {streak.best === 1 ? 'week' : 'weeks'}</span>}
        </div>
        <WeekDots week={Math.min(streak.done, streak.goal)} />
        <p className="type-caption text-muted-foreground">
          {streak.goal} workouts make a week count, with a rest day between them. One week off a month is free, and {streak.freeWeek ? "this month's is still yours" : "this month's is used"}.
        </p>
      </section>

      {GROUPS.map(([group, title]) => {
        const list = closestFirst(badges.filter((b) => b.group === group))
        if (!list.length) return null
        return (
          <section key={group} aria-label={`${title} badges`} className="grid gap-3">
            <h3 className="type-heading">{title}</h3>
            {/* dense: the tiles after an open badge fill its row, and its details sit underneath */}
            <div className="grid grid-flow-row-dense grid-cols-2 gap-2 min-[360px]:grid-cols-3">
              {list.map((b) => {
                const on = open === b.id
                return (
                  <Fragment key={b.id}>
                    <button
                      type="button"
                      aria-expanded={on}
                      aria-controls={on ? `badge-${b.id}` : undefined}
                      onClick={() => setOpen(on ? null : b.id)}
                      className={cn('press flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-3 text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50', on && 'bg-muted')}
                    >
                      <Medal icon={iconFor('badge', b.id)} tier={b.tier} className="mb-1 size-14" />
                      <span className="type-label wrap-break-word max-w-full">{b.name}</span>
                      <span className="type-caption text-muted-foreground tabular-nums">{progressText(b)}</span>
                      <span className="sr-only">{b.tier ? `${TIERS[b.tier - 1]} earned` : 'Not earned yet'}</span>
                    </button>
                    {on && <Details badge={b} />}
                  </Fragment>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

const PageSkeleton = () => (
  <Loading>
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Skeleton className="h-11 w-48" />
        <Skeleton className="h-2" />
        <Skeleton className="h-[1.125rem] w-44" />
      </div>
      <div className="grid gap-3">
        <Skeleton className="h-6 w-24" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[2.125rem]" />)}
      </div>
      <Skeleton className="h-16" />
      <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
      </div>
    </div>
  </Loading>
)

export default function AchievementsPage({ onClose }: { onClose: () => void }) {
  const { data, error } = useAchievements()
  return (
    <Sheet title="Achievements" onClose={onClose}>
      {/* as tall as a sheet gets, so it doesn't jump when the data lands */}
      <div className="grid min-h-[calc(88dvh-7rem)] grid-cols-1 content-start gap-6">
        {error && (
          <div className="grid justify-items-start gap-2">
            <Alert>Couldn't load your achievements.</Alert>
            <Button variant="outline" className="h-11" onClick={retry}>Try again</Button>
          </div>
        )}
        {data ? <Content data={data} /> : !error && <PageSkeleton />}
      </div>
    </Sheet>
  )
}
