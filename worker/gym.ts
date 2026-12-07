import { Hono } from 'hono'
import { requireUser } from './auth.ts'
import { EXERCISES, PROGRAM, e1rm, nextTargetKg, restSec, type Session, type Template, type Unit } from './program.ts'

const gym = new Hono<{ Bindings: Env; Variables: { userId: string } }>()
gym.use('*', requireUser)

class BadInput extends Error {}
const bad = (msg: string): never => {
  throw new BadInput(msg)
}
gym.onError((e, c) => (e instanceof BadInput ? c.json({ error: e.message }, 400) : (console.error(e), c.json({ error: 'Server error.' }, 500))))

const json = async (c: { req: { json: () => Promise<unknown> } }) => {
  const b = await c.req.json().catch(() => null)
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : bad('Send a JSON object.')
}
const id = (v: string) => (/^\d+$/.test(v) ? Number(v) : -1)
const notFound = (c: { json: (b: unknown, s: 404) => Response }) => c.json({ error: 'Not found.' }, 404)

type Row = { id: number; template: Template; date: string; finished: number }
type SetRow = { id: number; workoutId: number; exercise: string; setNo: number; weightKg: number; reps: number }
const order = (key: string) => EXERCISES.findIndex((e) => e.key === key)
const nameOf = (key: string) => EXERCISES[order(key)]?.name ?? key

const WORKOUT = 'select id, template, date, finished from workouts'
const SET = 'select id, workout_id as workoutId, exercise, set_no as setNo, weight_kg as weightKg, reps from sets'

// Attach ordered sets to workout rows (all scoped to the user).
const withSets = async (db: D1Database, u: string, rows: Row[]) => {
  const ids = rows.map((r) => r.id).join(',') // integers from our own query
  const { results } = rows.length
    ? await db.prepare(`${SET} where user_id = ? and workout_id in (${ids})`).bind(u).all<SetRow>()
    : { results: [] as SetRow[] }
  return rows.map((r) => ({
    id: r.id,
    template: r.template,
    date: r.date,
    finished: !!r.finished,
    sets: results
      .filter((s) => s.workoutId === r.id)
      .sort((a, b) => order(a.exercise) - order(b.exercise) || a.setNo - b.setNo)
      .map((s) => ({ id: s.id, exercise: s.exercise, name: nameOf(s.exercise), setNo: s.setNo, weightKg: s.weightKg, reps: s.reps })),
  }))
}

const getUnit = async (db: D1Database, u: string) =>
  ((await db.prepare('select unit from prefs where user_id = ?').bind(u).first<{ unit: Unit }>())?.unit ?? 'lb') as Unit

const active = async (db: D1Database, u: string) => {
  const row = await db.prepare(`${WORKOUT} where user_id = ? and finished = 0 order by id desc limit 1`).bind(u).first<Row>()
  return row ? (await withSets(db, u, [row]))[0] : null
}

const nextTemplate = async (db: D1Database, u: string): Promise<Template> => {
  const last = await db.prepare('select template from workouts where user_id = ? and finished = 1 order by id desc limit 1').bind(u).first<{ template: Template }>()
  return !last || last.template === 'B' ? 'A' : 'B'
}

gym.get('/state', async (c) => {
  const db = c.env.DB, u = c.get('userId')
  const [unit, act] = [await getUnit(db, u), await active(db, u)]
  const template = act?.template ?? (await nextTemplate(db, u))
  const { results } = await db.prepare(`select s.workout_id as wid, s.exercise, s.weight_kg as weightKg, s.reps from sets s join workouts w on w.id = s.workout_id
    where s.user_id = ? and w.user_id = ? and w.finished = 1 order by s.workout_id desc`).bind(u, u).all<{ wid: number; exercise: string; weightKg: number; reps: number }>()
  const history: Record<string, Map<number, Session>> = {} // exercise -> workout -> session, insertion = newest first
  for (const r of results) {
    const m = (history[r.exercise] ??= new Map())
    const s = m.get(r.wid) ?? { weightKg: r.weightKg, sets: [] }
    s.weightKg = Math.min(s.weightKg, r.weightKg)
    s.sets.push({ weightKg: r.weightKg, reps: r.reps })
    m.set(r.wid, s)
  }
  const exercises = PROGRAM[template].map((e) => ({
    key: e.key, name: e.name, sets: e.sets, reps: e.reps, restSec: restSec(e),
    targetKg: nextTargetKg([...(history[e.key]?.values() ?? [])], e, unit),
  }))
  return c.json({ unit, active: act, plan: { template, exercises } })
})

gym.post('/workouts', async (c) => {
  const db = c.env.DB, u = c.get('userId')
  const d = (await json(c)).date
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) !== d) bad('date must be a real date like 2026-12-07.')
  const existing = await active(db, u)
  if (existing) return c.json(existing)
  const row = await db.prepare('insert into workouts (user_id, template, date) values (?, ?, ?) returning id, template, date, finished').bind(u, await nextTemplate(db, u), d).first<Row>()
  return c.json((await withSets(db, u, [row!]))[0], 201)
})

