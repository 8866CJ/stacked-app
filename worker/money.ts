import { Hono } from 'hono'
import { createAuth } from './auth.ts'
import { addDays, available, carryInto, weekStart, type BudgetSettings } from './budget.ts'

const money = new Hono<{ Bindings: Env; Variables: { userId: string } }>()

money.use('*', async (c, next) => {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers })
  if (!session) return c.json({ error: 'Not signed in.' }, 401)
  c.set('userId', session.user.id)
  await next()
})

const DEFAULT_CATEGORIES = ['Food', 'Gas/Transport', 'Fun', 'Gym/Supplements', 'School', 'Clothes', 'Savings', 'Other']

class BadInput extends Error {}
const bad = (msg: string): never => {
  throw new BadInput(msg)
}
money.onError((e, c) => (e instanceof BadInput ? c.json({ error: e.message }, 400) : (console.error(e), c.json({ error: 'Server error.' }, 500))))

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v
const date = (v: unknown, label = 'date') => (isDate(v) ? v : bad(`${label} must be a real date like 2026-12-07.`))
const cents = (v: unknown, min: number, label: string) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= 10_000_000 ? (v as number) : bad(`${label} must be a whole number of cents (max 10000000).`)
const name = (v: unknown) => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s.length >= 1 && s.length <= 40 ? s : bad('Name must be 1-40 characters.')
}
const json = async (c: { req: { json: () => Promise<unknown> } }) => {
  const b = await c.req.json().catch(() => null)
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : bad('Send a JSON object.')
}
const id = (v: string) => (/^\d+$/.test(v) ? Number(v) : -1)

// ---- categories ----
money.get('/categories', async (c) => {
  const u = c.get('userId')
  const q = () => c.env.DB.prepare('select id, name from categories where user_id = ? order by id').bind(u).all<{ id: number; name: string }>()
  let { results } = await q()
  if (!results.length) {
    await c.env.DB.batch(DEFAULT_CATEGORIES.map((n) => c.env.DB.prepare('insert or ignore into categories (user_id, name) values (?, ?)').bind(u, n)))
    ;({ results } = await q())
  }
  return c.json(results)
})

money.post('/categories', async (c) => {
  const u = c.get('userId')
  const n = name((await json(c)).name)
  const row = await c.env.DB.prepare('insert or ignore into categories (user_id, name) values (?, ?) returning id, name').bind(u, n).first()
  return row ? c.json(row, 201) : c.json({ error: 'That category already exists.' }, 409)
})

money.patch('/categories/:id', async (c) => {
  const n = name((await json(c)).name)
  try {
    const row = await c.env.DB.prepare('update categories set name = ? where id = ? and user_id = ? returning id, name')
      .bind(n, id(c.req.param('id')), c.get('userId')).first()
    return row ? c.json(row) : c.json({ error: 'Category not found.' }, 404)
  } catch {
    return c.json({ error: 'That category already exists.' }, 409)
  }
})

money.delete('/categories/:id', async (c) => {
  const u = c.get('userId'), cid = id(c.req.param('id'))
  const [, del] = await c.env.DB.batch([
    c.env.DB.prepare('update transactions set category_id = null where category_id = ? and user_id = ?').bind(cid, u),
    c.env.DB.prepare('delete from categories where id = ? and user_id = ?').bind(cid, u),
  ])
  return del.meta.changes ? c.body(null, 204) : c.json({ error: 'Category not found.' }, 404)
})

// ---- transactions ----
const TX = 'id, kind, amount_cents as amountCents, category_id as categoryId, note, date'

money.get('/transactions', async (c) => {
  const from = date(c.req.query('from'), 'from'), to = date(c.req.query('to'), 'to')
  const { results } = await c.env.DB.prepare(`select ${TX} from transactions where user_id = ? and date >= ? and date <= ? order by date desc, id desc`)
    .bind(c.get('userId'), from, to).all()
  return c.json(results)
})

money.post('/transactions', async (c) => {
  const u = c.get('userId')
  const b = await json(c)
  if (b.kind !== 'income' && b.kind !== 'expense') bad('Kind must be income or expense.')
  const amount = cents(b.amountCents, 1, 'Amount')
  const d = date(b.date)
  const note = b.note === undefined ? '' : typeof b.note === 'string' && b.note.length <= 200 ? b.note : bad('Note must be 200 characters or less.')
  let categoryId: number | null = null
  if (b.kind === 'expense' && b.categoryId !== null && b.categoryId !== undefined) {
    if (!Number.isInteger(b.categoryId)) bad('Pick a valid category.')
    const own = await c.env.DB.prepare('select 1 from categories where id = ? and user_id = ?').bind(b.categoryId, u).first()
    if (!own) bad('Pick a valid category.')
    categoryId = b.categoryId as number
  }
  const row = await c.env.DB.prepare(`insert into transactions (user_id, kind, amount_cents, category_id, note, date) values (?, ?, ?, ?, ?, ?) returning ${TX}`)
    .bind(u, b.kind, amount, categoryId, note, d).first()
  return c.json(row, 201)
})

