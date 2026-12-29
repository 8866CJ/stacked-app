import { Hono } from 'hono'
import { requireUser } from './auth.ts'
import { EXERCISES, HOME_EXERCISES, PROGRAM, SETUPS, e1rm, homePlan, nextTargetKg, restSec, swapped, type Exercise, type Place, type Session, type Setup, type Template, type Unit } from './program.ts'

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

type Row = { id: number; template: Template; place: Place; date: string; finished: number }
type SetRow = { id: number; workoutId: number; exercise: string; setNo: number; weightKg: number; reps: number }

// A user's swaps (slot -> RepDB exercise) replace the slot's exercise; progression key becomes x:<id>.
type Swaps = Map<string, { id: string; name: string }>
const getSwaps = async (db: D1Database, u: string): Promise<Swaps> => {
  const { results } = await db.prepare('select s.slot, e.id, e.name from program_swaps s join exercises e on e.id = s.exercise_id where s.user_id = ?').bind(u).all<{ slot: string; id: string; name: string }>()
  return new Map(results.map((r) => [r.slot, { id: r.id, name: r.name }]))
}
const planFor = (w: { place: Place; template: Template }, sw: Swaps, setup: Setup): Exercise[] => (w.place === 'home' ? homePlan(setup) : PROGRAM[w.template]).map((e) => { const s = sw.get(e.slot); return s ? swapped(e, s.id, s.name) : e })
// key -> display name: program names for slots, exercises table for x:<id> keys
const namer = async (db: D1Database, keys: string[]) => {
  const ids = [...new Set(keys.filter((k) => /^[xh]:/.test(k)).map((k) => k.slice(2)))]
  const { results } = ids.length ? await db.prepare(`select id, name from exercises where id in (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ id: string; name: string }>() : { results: [] }
  const m = new Map(results.map((r) => [r.id, r.name]))
  return (key: string) => [...EXERCISES, ...HOME_EXERCISES].find((e) => e.key === key)?.name ?? m.get(key.slice(2)) ?? key
}
const arr = (v: string): string[] => { try { return JSON.parse(v) } catch { return [] } }

const WORKOUT = 'select id, template, place, date, finished from workouts'
const SET = 'select id, workout_id as workoutId, exercise, set_no as setNo, weight_kg as weightKg, reps from sets'

// Attach ordered sets to workout rows (all scoped to the user).
const withSets = async (db: D1Database, u: string, rows: Row[]) => {
  const ids = rows.map((r) => r.id).join(',') // integers from our own query
  const { results } = rows.length
    ? await db.prepare(`${SET} where user_id = ? and workout_id in (${ids})`).bind(u).all<SetRow>()
    : { results: [] as SetRow[] }
  const [swaps, { setup }, nameOf] = await Promise.all([getSwaps(db, u), getPrefs(db, u), namer(db, results.map((s) => s.exercise))])
  return rows.map((r) => {
    const keys = planFor(r, swaps, setup).map((e) => e.key)
    const order = (k: string) => (keys.indexOf(k) + 100) % 100 // unknown (swapped-away) keys sort last
    return {
    id: r.id,
    template: r.template,
    place: r.place,
    date: r.date,
    finished: !!r.finished,
    sets: results
      .filter((s) => s.workoutId === r.id)
      .sort((a, b) => order(a.exercise) - order(b.exercise) || a.exercise.localeCompare(b.exercise) || a.setNo - b.setNo)
      .map((s) => ({ id: s.id, exercise: s.exercise, name: nameOf(s.exercise), setNo: s.setNo, weightKg: s.weightKg, reps: s.reps })),
  }})
}

const getPrefs = async (db: D1Database, u: string) =>
  (await db.prepare('select unit, home_setup as setup from prefs where user_id = ?').bind(u).first<{ unit: Unit; setup: Setup }>()) ?? { unit: 'lb' as Unit, setup: 'floor' as Setup }
const place = (v: unknown): Place => (v === 'home' || v === 'gym' ? v : bad('place must be home or gym.'))

const active = async (db: D1Database, u: string) => {
  const row = await db.prepare(`${WORKOUT} where user_id = ? and finished = 0 order by id desc limit 1`).bind(u).first<Row>()
  return row ? (await withSets(db, u, [row]))[0] : null
}

const nextTemplate = async (db: D1Database, u: string): Promise<Template> => {
  const last = await db.prepare("select template from workouts where user_id = ? and finished = 1 and place = 'gym' order by id desc limit 1").bind(u).first<{ template: Template }>()
  return !last || last.template === 'B' ? 'A' : 'B'
}

gym.get('/state', async (c) => {
  const db = c.env.DB, u = c.get('userId')
  const asked = place(c.req.query('place') ?? 'gym')
  const [{ unit, setup }, act, swaps, next] = await Promise.all([getPrefs(db, u), active(db, u), getSwaps(db, u), nextTemplate(db, u)])
  const at = { place: act?.place ?? asked, template: act?.template ?? next }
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
  const plan = planFor(at, swaps, setup)
  const ids = plan.map((e) => e.exerciseId)
  const { results: ex } = await db.prepare(`select id, primary_muscles as pm, instructions, tips, image_start as a, image_peak as b from exercises where id in (${ids.map(() => '?').join(',')})`)
    .bind(...ids).all<{ id: string; pm: string; instructions: string; tips: string; a: string | null; b: string | null }>()
  const how = new Map(ex.map((r) => [r.id, { images: [r.a, r.b].filter(Boolean) as string[], instructions: arr(r.instructions), tips: arr(r.tips), muscles: arr(r.pm).map((m) => m.replaceAll('_', ' ')) }]))
  const exercises = plan.map((e) => ({
    key: e.key, slot: e.slot, exerciseId: e.exerciseId, name: e.name, sets: e.sets, reps: e.reps, restSec: restSec(e),
    isStart: !history[e.key],
    targetKg: nextTargetKg([...(history[e.key]?.values() ?? [])], e, unit),
    howTo: how.get(e.exerciseId) ?? null,
  }))
  return c.json({ unit, setup, active: act, plan: { ...at, exercises } })
})

gym.post('/workouts', async (c) => {
  const db = c.env.DB, u = c.get('userId')
  const b = await json(c), d = b.date, p = place(b.place ?? 'gym')
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) !== d) bad('date must be a real date like 2026-12-07.')
  const existing = await active(db, u)
  if (existing) return c.json(existing)
  const row = await db.prepare('insert into workouts (user_id, template, place, date) values (?, ?, ?, ?) returning id, template, place, date, finished').bind(u, p === 'home' ? 'A' : await nextTemplate(db, u), p, d).first<Row>()
  return c.json((await withSets(db, u, [row!]))[0], 201)
})

gym.post('/workouts/:id/sets', async (c) => {
  const db = c.env.DB, u = c.get('userId'), wid = id(c.req.param('id'))
  const b = await json(c)
  const w = await db.prepare(`${WORKOUT} where id = ? and user_id = ? and finished = 0`).bind(wid, u).first<Row>()
  if (!w) return notFound(c)
  const ex = typeof b.exercise === 'string' ? b.exercise : ''
  if (!planFor(w, await getSwaps(db, u), (await getPrefs(db, u)).setup).some((e) => e.key === ex)) bad('That exercise is not in this workout.')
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
  return c.json({ set: { ...row!, name: (await namer(db, [ex]))(ex) }, prs })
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
  const keys = [...new Set(results.map((r) => r.exercise))].sort((a, b) => (EXERCISES.findIndex((e) => e.key === a) + 100) % 100 - (EXERCISES.findIndex((e) => e.key === b) + 100) % 100 || a.localeCompare(b))
  const nameOf = await namer(c.env.DB, keys)
  return c.json(keys.flatMap((key) => {
    const rows = results.filter((r) => r.exercise === key)
    const best = rows.reduce((a, r) => (e1rm(r.weightKg, r.reps) > e1rm(a.weightKg, a.reps) ? r : a))
    const byReps = new Map<number, { reps: number; weightKg: number; date: string }>()
    for (const r of rows) if (r.weightKg > (byReps.get(r.reps)?.weightKg ?? -1)) byReps.set(r.reps, { reps: r.reps, weightKg: r.weightKg, date: r.date })
    return [{ exercise: key, name: nameOf(key), bestE1rmKg: e1rm(best.weightKg, best.reps), bestE1rmDate: best.date, byReps: [...byReps.values()].sort((a, b) => a.reps - b.reps) }]
  }))
})

// Swap candidates for one program slot (imported rows only; no bulk listing of the table).
const slotOf = (v: string, setup: Setup) => [...EXERCISES, ...homePlan(setup)].find((e) => e.slot === v)
const CAND = 'select id, name, equipment, primary_muscles as pm, image_start as image from exercises where slots like ? and id != ? order by name'

gym.get('/swaps/:slot', async (c) => {
  const db = c.env.DB, u = c.get('userId'), def = slotOf(c.req.param('slot'), (await getPrefs(db, u)).setup)
  if (!def) return notFound(c)
  const { results } = await db.prepare(CAND).bind(`%,${def.slot},%`, def.exerciseId).all<{ id: string; name: string; equipment: string; pm: string; image: string | null }>()
  const d = await db.prepare('select name, image_start as image from exercises where id = ?').bind(def.exerciseId).first<{ name: string; image: string | null }>()
  const cur = await db.prepare('select exercise_id as id from program_swaps where user_id = ? and slot = ?').bind(u, def.slot).first<{ id: string }>()
  return c.json({
    current: cur?.id ?? null,
    default: { exerciseId: def.exerciseId, name: d?.name ?? def.name, image: d?.image ?? null },
    candidates: results.map((r) => ({ exerciseId: r.id, name: r.name, equipment: r.equipment.replaceAll('_', ' '), muscles: arr(r.pm).map((m) => m.replaceAll('_', ' ')), image: r.image })),
  })
})

gym.put('/swaps/:slot', async (c) => {
  const db = c.env.DB, u = c.get('userId'), { setup } = await getPrefs(db, u), def = slotOf(c.req.param('slot'), setup)
  if (!def) return notFound(c)
  const eid = (await json(c)).exerciseId
  if (eid !== null && typeof eid !== 'string') bad('exerciseId must be a string or null.')
  // Swapping mid-workout would orphan sets already logged under the old exercise.
  if (await db.prepare('select 1 from workouts where user_id = ? and finished = 0').bind(u).first())
    return c.json({ error: 'Finish or discard your current workout before swapping.' }, 409)
  if (eid === null || eid === def.exerciseId) await db.prepare('delete from program_swaps where user_id = ? and slot = ?').bind(u, def.slot).run()
  else {
    const ok = await db.prepare('select 1 as ok from exercises where id = ? and slots like ?').bind(eid, `%,${def.slot},%`).first()
    if (!ok) bad('That exercise is not an option for this slot.')
    // Twice in one workout would share one progression key, and the second one's sets would overwrite the first's.
    const swaps = await getSwaps(db, u)
    const workout = [homePlan(setup), PROGRAM.A, PROGRAM.B].find((p) => p.some((e) => e.slot === def.slot))!
    if (workout.some((e) => e.slot !== def.slot && (swaps.get(e.slot)?.id ?? e.exerciseId) === eid)) bad('That one is already in this workout.')
    await db.prepare('insert into program_swaps (user_id, slot, exercise_id) values (?, ?, ?) on conflict (user_id, slot) do update set exercise_id = excluded.exercise_id').bind(u, def.slot, eid).run()
  }
  return c.body(null, 204)
})

// Which bench CJ has at home. Swaps for the moves that depend on it reset, so "floor" never leaves a bench move behind.
gym.put('/setup', async (c) => {
  const db = c.env.DB, u = c.get('userId'), s = (await json(c)).setup
  const setup = SETUPS.find((x) => x === s) ?? bad('Pick floor, flat or adjustable.')
  if (setup === (await getPrefs(db, u)).setup) return c.body(null, 204) // re-tapping the current one must not clear swaps
  if (await db.prepare("select 1 from workouts where user_id = ? and finished = 0 and place = 'home'").bind(u).first())
    return c.json({ error: 'Finish or discard your current workout first.' }, 409)
  await db.batch([
    db.prepare('insert into prefs (user_id, home_setup) values (?, ?) on conflict (user_id) do update set home_setup = excluded.home_setup').bind(u, setup),
    db.prepare("delete from program_swaps where user_id = ? and slot in ('h_press', 'h_row', 'h_shoulder')").bind(u),
  ])
  return c.body(null, 204)
})

export default gym
