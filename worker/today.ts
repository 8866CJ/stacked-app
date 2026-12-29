import { Hono } from 'hono'
import { requireUser } from './auth.ts'
import { getDay, seedFoods } from './food.ts'
import { summary } from './money.ts'
import { WEEKLY_GOAL, workoutStatus } from './program.ts'
import { RECIPES, THAW, type MealName } from './recipes.ts'

const ORDER: MealName[] = ['breakfast', 'lunch', 'snack', 'dinner', 'late']
// minutes after midnight when each meal's window starts: 0:00, 10:30, 14:30, 17:00, 20:00
const STARTS = [0, 630, 870, 1020, 1200]

/** First uneaten meal at or after the current window (never back to a skipped one). minutes null = first uneaten. */
export function nextMeal(meals: { meal: MealName; eaten: boolean }[], minutes: number | null): MealName | null {
  const from = minutes === null ? 0 : STARTS.findLastIndex((s) => s <= minutes)
  return ORDER.slice(from).find((m) => meals.some((x) => x.meal === m && !x.eaten)) ?? null
}

/** Date and minutes after midnight in CJ's time zone (the Worker runs in UTC). */
export function nyNow(at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(at).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) }
}

const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10)

export async function getToday(db: D1Database, u: string, date: string) {
  await seedFoods(db, u)
  const [day, tomorrow, money, open, done, weight, prefs] = await Promise.all([
    getDay(db, u, date),
    getDay(db, u, shift(date, 1)),
    summary(db, u, date),
    db.prepare('select 1 from workouts where user_id = ? and finished = 0').bind(u).first(),
    db.prepare('select date from workouts where user_id = ? and finished = 1 and date >= ?').bind(u, shift(date, -7)).all<{ date: string }>(),
    db.prepare('select date, weight_kg as kg from weights where user_id = ? order by date desc limit 1').bind(u).first<{ date: string; kg: number }>(),
    db.prepare('select unit from prefs where user_id = ?').bind(u).first<{ unit: 'lb' | 'kg' }>(),
  ])
  const now = nyNow()
  const workout = workoutStatus(done.results.map((r) => r.date), date)
  const thaw = tomorrow.items.find((i) => i.recipe && THAW.includes(i.recipe))?.recipe
  return {
    money: { availableCents: money.availableCents, weeklyBudgetCents: money.weeklyBudgetCents },
    food: {
      meals: day.meals,
      next: nextMeal(day.meals, date === now.date ? now.minutes : null),
      eaten: day.eaten,
      targets: day.targets,
      thaw: RECIPES.find((r) => r.id === thaw)?.name ?? null,
    },
    workout: { status: open ? ('active' as const) : workout.status, doneThisWeek: workout.doneThisWeek, goal: WEEKLY_GOAL },
    weight: { loggedToday: weight?.date === date, lastKg: weight?.kg ?? null },
    unit: prefs?.unit ?? 'lb',
  }
}

const today = new Hono<{ Bindings: Env; Variables: { userId: string } }>()
today.use('*', requireUser)

today.get('/', async (c) => {
  const d = c.req.query('date') ?? ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || shift(d, 0) !== d) return c.json({ error: 'date must be a real date like 2026-12-07.' }, 400)
  return c.json(await getToday(c.env.DB, c.get('userId'), d))
})

export default today
