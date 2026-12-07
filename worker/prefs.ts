import { Hono } from 'hono'
import { requireUser } from './auth.ts'

const prefs = new Hono<{ Bindings: Env; Variables: { userId: string } }>()
prefs.use('*', requireUser)

prefs.get('/', async (c) => {
  const row = await c.env.DB.prepare('select unit from prefs where user_id = ?').bind(c.get('userId')).first<{ unit: string }>()
  return c.json({ unit: row?.unit ?? 'lb' })
})

prefs.put('/', async (c) => {
  const b = await c.req.json().catch(() => null)
  if (b?.unit !== 'lb' && b?.unit !== 'kg') return c.json({ error: 'Unit must be lb or kg.' }, 400)
  await c.env.DB.prepare('insert into prefs (user_id, unit) values (?, ?) on conflict (user_id) do update set unit = excluded.unit').bind(c.get('userId'), b.unit).run()
  return c.json({ unit: b.unit })
})

export default prefs
