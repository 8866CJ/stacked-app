import { ChevronRight } from 'lucide-react'
import { Bar, Loading, Skeleton } from '@/components/ui/kit'
import { useAchievements } from './store'
import { progressText, streakText } from './types'

const box = 'grid w-full gap-2 rounded-xl bg-card p-4 text-left ring-1 ring-foreground/10'

/** Today's one-tap summary: level, streak, closest badge. Shows nothing if it can't load. */
export default function AchievementsCard({ onOpen }: { onOpen: () => void }) {
  const { data, error } = useAchievements()

  if (!data) {
    if (error) return null
    return (
      <Loading>
        <div className={box}>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-2" />
          <Skeleton className="h-[1.125rem] w-44" />
          <Skeleton className="h-[1.125rem] w-52" />
        </div>
      </Loading>
    )
  }

  const { level, streak } = data
  const next = data.badges.find((b) => b.id === data.next)
  return (
    <button type="button" onClick={onOpen} className={`${box} press outline-none focus-visible:ring-3 focus-visible:ring-ring/50`}>
      <span className="flex items-center justify-between gap-2">
        <span className="type-label min-w-0 truncate">
          <span className="sr-only">Achievements. </span>
          Level {level.n}, {level.name}
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      </span>
      <Bar label="XP to the next level" value={level.into} max={level.need} />
      <span className="type-caption truncate text-muted-foreground tabular-nums">{streakText(streak)}</span>
      {next && (
        <span className="type-caption flex gap-1 text-muted-foreground tabular-nums">
          <span className="min-w-0 truncate">Next: {next.name},</span>
          <span className="shrink-0">{progressText(next)}</span>
        </span>
      )}
    </button>
  )
}
