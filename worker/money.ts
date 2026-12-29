import { Hono } from 'hono'
import { requireUser } from './auth.ts'
import { addDays, available, carryInto, reconcile, weekStart, type BudgetSettings } from './budget.ts'

const money = new Hono<{ Bindings: Env; Variables: { userId: string } }>()

money.use('*', requireUser)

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
const seedCategories = async (db: D1Database, u: string) => {
  if (!(await db.prepare('select 1 from categories where user_id = ? limit 1').bind(u).first()))
    await db.batch(DEFAULT_CATEGORIES.map((n) => db.prepare('insert or ignore into categories (user_id, name) values (?, ?)').bind(u, n)))
}

money.get('/categories', async (c) => {
  const u = c.get('userId')
  await seedCategories(c.env.DB, u)
  const { results } = await c.env.DB.prepare('select id, name from categories where user_id = ? order by id').bind(u).all<{ id: number; name: string }>()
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

// Savings isn't spending: expenses in the user's 'Savings' category stay out of budget math. Each use binds the user id once.
const SAVINGS = "(select id from categories where user_id = ? and name = 'Savings')"
const NOT_SAVINGS = `coalesce(category_id, 0) <> coalesce(${SAVINGS}, -1)`

const spentBetween = async (db: D1Database, u: string, from: string, toExclusive: string) =>
  (await db.prepare(`select coalesce(sum(amount_cents), 0) as n from transactions where user_id = ? and kind = 'expense' and date >= ? and date < ? and ${NOT_SAVINGS}`)
    .bind(u, from, toExclusive, u).first<{ n: number }>())!.n

const carryFor = async (db: D1Database, u: string, week: string, s: BudgetSettings | null) =>
  s ? carryInto(week, s, await spentBetween(db, u, s.anchorWeek, week)) : 0

export const summary = async (db: D1Database, u: string, today: string) => {
  const week = weekStart(today), next = addDays(week, 7), first = addDays(week, -49)
  const s = await getSettings(db, u)
  const carry = await carryFor(db, u, week, s)
  const [inc, cat, daily, saved] = await db.batch([
    db.prepare("select coalesce(sum(amount_cents), 0) as n from transactions where user_id = ? and kind = 'income' and date >= ? and date < ?").bind(u, week, next),
    db.prepare(`select t.category_id as categoryId, coalesce(c.name, 'Uncategorized') as name, sum(t.amount_cents) as cents
      from transactions t left join categories c on c.id = t.category_id and c.user_id = t.user_id
      where t.user_id = ? and t.kind = 'expense' and t.date >= ? and t.date < ? and ${NOT_SAVINGS.replace('category_id', 't.category_id')}
      group by t.category_id order by cents desc`).bind(u, week, next, u),
    db.prepare(`select date, amount_cents from transactions where user_id = ? and kind = 'expense' and date >= ? and date < ? and ${NOT_SAVINGS}`).bind(u, first, next, u),
    db.prepare(`select coalesce(sum(amount_cents), 0) as n from transactions where user_id = ? and kind = 'expense' and category_id = ${SAVINGS}`).bind(u, u),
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
    savedCents: (saved.results[0] as { n: number }).n,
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
  await (await anchorStmt(c.env.DB, u, budget, today, await getSettings(c.env.DB, u))).run()
  return c.json(await summary(c.env.DB, u, today))
})

const UPSERT = `insert into budget_settings (user_id, weekly_budget_cents, anchor_week, anchor_carry_cents) values (?, ?, ?, ?)
  on conflict (user_id) do update set weekly_budget_cents = excluded.weekly_budget_cents, anchor_week = excluded.anchor_week, anchor_carry_cents = excluded.anchor_carry_cents`

// Carry into this week under the OLD settings becomes the new anchor, so past weeks keep their price.
const anchorStmt = async (db: D1Database, u: string, budget: number, today: string, old: BudgetSettings | null) => {
  const week = weekStart(today)
  return db.prepare(UPSERT).bind(u, budget, week, await carryFor(db, u, week, old))
}

// ---- prefs ----
const getPrefs = async (db: D1Database, u: string) =>
  (await db.prepare('select savings_pct as savingsPct, pay_weeks as payWeeks from money_prefs where user_id = ?').bind(u).first<{ savingsPct: number; payWeeks: number }>()) ?? { savingsPct: 20, payWeeks: 2 }

money.get('/prefs', async (c) => c.json(await getPrefs(c.env.DB, c.get('userId'))))

money.put('/prefs', async (c) => {
  const u = c.get('userId')
  const b = await json(c)
  const int = (v: unknown, lo: number, hi: number, label: string) =>
    Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : bad(`${label} must be a whole number from ${lo} to ${hi}.`)
  const savingsPct = int(b.savingsPct, 0, 90, 'Savings percent'), payWeeks = int(b.payWeeks, 1, 4, 'Pay weeks')
  await c.env.DB.prepare(`insert into money_prefs (user_id, savings_pct, pay_weeks) values (?, ?, ?)
    on conflict (user_id) do update set savings_pct = excluded.savings_pct, pay_weeks = excluded.pay_weeks`).bind(u, savingsPct, payWeeks).run()
  return c.json({ savingsPct, payWeeks })
})

// ---- payday check-in ----
money.get('/checkins/last', async (c) =>
  c.json(await c.env.DB.prepare('select id, date, paycheck_cents as paycheckCents, balance_cents as balanceCents from checkins where user_id = ? order by id desc limit 1').bind(c.get('userId')).first()))

money.post('/checkins', async (c) => {
  const u = c.get('userId'), db = c.env.DB
  const b = await json(c)
  const d = date(b.date)
  const paycheck = cents(b.paycheckCents, 0, 'Paycheck')
  const balance = Number.isInteger(b.balanceCents) && Math.abs(b.balanceCents as number) <= 10_000_000 ? (b.balanceCents as number) : bad('Balance must be a whole number of cents (max 10000000).')
  await seedCategories(db, u)
  const { savingsPct, payWeeks } = await getPrefs(db, u)
  const prev = await db.prepare('select date, balance_cents as balanceCents, last_tx_id as lastTxId from checkins where user_id = ? order by id desc limit 1')
    .bind(u).first<{ date: string; balanceCents: number; lastTxId: number }>()
  const base = (await db.prepare('select coalesce(max(id), 0) as n from transactions where user_id = ?').bind(u).first<{ n: number }>())!.n
  const old = await getSettings(db, u)

  const savings = Math.round((paycheck * savingsPct) / 100)
  const weekly = paycheck > 0 ? Math.round((paycheck - savings) / payWeeks) : null
  let spent = 0, income = 0
  if (prev) {
    const { results } = await db.prepare('select kind, coalesce(sum(amount_cents), 0) as n from transactions where user_id = ? and id > ? group by kind').bind(u, prev.lastTxId).all<{ kind: string; n: number }>()
    const sum = (k: string) => results.find((r) => r.kind === k)?.n ?? 0
    // The balance CJ enters is before he moves this paycheck's savings out, so this check-in's savings isn't subtracted here.
    ;({ spent, income } = reconcile(prev.balanceCents, sum('income') + paycheck, sum('expense'), balance))
  }

  const stmts: D1PreparedStatement[] = [
    db.prepare("insert or ignore into categories (user_id, name) values (?, 'Savings')").bind(u),
    db.prepare("insert or ignore into categories (user_id, name) values (?, 'Spending')").bind(u),
  ]
  // The check-in row finds its transactions by their (unique within this batch) note, so everything commits together.
  const notes: Record<string, string | null> = { paycheck: null, savings: null, adjust: null }
  const addTx = (key: string, kind: string, amount: number, cat: string | null, note: string) => {
    stmts.push(db.prepare(`insert into transactions (user_id, kind, amount_cents, category_id, note, date)
      values (?, ?, ?, ${cat ? "(select id from categories where user_id = ? and name = '" + cat + "')" : 'null'}, ?, ?)`).bind(u, kind, amount, ...(cat ? [u] : []), note, d))
    notes[key] = note
  }
  if (paycheck > 0) addTx('paycheck', 'income', paycheck, null, 'Paycheck')
  if (savings > 0) addTx('savings', 'expense', savings, 'Savings', 'Moved to savings')
  if (spent > 0) addTx('adjust', 'expense', spent, 'Spending', `Untracked spending since ${prev!.date}`)
  else if (income > 0) addTx('adjust', 'income', income, null, `Untracked income since ${prev!.date}`)
  if (weekly !== null) stmts.push(await anchorStmt(db, u, weekly, d, old))

  const binds: unknown[] = []
  const ref = (key: string) => {
    if (notes[key] === null) return 'null'
    binds.push(u, base, notes[key])
    return '(select max(id) from transactions where user_id = ? and id > ? and note = ?)'
  }
  const [a, e, f] = [ref('paycheck'), ref('savings'), ref('adjust')]
  stmts.push(db.prepare(`insert into checkins (user_id, date, paycheck_cents, balance_cents, income_tx_id, savings_tx_id, adjust_tx_id, prev_budget_json, last_tx_id)
    values (?, ?, ?, ?, ${a}, ${e}, ${f}, ?, (select coalesce(max(id), 0) from transactions where user_id = ?))`)
    // Stored balance = after the savings move, so next time's reconcile starts from what's really left.
    .bind(u, d, paycheck, balance - savings, ...binds, weekly !== null ? JSON.stringify(old) : null, u))
  await db.batch(stmts)

  return c.json({ paycheckCents: paycheck, savingsCents: savings, weeklyBudgetCents: weekly, untrackedSpentCents: spent, untrackedIncomeCents: income, firstCheckin: !prev, summary: await summary(db, u, d) })
})

// prev_budget_json: null = budget untouched; 'null' = there was no budget row before.
money.delete('/checkins/last', async (c) => {
  const u = c.get('userId'), db = c.env.DB
  const last = await db.prepare('select id, income_tx_id as a, savings_tx_id as b, adjust_tx_id as e, prev_budget_json as prevBudget from checkins where user_id = ? order by id desc limit 1')
    .bind(u).first<{ id: number; a: number | null; b: number | null; e: number | null; prevBudget: string | null }>()
  if (!last) return c.json({ error: 'No check-in to undo.' }, 404)
  const stmts = [db.prepare('delete from transactions where user_id = ? and id in (?, ?, ?)').bind(u, last.a, last.b, last.e)]
  if (last.prevBudget !== null) {
    const p = JSON.parse(last.prevBudget) as BudgetSettings | null
    stmts.push(p ? db.prepare(UPSERT).bind(u, p.weeklyBudgetCents, p.anchorWeek, p.anchorCarryCents) : db.prepare('delete from budget_settings where user_id = ?').bind(u))
  }
  stmts.push(db.prepare('delete from checkins where id = ? and user_id = ?').bind(last.id, u))
  await db.batch(stmts)
  return c.body(null, 204)
})

export default money
