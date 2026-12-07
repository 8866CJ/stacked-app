import { Hono } from 'hono'
import { requireUser } from './auth.ts'

export type Goal = 'lean_bulk' | 'recomp' | 'maintain' | 'cut'
export const GOALS: Goal[] = ['lean_bulk', 'recomp', 'maintain', 'cut']
const OFFSET: Record<Goal, number> = { lean_bulk: 250, recomp: 0, maintain: 0, cut: -350 }
const RANGE: Record<Goal, [number, number]> = { lean_bulk: [0.25, 0.5], recomp: [-0.15, 0.15], maintain: [-0.2, 0.2], cut: [-0.5, -0.25] }
const FLOOR = 2200 // growing teen
const LB = 2.20462
const DAY = 86400000
const t = (d: string) => Date.parse(d) // YYYY-MM-DD parses as UTC

export type Targets = { cal: number; protein: number; fat: number; carbs: number }

export function targetsFor(goal: Goal, maintenanceCal: number, weightLb: number): Targets {
  const cal = Math.max(FLOOR, maintenanceCal + OFFSET[goal])
  const protein = Math.round((weightLb * (goal === 'maintain' ? 0.8 : 0.9)) / 5) * 5
  const fat = Math.round((cal * 0.27) / 9)
  const carbs = Math.round((cal - protein * 4 - fat * 9) / 4)
  return { cal, protein, fat, carbs }
}

export const goalRange = (goal: Goal) => RANGE[goal]

/** lb/week from 7-day rolling averages: latest vs the last point on/before today-14. Entries sorted ascending. */
export function weeklyRate(entries: { date: string; weightKg: number }[], today: string): number | null {
  if (entries.filter((e) => t(e.date) <= t(today) && t(e.date) > t(today) - 21 * DAY).length < 8) return null
  const avg = entries.map((e) => {
    const win = entries.filter((x) => t(x.date) <= t(e.date) && t(x.date) >= t(e.date) - 6 * DAY)
    return { date: e.date, kg: win.reduce((s, x) => s + x.weightKg, 0) / win.length }
  })
  const base = avg.filter((a) => t(a.date) <= t(today) - 14 * DAY).at(-1)
  const last = avg.at(-1)
  if (!base || !last || t(last.date) - t(base.date) < 7 * DAY) return null
  return ((last.kg - base.kg) * LB) / ((t(last.date) - t(base.date)) / (7 * DAY))
}

export function suggestAdjust(goal: Goal, rate: number, maintenanceCal?: number): { deltaCal: -100 | 0 | 100; reason: string } {
  const [lo, hi] = RANGE[goal]
  const x = Math.abs(Math.round(rate * 100) / 100)
  const verb = rate >= 0 ? 'Gaining' : 'Losing'
  const want = `${lo}–${hi} lb/week`
  if (rate > hi) {
    if (maintenanceCal !== undefined && maintenanceCal + OFFSET[goal] - 100 < FLOOR) return { deltaCal: 0, reason: `${verb} ${x} lb/week, a bit above your ${want} target, but calories are already at the safe minimum for a growing teen.` }
    return { deltaCal: -100, reason: goal === 'lean_bulk' ? `Gaining ${x} lb/week, faster than your 0.25–0.5 target. Trimming 100 cal helps limit fat gain.` : `${verb} ${x} lb/week, above your ${want} target. Trimming 100 cal gets you back on track.` }
  }
  if (rate < lo) return { deltaCal: 100, reason: `${verb} ${x} lb/week, slower than your ${want} target. Adding 100 cal should help.` }
  return { deltaCal: 0, reason: 'On track. Keep it up.' }
}

// ---- API ----
const goals = new Hono<{ Bindings: Env; Variables: { userId: string } }>()
goals.use('*', requireUser)

class BadInput extends Error {}
const bad = (msg: string): never => {
  throw new BadInput(msg)
}
goals.onError((e, c) => (e instanceof BadInput ? c.json({ error: e.message }, 400) : (console.error(e), c.json({ error: 'Server error.' }, 500))))