money.delete('/transactions/:id', async (c) => {
  const r = await c.env.DB.prepare('delete from transactions where id = ? and user_id = ?').bind(id(c.req.param('id')), c.get('userId')).run()
  return r.meta.changes ? c.body(null, 204) : c.json({ error: 'Transaction not found.' }, 404)
})

// ---- summary / budget ----
const getSettings = async (db: D1Database, u: string): Promise<BudgetSettings | null> =>
  db.prepare('select weekly_budget_cents as weeklyBudgetCents, anchor_week as anchorWeek, anchor_carry_cents as anchorCarryCents from budget_settings where user_id = ?').bind(u).first()

const spentBetween = async (db: D1Database, u: string, from: string, toExclusive: string) =>
  (await db.prepare("select coalesce(sum(amount_cents), 0) as n from transactions where user_id = ? and kind = 'expense' and date >= ? and date < ?")
    .bind(u, from, toExclusive).first<{ n: number }>())!.n

const carryFor = async (db: D1Database, u: string, week: string, s: BudgetSettings | null) =>
  s ? carryInto(week, s, await spentBetween(db, u, s.anchorWeek, week)) : 0

const summary = async (db: D1Database, u: string, today: string) => {
  const week = weekStart(today), next = addDays(week, 7), first = addDays(week, -49)
  const s = await getSettings(db, u)
  const carry = await carryFor(db, u, week, s)
  const [inc, cat, daily] = await db.batch([
    db.prepare("select coalesce(sum(amount_cents), 0) as n from transactions where user_id = ? and kind = 'income' and date >= ? and date < ?").bind(u, week, next),
    db.prepare(`select t.category_id as categoryId, coalesce(c.name, 'Uncategorized') as name, sum(t.amount_cents) as cents
      from transactions t left join categories c on c.id = t.category_id and c.user_id = t.user_id
      where t.user_id = ? and t.kind = 'expense' and t.date >= ? and t.date < ?
      group by t.category_id order by cents desc`).bind(u, week, next),
    db.prepare("select date, amount_cents from transactions where user_id = ? and kind = 'expense' and date >= ? and date < ?").bind(u, first, next),
  ])
  const weeks = Array.from({ length: 8 }, (_, i) => ({ weekStart: addDays(first, i * 7), spentCents: 0 }))
  for (const r of daily.results as { date: string; amount_cents: number }[]) weeks[Math.floor((Date.parse(r.date) - Date.parse(first)) / (7 * 86_400_000))].spentCents += r.amount_cents
  const spentCents = weeks[7].spentCents
  return {
    weekStart: week,
    weekEnd: addDays(week, 6),
    weeklyBudgetCents: s?.weeklyBudgetCents ?? null,
    carryCents: carry,
    availableCents: s ? available(s, carry, spentCents) : null,
    spentCents,
    incomeCents: (inc.results[0] as { n: number }).n,
    byCategory: cat.results,
    weeks,
  }
}

money.get('/summary', async (c) => c.json(await summary(c.env.DB, c.get('userId'), date(c.req.query('today'), 'today'))))

money.put('/budget', async (c) => {
  const u = c.get('userId')
  const b = await json(c)
  const budget = cents(b.weeklyBudgetCents, 0, 'Weekly budget')
  const today = date(b.today, 'today')
  const week = weekStart(today)
  // Carry into this week under the OLD settings becomes the new anchor, so past weeks keep their price.
  const carry = await carryFor(c.env.DB, u, week, await getSettings(c.env.DB, u))
  await c.env.DB.prepare(`insert into budget_settings (user_id, weekly_budget_cents, anchor_week, anchor_carry_cents) values (?, ?, ?, ?)
    on conflict (user_id) do update set weekly_budget_cents = excluded.weekly_budget_cents, anchor_week = excluded.anchor_week, anchor_carry_cents = excluded.anchor_carry_cents`)
    .bind(u, budget, week, carry).run()
  return c.json(await summary(c.env.DB, u, today))
})

export default money
