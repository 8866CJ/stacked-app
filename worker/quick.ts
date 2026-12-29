// iPhone Shortcuts / Scriptable: a per-user key and a small text API that uses it instead of the cookie session.
import { Hono } from 'hono'
import { getAchievements } from './achievements.ts'
import { requireUser } from './auth.ts'
import { getDay } from './food.ts'
import { getToday, nextMeal, nyNow } from './today.ts'

type H = { Bindings: Env; Variables: { userId: string } }

const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')

// ---- key management (cookie session) ----
export const quickKey = new Hono<H>()
quickKey.use('*', requireUser)

quickKey.get('/', async (c) => c.json({ exists: !!(await c.env.DB.prepare('select 1 from quick_keys where user_id = ?').bind(c.get('userId')).first()) }))

quickKey.post('/', async (c) => {
  const key = 'stk_' + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  await c.env.DB.prepare(`insert into quick_keys (user_id, key_hash) values (?, ?)
    on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = unixepoch()`).bind(c.get('userId'), await sha256(key)).run()
  return c.json({ key })
})

quickKey.delete('/', async (c) => {
  await c.env.DB.prepare('delete from quick_keys where user_id = ?').bind(c.get('userId')).run()
  return c.body(null, 204)
})

// ---- quick API (bearer key only) ----
export const quick = new Hono<H>()

class BadInput extends Error {}
const bad = (msg: string): never => {
  throw new BadInput(msg)
}
quick.onError((e, c) => (e instanceof BadInput ? c.text(e.message, 400) : (console.error(e), c.text('Something went wrong.', 500))))

// Says which mistake it is, never anything about the real key.
export const keyProblem = (sent: string, key?: string) =>
  !sent.trim() ? 'No key arrived. In this shortcut, open Get Contents of URL and add a header named Authorization with your key.'
  : !key ? 'The Authorization header has no key in it. Replace PASTE_KEY with your key, which starts with stk_.'
  : key.length !== 47 ? 'Part of the key is missing or extra. Copy the whole key again.'
  : 'This key was replaced by a newer one. Use your newest key, or make a new one in Stacked and paste it into every button.'

quick.use('*', async (c, next) => {
  // Pasted by hand on a phone, so find the key wherever it sits: no "Bearer", two of them, stray spaces or quotes are all fine.
  const sent = c.req.header('Authorization') ?? '', key = /stk_[\w-]+/.exec(sent)?.[0]
  const row = key && (await c.env.DB.prepare('select user_id as id from quick_keys where key_hash = ?').bind(await sha256(key)).first<{ id: string }>())
  if (!row) return c.text(keyProblem(sent, key), 401)
  c.set('userId', row.id)
  await next()
})

const body = async (c: { req: { json: () => Promise<unknown> } }) => {
  const b = await c.req.json().catch(() => null)
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : bad('Send a JSON object.')
}
const dollars = (cents: number) => `$${(Math.abs(cents) / 100).toFixed(2)}`
const moneyLeft = (cents: number | null) => (cents === null ? '' : cents < 0 ? `${dollars(cents)} over budget this week` : `${dollars(cents)} left this week`)
const WORKOUT = { active: 'Workout in progress', done: 'Workout done today', rest: 'Rest day', 'week-done': 'Workouts done for the week', due: 'Workout due' }

const nextText = (t: Awaited<ReturnType<typeof getToday>>) => {
  const m = t.food.meals.find((x) => x.meal === t.food.next)
  const meal = m ? `Next: ${m.title}, ${m.name}.` : t.food.meals.length ? 'No more meals left today.' : 'No meals planned today.'
  return `${meal} ${[WORKOUT[t.workout.status], moneyLeft(t.money.availableCents)].filter(Boolean).join(', ')}.`
}

quick.get('/next', async (c) => c.text(nextText(await getToday(c.env.DB, c.get('userId'), nyNow().date))))

quick.get('/widget', async (c) => {
  const db = c.env.DB, u = c.get('userId'), { date } = nyNow()
  // XP is an extra: the widget still works if it can't be worked out
  const [t, a] = await Promise.all([getToday(db, u, date), getAchievements(db, u, date).catch((e) => (console.error(e), null))])
  return c.json({ ...t, nextText: nextText(t), level: a?.level ?? null, streak: a?.streak.weeks ?? 0 })
})