gym.post('/workouts/:id/sets', async (c) => {
  const db = c.env.DB, u = c.get('userId'), wid = id(c.req.param('id'))
  const b = await json(c)
  const w = await db.prepare(`${WORKOUT} where id = ? and user_id = ? and finished = 0`).bind(wid, u).first<Row>()
  if (!w) return notFound(c)
  const ex = typeof b.exercise === 'string' ? b.exercise : ''
  if (!PROGRAM[w.template].some((e) => e.key === ex)) bad('That exercise is not in this workout.')
  const { setNo, weightKg, reps } = b
  if (!Number.isInteger(setNo) || (setNo as number) < 1 || (setNo as number) > 10) bad('Set number must be 1-10.')
  if (typeof weightKg !== 'number' || !(weightKg >= 0 && weightKg <= 500)) bad('Weight must be 0-500 kg.')
  if (!Number.isInteger(reps) || (reps as number) < 1 || (reps as number) > 100) bad('Reps must be a whole number 1-100.')
  const wk = weightKg as number, r = reps as number
  // Compare against every other set of this exercise (earlier workouts + other sets today), so set 2 doesn't repeat set 1's PR.
  const { results: prev } = await db.prepare('select workout_id as wid, weight_kg as weightKg, reps from sets where user_id = ? and exercise = ? and not (workout_id = ? and set_no = ?)')
    .bind(u, ex, wid, setNo).all<{ wid: number; weightKg: number; reps: number }>()
  const row = await db.prepare(`insert into sets (user_id, workout_id, exercise, set_no, weight_kg, reps) values (?, ?, ?, ?, ?, ?)
    on conflict (workout_id, exercise, set_no) do update set weight_kg = excluded.weight_kg, reps = excluded.reps
    returning id, exercise, set_no as setNo, weight_kg as weightKg, reps`).bind(u, wid, ex, setNo, wk, r).first<Omit<SetRow, 'workoutId'>>()
  const prs: { kind: 'weight' | 'e1rm'; reps: number | null; valueKg: number }[] = []
  if (prev.some((p) => p.wid !== wid)) {
    if (wk > Math.max(0, ...prev.filter((p) => p.reps >= r).map((p) => p.weightKg))) prs.push({ kind: 'weight', reps: r, valueKg: wk })
    if (e1rm(wk, r) > Math.max(...prev.map((p) => e1rm(p.weightKg, p.reps)))) prs.push({ kind: 'e1rm', reps: null, valueKg: e1rm(wk, r) })
  }
  return c.json({ set: { ...row!, name: nameOf(ex) }, prs })
})

gym.delete('/sets/:id', async (c) => {
  const u = c.get('userId')
  const r = await c.env.DB.prepare('delete from sets where id = ? and user_id = ? and workout_id in (select id from workouts where user_id = ? and finished = 0)')
    .bind(id(c.req.param('id')), u, u).run()
  return r.meta.changes ? c.body(null, 204) : notFound(c)
})

gym.post('/workouts/:id/finish', async (c) => {
  const db = c.env.DB, u = c.get('userId'), wid = id(c.req.param('id'))
  const n = await db.prepare('select count(*) as n from sets where workout_id = ? and user_id = ?').bind(wid, u).first<{ n: number }>()
  const r = await db.prepare(n!.n ? 'update workouts set finished = 1 where id = ? and user_id = ?' : 'delete from workouts where id = ? and user_id = ?').bind(wid, u).run()
  return r.meta.changes ? c.body(null, 204) : notFound(c)
})

gym.delete('/workouts/:id', async (c) => {
  const r = await c.env.DB.prepare('delete from workouts where id = ? and user_id = ?').bind(id(c.req.param('id')), c.get('userId')).run()
  return r.meta.changes ? c.body(null, 204) : notFound(c)
})

gym.get('/history', async (c) => {
  const u = c.get('userId')
  const { results } = await c.env.DB.prepare(`${WORKOUT} where user_id = ? and finished = 1 order by id desc limit 20`).bind(u).all<Row>()
  return c.json(await withSets(c.env.DB, u, results))
})

gym.get('/prs', async (c) => {
  const u = c.get('userId')
  const { results } = await c.env.DB.prepare(`select s.exercise, s.weight_kg as weightKg, s.reps, w.date from sets s join workouts w on w.id = s.workout_id
    where s.user_id = ? and w.user_id = ? and w.finished = 1 order by w.date, w.id`).bind(u, u).all<{ exercise: string; weightKg: number; reps: number; date: string }>()
  return c.json(EXERCISES.flatMap((e) => {
    const rows = results.filter((r) => r.exercise === e.key)
    if (!rows.length) return []
    const best = rows.reduce((a, r) => (e1rm(r.weightKg, r.reps) > e1rm(a.weightKg, a.reps) ? r : a))
    const byReps = new Map<number, { reps: number; weightKg: number; date: string }>()
    for (const r of rows) if (r.weightKg > (byReps.get(r.reps)?.weightKg ?? -1)) byReps.set(r.reps, { reps: r.reps, weightKg: r.weightKg, date: r.date })
    return [{ exercise: e.key, name: e.name, bestE1rmKg: e1rm(best.weightKg, best.reps), bestE1rmDate: best.date, byReps: [...byReps.values()].sort((a, b) => a.reps - b.reps) }]
  }))
})

export default gym
