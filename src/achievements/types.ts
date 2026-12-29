// The answer of GET /api/achievements, and the little bits of logic the screens share. No imports, so the check runs in plain node.
export type Group = 'workout' | 'food' | 'money' | 'weight' | 'all'
export type Badge = { id: string; group: Group; name: string; how: string; unit: string; value: number; goals: [number, number, number]; tier: 0 | 1 | 2 | 3; dates: (string | null)[] }
export type Challenge = { id: string; group: Group; title: string; done: number; goal: number; complete: boolean; xp: number }
export type Fresh = { key: string; kind: 'badge' | 'challenge' | 'level'; id: string; tier: number; name: string; text: string; xp: number }
export type Achievements = {
  level: { n: number; name: string; xp: number; into: number; need: number }
  streak: { weeks: number; best: number; done: number; goal: 3; freeWeek: boolean }
  challenges: Challenge[]
  daysLeft: number
  badges: Badge[]
  next: string | null
  fresh: Fresh[]
}

export const TIERS = ['Bronze', 'Silver', 'Gold'] as const

export const num = (n: number) => Math.floor(n).toLocaleString('en-US')

/** The goal being worked on; gold's once everything is earned. */
export const goalOf = (b: Badge) => b.goals[Math.min(b.tier, 2)]
export const progressText = (b: Badge) => (b.tier === 3 ? 'Complete' : `${num(Math.min(b.value, goalOf(b)))} of ${num(goalOf(b))}`)

/** Closest to its next tier first, finished badges last. */
export const closestFirst = (badges: Badge[]) => {
  const near = (b: Badge) => (b.tier === 3 ? -1 : b.value / goalOf(b))
  return [...badges].sort((a, b) => near(b) - near(a))
}

export const streakText = (s: Achievements['streak']) => (s.weeks > 0 ? `${s.weeks} week streak` : `Start a streak: ${Math.min(s.done, s.goal)} of ${s.goal} this week`)

export type Toast = { keys: string[]; id: string; kind: Fresh['kind'] | 'many'; tier: number; title: string; text: string }

/** What to pop up next: one at a time, or a single summary when more than 3 are waiting. */
export function toToast(waiting: Fresh[]): Toast | null {
  const first = waiting[0]
  if (!first) return null
  if (waiting.length > 3) {
    const xp = waiting.reduce((sum, f) => sum + f.xp, 0)
    return {
      keys: waiting.map((f) => f.key),
      id: '',
      kind: 'many',
      tier: 0,
      title: `You earned ${waiting.length} ${waiting.every((f) => f.kind === 'badge') ? 'badges' : 'achievements'}`,
      text: `${xp > 0 ? `+${num(xp)} XP. ` : ''}Tap to see them.`,
    }
  }
  return { keys: [first.key], id: first.id, kind: first.kind, tier: first.tier, title: first.name, text: `${first.text}${first.xp > 0 ? ` +${num(first.xp)} XP` : ''}` }
}