// GET works too: it needs the key anyway, and Shortcuts starts new requests as GET.
quick.on(['GET', 'POST'], '/ate', async (c) => {
  const db = c.env.DB, u = c.get('userId'), { date, minutes } = nyNow()
  const { meals } = await getDay(db, u, date)
  if (!meals.length) return c.text('No meals planned today. Open Stacked to plan your week.')
  // double tap guard
  const recent = await db.prepare('select meal from meal_checks where user_id = ? and date = ? and created_at > unixepoch() - 120 order by created_at desc limit 1').bind(u, date).first<{ meal: string }>()
  if (recent) return c.text(`Already marked ${meals.find((x) => x.meal === recent.meal)?.title ?? 'that meal'}.`)
  const m = meals.find((x) => x.meal === nextMeal(meals, minutes))
  if (!m) return c.text(meals.every((x) => x.eaten) ? 'All meals done today.' : 'No more meals left today.')
  await db.prepare('insert or ignore into meal_checks (user_id, date, meal) values (?, ?, ?)').bind(u, date, m.meal).run()
  m.eaten = true
  const after = meals.find((x) => x.meal === nextMeal(meals, minutes))
  return c.text(`${m.title} done: ${m.name}. ${after ? `Next: ${after.name}.` : 'That was the last one today.'}`)
})

// Takes back the newest tick, but only a recent one: the widget offers it right after a tap.
quick.post('/undo', async (c) => {
  const db = c.env.DB, u = c.get('userId'), { date } = nyNow()
  const last = await db.prepare(`delete from meal_checks where user_id = ?1 and date = ?2 and created_at > unixepoch() - 900
    and meal = (select meal from meal_checks where user_id = ?1 and date = ?2 order by created_at desc, rowid desc limit 1) returning meal`).bind(u, date).first<{ meal: string }>()
  if (!last) return c.text('Nothing to undo.')
  return c.text(`${(await getDay(db, u, date)).meals.find((x) => x.meal === last.meal)?.title ?? 'Meal'} undone.`)
})

quick.post('/weight', async (c) => {
  const db = c.env.DB, u = c.get('userId'), w = Number((await body(c)).weight)
  const unit = (await db.prepare('select unit from prefs where user_id = ?').bind(u).first<{ unit: string }>())?.unit ?? 'lb'
  const kg = unit === 'lb' ? w / 2.20462 : w
  if (!(kg >= 20 && kg <= 300)) bad(`Send a weight in ${unit}.`)
  await db.prepare('insert into weights (user_id, date, weight_kg) values (?, ?, ?) on conflict (user_id, date) do update set weight_kg = excluded.weight_kg').bind(u, nyNow().date, kg).run()
  return c.text(`Logged ${w} ${unit}.`)
})

quick.post('/spend', async (c) => {
  const db = c.env.DB, u = c.get('userId'), b = await body(c)
  const amount = Number(b.amount), cents = Math.round(amount * 100)
  if (!(cents >= 1 && amount <= 10000)) bad('Amount must be above 0 and at most 10000 dollars.')
  const raw = b.note ?? ''
  if (typeof raw !== 'string' || raw.trim().length > 200) bad('Note must be 200 characters or less.')
  const date = nyNow().date
  await db.prepare("insert into transactions (user_id, kind, amount_cents, category_id, note, date) values (?, 'expense', ?, null, ?, ?)")
    .bind(u, cents, (raw as string).trim() || 'Quick add', date).run()
  const left = moneyLeft((await getToday(db, u, date)).money.availableCents)
  return c.text(`Logged ${dollars(cents)}.${left && ` ${left}.`}`)
})

// Anything else is a shortcut set up slightly wrong, so say what to change.
quick.all('*', (c) =>
  /\/(weight|spend)$/.test(c.req.path) ? c.text('In this shortcut, open Get Contents of URL and set the Method to POST.', 405) : c.text('That address is not right. Copy it again from Stacked, under Set up iPhone buttons.', 404))