const body = (c: { req: { json: () => Promise<unknown> } }) =>
  c.req.json().then((v) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null), () => null).then((v) => v ?? bad('Send a JSON object.'))
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v ? v : bad('today must be a real date like 2026-12-07.'))
const monday = (d: string) => new Date(t(d) - ((new Date(t(d)).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10)

type Row = { goal: Goal; maintenance_cal: number; last_adjust_week: string | null; cal: number; protein: number; fat: number; carbs: number }
const DEFAULT: Row = { goal: 'lean_bulk', maintenance_cal: 2950, last_adjust_week: null, cal: 3200, protein: 170, fat: 90, carbs: 420 }

async function load(env: Env, u: string, today: string) {
  const row = (await env.DB.prepare('select goal, maintenance_cal, last_adjust_week, cal, protein, fat, carbs from nutrition_targets where user_id = ?').bind(u).first<Row>()) ?? DEFAULT
  const { results } = await env.DB.prepare('select date, weight_kg as weightKg from weights where user_id = ? and date <= ? order by date').bind(u, today).all<{ date: string; weightKg: number }>()
  const recent = results.filter((e) => t(e.date) >= t(today) - 6 * DAY)
  const weightLb = results.length ? (recent.length ? recent.reduce((s, e) => s + e.weightKg, 0) / recent.length : results.at(-1)!.weightKg) * LB : null
  const rate = weeklyRate(results, today)
  let suggestion: { deltaCal: number; reason: string } | null = null
  if (rate !== null && row.last_adjust_week !== monday(today)) {
    const s = suggestAdjust(row.goal, rate, row.maintenance_cal)
    if (s.deltaCal !== 0) suggestion = s
  }
  return { row, weightLb, rate, suggestion }
}

async function respond(env: Env, u: string, today: string) {
  const { row, weightLb, rate, suggestion } = await load(env, u, today)
  return { goal: row.goal, maintenanceCal: row.maintenance_cal, targets: { cal: row.cal, protein: row.protein, fat: row.fat, carbs: row.carbs }, weightLb: weightLb === null ? null : Math.round(weightLb * 10) / 10, rateLbPerWeek: rate === null ? null : Math.round(rate * 100) / 100, suggestion }
}

// Recompute targets from goal + maintenance and save (updates the existing row; the Food tab seeds it).
async function save(env: Env, u: string, today: string, goal: Goal, maintenance: number, week: string | null) {
  const { weightLb } = await load(env, u, today)
  const x = targetsFor(goal, maintenance, weightLb ?? 190)
  await env.DB.prepare(`insert into nutrition_targets (user_id, cal, protein, fat, carbs, goal, maintenance_cal, last_adjust_week) values (?, ?, ?, ?, ?, ?, ?, ?)
    on conflict (user_id) do update set cal = excluded.cal, protein = excluded.protein, fat = excluded.fat, carbs = excluded.carbs, goal = excluded.goal, maintenance_cal = excluded.maintenance_cal, last_adjust_week = coalesce(excluded.last_adjust_week, last_adjust_week)`)
    .bind(u, x.cal, x.protein, x.fat, x.carbs, goal, maintenance, week).run()
}

goals.get('/', async (c) => c.json(await respond(c.env, c.get('userId'), day(c.req.query('today')))))

goals.put('/', async (c) => {
  const b = await body(c)
  const today = day(b.today)
  const goal = GOALS.find((g) => g === b.goal) ?? bad('Pick a valid goal.')
  const { row } = await load(c.env, c.get('userId'), today)
  await save(c.env, c.get('userId'), today, goal, row.maintenance_cal, null)
  return c.json(await respond(c.env, c.get('userId'), today))
})

goals.post('/adjust', async (c) => {
  const b = await body(c)
  const today = day(b.today)
  if (b.deltaCal !== -100 && b.deltaCal !== 100) bad('deltaCal must be -100 or 100.')
  const { row } = await load(c.env, c.get('userId'), today)
  await save(c.env, c.get('userId'), today, row.goal, row.maintenance_cal + (b.deltaCal as number), monday(today))
  return c.json(await respond(c.env, c.get('userId'), today))
})

goals.post('/dismiss', async (c) => {
  const today = day((await body(c)).today)
  await c.env.DB.prepare('update nutrition_targets set last_adjust_week = ? where user_id = ?').bind(monday(today), c.get('userId')).run()
  return c.json(await respond(c.env, c.get('userId'), today))
})

export default goals
