import { Hono } from 'hono'
import { requireUser } from './auth.ts'

const progress = new Hono<{ Bindings: Env; Variables: { userId: string } }>()
progress.use('*', requireUser)

class BadInput extends Error {}
const bad = (msg: string): never => {
  throw new BadInput(msg)
}
progress.onError((e, c) => (e instanceof BadInput ? c.json({ error: e.message }, 400) : (console.error(e), c.json({ error: 'Server error.' }, 500))))

progress.get('/weights', async (c) => {
  const { results } = await c.env.DB.prepare('select id, date, weight_kg as weightKg from weights where user_id = ? order by date').bind(c.get('userId')).all()
  return c.json(results)
})

progress.put('/weights', async (c) => {
  const b = await c.req.json().then((v) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null), () => null) ?? bad('Send a JSON object.')
  const { date, weightKg } = b
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) bad('date must be a real date like 2026-12-07.')
  if (typeof weightKg !== 'number' || !(weightKg >= 20 && weightKg <= 300)) bad('Weight must be 20-300 kg.')
  const row = await c.env.DB.prepare(`insert into weights (user_id, date, weight_kg) values (?, ?, ?)
    on conflict (user_id, date) do update set weight_kg = excluded.weight_kg returning id, date, weight_kg as weightKg`).bind(c.get('userId'), date, weightKg).first()
  return c.json(row)
})

progress.delete('/weights/:id', async (c) => {
  const v = c.req.param('id')
  const r = await c.env.DB.prepare('delete from weights where id = ? and user_id = ?').bind(/^\d+$/.test(v) ? Number(v) : -1, c.get('userId')).run()
  return r.meta.changes ? c.body(null, 204) : c.json({ error: 'Not found.' }, 404)
})

export default progress
