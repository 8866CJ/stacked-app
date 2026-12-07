import { Hono } from 'hono'
import { requireUser } from './auth.ts'
import { available } from './recipes.ts'
import { planWeek, SCHOOL } from './mealplan.ts'

const food = new Hono<{ Bindings: Env; Variables: { userId: string } }>()
food.use('*', requireUser)

const SEED_TARGETS = [3200, 170, 90, 420]
// name, serving, cal, protein, fat, carbs, price_cents (Publix/Costco estimates), store
export const SEED_FOODS: [string, string, number, number, number, number, number, 'costco' | 'publix'][] = [
  ['Chicken breast', '4 oz raw', 120, 26, 1.5, 0, 90, 'costco'],
  ['Chicken thighs (boneless)', '4 oz raw', 160, 21, 8, 0, 75, 'costco'],
  ['Chicken nuggets (frozen)', '5 pieces', 230, 13, 14, 13, 90, 'costco'],
  ['Egg', '1 large', 70, 6, 5, 0, 30, 'costco'],
  ['Ground beef 85/15', '4 oz raw', 240, 21, 17, 0, 140, 'costco'],
  ['Hamburger bun', '1 bun', 120, 4, 2, 22, 35, 'publix'],
  ['White rice', '1 cup cooked', 205, 4, 0.4, 45, 20, 'costco'],
  ['Pasta', '2 oz dry', 200, 7, 1, 42, 25, 'publix'],
  ['Bread', '1 slice', 80, 4, 1, 15, 15, 'publix'],
  ['Bagel', '1 bagel', 270, 10, 1.5, 53, 75, 'publix'],
  ['Flour tortilla', '1 large', 210, 5, 5, 36, 30, 'publix'],
  ['Potato', '1 medium', 160, 4, 0, 37, 50, 'publix'],
  ['Fries (frozen)', '3 oz', 130, 2, 5, 20, 30, 'costco'],
  ['Milk 2%', '1 cup', 120, 8, 5, 12, 30, 'costco'],
  ['Peanut butter', '2 tbsp', 190, 7, 16, 7, 20, 'costco'],
  ['Protein bar', '1 bar', 200, 20, 7, 22, 150, 'costco'],
  ['Granola bar', '1 bar', 190, 4, 7, 29, 50, 'costco'],
  ['Broccoli', '1 cup', 30, 2.5, 0.3, 6, 50, 'publix'],
  ['Side salad', '2 cups greens', 20, 1.5, 0, 4, 75, 'publix'],
  ['Apple', '1 medium', 95, 0.5, 0.3, 25, 70, 'publix'],
  ['Green grapes', '1 cup', 105, 1, 0.2, 27, 90, 'publix'],
  [SCHOOL, '1 tray', 650, 30, 22, 82, 325, 'publix'],
]

// Seed once per user, atomically: one batch (= one transaction). The foods insert is a single statement guarded by
// "user has no foods yet" (not targets: the goals API may create the targets row first), so parallel first
// requests can't double-seed and a failure leaves nothing half-done.
// Seed values are our own constants, inlined because D1 caps bound parameters at 100 per statement.
const SEED_VALUES = SEED_FOODS.map((f) => `('${f[0]}', '${f[1]}', ${f.slice(2, 7).join(', ')}, '${f[7]}')`).join(',\n')
food.use('*', async (c, next) => {
  const u = c.get('userId'), db = c.env.DB
  if (!(await db.prepare('select 1 from foods where user_id = ?').bind(u).first())) {
    await db.batch([
      db.prepare(`insert into foods (user_id, name, serving, cal, protein, fat, carbs, price_cents, store)
        select ?, v.* from (values ${SEED_VALUES}) v where not exists (select 1 from foods where user_id = ?)`).bind(u, u),
      db.prepare(`insert into food_prices (user_id, food_id, price_cents, date)
        select user_id, id, price_cents, '2000-01-01' from foods where user_id = ? and not exists (select 1 from food_prices where user_id = ?)`).bind(u, u),
      db.prepare('insert or ignore into nutrition_targets (user_id, cal, protein, fat, carbs) values (?, ?, ?, ?, ?)').bind(u, ...SEED_TARGETS),
    ])
  }
  await next()
})

class BadInput extends Error {}
const bad = (msg: string): never => {
  throw new BadInput(msg)
}
food.onError((e, c) => (e instanceof BadInput ? c.json({ error: e.message }, 400) : (console.error(e), c.json({ error: 'Server error.' }, 500))))

const MEALS = ['breakfast', 'lunch', 'snack', 'dinner', 'late']
const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v
const date = (v: unknown, label = 'date') => (isDate(v) ? v : bad(`${label} must be a real date like 2026-12-07.`))
const num = (v: unknown, min: number, max: number, label: string, int = false) =>
  typeof v === 'number' && v >= min && v <= max && (!int || Number.isInteger(v)) ? v : bad(`${label} must be ${int ? 'a whole number' : 'a number'} from ${min} to ${max}.`)
const text = (v: unknown, max: number, label: string) => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s.length >= 1 && s.length <= max ? s : bad(`${label} must be 1-${max} characters.`)
}
const meal = (v: unknown) => (typeof v === 'string' && MEALS.includes(v) ? v : bad('Pick a valid meal.'))
const paidBy = (v: unknown) => (v === 'me' || v === 'family' ? v : bad('paidBy must be me or family.'))
const servings = (v: unknown) => num(v, 0.25, 20, 'Servings')
const json = async (c: { req: { json: () => Promise<unknown> } }) => {
  const b = await c.req.json().catch(() => null)
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : bad('Send a JSON object.')
}
const id = (v: string) => (/^\d+$/.test(v) ? Number(v) : -1)
const today = () => new Date().toISOString().slice(0, 10)
const r1 = (n: number) => Math.round(n * 10) / 10

// ---- pure math ----
export type Item = { paidBy: string; logged: boolean; cal: number; protein: number; fat: number; carbs: number; costCents: number }
export const scale = (f: { cal: number; protein: number; fat: number; carbs: number; priceCents: number }, n: number) => ({
  cal: Math.round(f.cal * n), protein: r1(f.protein * n), fat: r1(f.fat * n), carbs: r1(f.carbs * n), costCents: Math.round(f.priceCents * n),
})
export const itemTotals = (items: Item[]) => {
  const t = { cal: 0, protein: 0, fat: 0, carbs: 0, costCents: 0, myCostCents: 0, unloggedMyCostCents: 0 }
  for (const i of items) {
    t.cal += i.cal; t.protein += i.protein; t.fat += i.fat; t.carbs += i.carbs; t.costCents += i.costCents
    if (i.paidBy === 'me') {
      t.myCostCents += i.costCents
      if (!i.logged) t.unloggedMyCostCents += i.costCents
    }
  }
  return { ...t, cal: Math.round(t.cal), protein: r1(t.protein), fat: r1(t.fat), carbs: r1(t.carbs) }
}

// ---- foods ----
const FOOD = 'id, name, serving, cal, protein, fat, carbs, price_cents as priceCents'
const FIELDS: Record<string, string> = { name: 'name', serving: 'serving', cal: 'cal', protein: 'protein', fat: 'fat', carbs: 'carbs', priceCents: 'price_cents' }
const foodField = (k: string, v: unknown) =>
  k === 'name' ? text(v, 60, 'Name') : k === 'serving' ? text(v, 40, 'Serving') : k === 'priceCents' ? num(v, 0, 100000, 'Price', true) : num(v, 0, 5000, k)

food.get('/foods', async (c) => {
  // r = this user's prices ranked newest first; rank 2 = the price before the current one
  const { results } = await c.env.DB.prepare(`with r as (select food_id, price_cents, date, row_number() over (partition by food_id order by date desc) as rn from food_prices where user_id = ?1)
    select f.id, f.name, f.serving, f.cal, f.protein, f.fat, f.carbs, f.price_cents as priceCents, r2.price_cents as prevPriceCents, r1.date as priceChangedOn
    from foods f left join r r2 on r2.food_id = f.id and r2.rn = 2 left join r r1 on r1.food_id = f.id and r1.rn = 1 and r2.food_id is not null
    where f.user_id = ?1 and f.archived = 0 order by f.name collate nocase`).bind(c.get('userId')).all()
  return c.json(results)
})

food.post('/foods', async (c) => {
  const b = await json(c)
  const v = Object.keys(FIELDS).map((k) => foodField(k, b[k]))
  const u = c.get('userId')
  const [ins] = await c.env.DB.batch([
    c.env.DB.prepare(`insert into foods (user_id, name, serving, cal, protein, fat, carbs, price_cents) values (?, ?, ?, ?, ?, ?, ?, ?) returning ${FOOD}`).bind(u, ...v),
    c.env.DB.prepare("insert into food_prices (user_id, food_id, price_cents, date) values (?, last_insert_rowid(), ?, '2000-01-01')").bind(u, v[6]),
  ])
  return c.json(ins.results[0], 201)
})

food.patch('/foods/:id', async (c) => {
  const b = await json(c)
  const keys = Object.keys(FIELDS).filter((k) => b[k] !== undefined)
  if (!keys.length) bad('Nothing to change.')
  const vals = keys.map((k) => foodField(k, b[k])), d = b.date === undefined ? today() : date(b.date)
  const u = c.get('userId'), fid = id(c.req.param('id'))
  const cur = await c.env.DB.prepare('select price_cents as p from foods where id = ? and user_id = ? and archived = 0').bind(fid, u).first<{ p: number }>()
  if (!cur) return c.json({ error: 'Food not found.' }, 404)
  const np = b.priceCents as number | undefined
  const [upd] = await c.env.DB.batch([
    c.env.DB.prepare(`update foods set ${keys.map((k) => FIELDS[k] + ' = ?').join(', ')} where id = ? and user_id = ? returning ${FOOD}`).bind(...vals, fid, u),
    ...(np !== undefined && np !== cur.p
      ? [c.env.DB.prepare('insert into food_prices (user_id, food_id, price_cents, date) values (?, ?, ?, ?) on conflict (food_id, date) do update set price_cents = excluded.price_cents').bind(u, fid, np, d)]
      : []),
  ])
  return c.json(upd.results[0])
})

food.get('/foods/:id/prices', async (c) => {
  const u = c.get('userId'), fid = id(c.req.param('id'))
  const [f, rows] = await c.env.DB.batch([
    c.env.DB.prepare('select 1 from foods where id = ? and user_id = ?').bind(fid, u),
    c.env.DB.prepare('select date, price_cents as priceCents from food_prices where food_id = ? and user_id = ? order by date desc').bind(fid, u),
  ])
  return f.results.length ? c.json(rows.results) : c.json({ error: 'Food not found.' }, 404)
})

food.delete('/foods/:id', async (c) => {
  const r = await c.env.DB.prepare('update foods set archived = 1 where id = ? and user_id = ? and archived = 0').bind(id(c.req.param('id')), c.get('userId')).run()
  return r.meta.changes ? c.body(null, 204) : c.json({ error: 'Food not found.' }, 404)
})

// ---- targets ----
const TARGETS = 'cal, protein, fat, carbs'
food.get('/targets', async (c) => c.json(await c.env.DB.prepare(`select ${TARGETS} from nutrition_targets where user_id = ?`).bind(c.get('userId')).first()))

food.put('/targets', async (c) => {
  const b = await json(c)
  const v = [num(b.cal, 1000, 6000, 'Calories', true), num(b.protein, 0, 1000, 'Protein', true), num(b.fat, 0, 1000, 'Fat', true), num(b.carbs, 0, 1000, 'Carbs', true)]
  const row = await c.env.DB.prepare(`update nutrition_targets set cal = ?, protein = ?, fat = ?, carbs = ? where user_id = ? returning ${TARGETS}`).bind(...v, c.get('userId')).first()
  return c.json(row)
})

// ---- plan items ----
type Row = { id: number; meal: string; foodId: number; name: string; serving: string; servings: number; paidBy: string; logged: number; cal: number; protein: number; fat: number; carbs: number; priceCents: number; recipe: string | null }
// price in effect on the item's date (falls back to the current price)
const PRICE_AT = `coalesce((select fp.price_cents from food_prices fp where fp.food_id = f.id and fp.date <= p.date order by fp.date desc limit 1), f.price_cents)`
const ITEM = `select p.id, p.meal, p.food_id as foodId, f.name, f.serving, p.servings, p.paid_by as paidBy, p.logged, p.recipe,
  f.cal, f.protein, f.fat, f.carbs, ${PRICE_AT} as priceCents from plan_items p join foods f on f.id = p.food_id`
const toItem = (r: Row) => {
  const { priceCents: _, ...rest } = r
  return { ...rest, logged: !!r.logged, ...scale(r, r.servings) }
}
const getItem = async (db: D1Database, u: string, iid: number) => {
  const r = await db.prepare(`${ITEM} where p.id = ? and p.user_id = ?`).bind(iid, u).first<Row>()
  return r && toItem(r)
}

food.get('/day', async (c) => {
  const u = c.get('userId'), d = date(c.req.query('date'))
  const [t, rows] = await c.env.DB.batch([
    c.env.DB.prepare(`select ${TARGETS} from nutrition_targets where user_id = ?`).bind(u),
    c.env.DB.prepare(`${ITEM} where p.user_id = ? and p.date = ?
      order by case p.meal when 'breakfast' then 0 when 'lunch' then 1 when 'snack' then 2 when 'dinner' then 3 else 4 end, p.id`).bind(u, d),
  ])
  const items = (rows.results as Row[]).map(toItem)
  return c.json({ date: d, targets: t.results[0], items, totals: itemTotals(items) })
})

food.post('/items', async (c) => {
  const u = c.get('userId'), b = await json(c)
  const d = date(b.date), m = meal(b.meal), s = servings(b.servings), p = b.paidBy === undefined ? 'family' : paidBy(b.paidBy)
  if (!Number.isInteger(b.foodId) || !(await c.env.DB.prepare('select 1 from foods where id = ? and user_id = ? and archived = 0').bind(b.foodId, u).first())) bad('Pick a valid food.')
  const row = await c.env.DB.prepare('insert into plan_items (user_id, date, meal, food_id, servings, paid_by) values (?, ?, ?, ?, ?, ?) returning id')
    .bind(u, d, m, b.foodId, s, p).first<{ id: number }>()
  return c.json(await getItem(c.env.DB, u, row!.id), 201)
})

food.patch('/items/:id', async (c) => {
  const u = c.get('userId'), iid = id(c.req.param('id')), b = await json(c)
  const sets: string[] = [], vals: unknown[] = []
  const add = (col: string, v: unknown) => {
    sets.push(`${col} = ?`)
    vals.push(v)
  }
  if (b.servings !== undefined) add('servings', servings(b.servings))
  if (b.paidBy !== undefined) add('paid_by', paidBy(b.paidBy))
  if (b.meal !== undefined) add('meal', meal(b.meal))
  if (!sets.length) bad('Nothing to change.')
  const r = await c.env.DB.prepare(`update plan_items set ${sets.join(', ')} where id = ? and user_id = ?`).bind(...vals, iid, u).run()
  return r.meta.changes ? c.json(await getItem(c.env.DB, u, iid)) : c.json({ error: 'Item not found.' }, 404)
})

food.delete('/items/:id', async (c) => {
  const r = await c.env.DB.prepare('delete from plan_items where id = ? and user_id = ?').bind(id(c.req.param('id')), c.get('userId')).run()
  return r.meta.changes ? c.body(null, 204) : c.json({ error: 'Item not found.' }, 404)
})

food.post('/copy', async (c) => {
  const u = c.get('userId'), b = await json(c)
  const from = date(b.from, 'from'), to = date(b.to, 'to')
  const count = (d: string) => c.env.DB.prepare('select count(*) as n from plan_items where user_id = ? and date = ?').bind(u, d).first<{ n: number }>().then((r) => r!.n)
  if (!(await count(from))) bad('Nothing to copy from that day.')
  if (await count(to)) bad('That day already has meals.')
  const r = await c.env.DB.prepare(`insert into plan_items (user_id, date, meal, food_id, servings, paid_by, recipe)
    select user_id, ?, meal, food_id, servings, paid_by, recipe from plan_items where user_id = ? and date = ? order by id`).bind(to, u, from).run()
  return c.json({ copied: r.meta.changes }, 201)
})

food.post('/log-to-money', async (c) => {
  const u = c.get('userId'), d = date((await json(c)).date)
  const n = (await c.env.DB.prepare(`select coalesce(sum(cast(round(${PRICE_AT} * p.servings) as integer)), 0) as n from plan_items p join foods f on f.id = p.food_id
    where p.user_id = ? and p.date = ? and p.paid_by = 'me' and p.logged = 0`).bind(u, d).first<{ n: number }>())!.n
  if (!n) bad('Nothing to log for that day.')
  await c.env.DB.batch([
    c.env.DB.prepare("insert into transactions (user_id, kind, amount_cents, category_id, note, date) values (?, 'expense', ?, (select id from categories where user_id = ? and name = 'Food'), ?, ?)")
      .bind(u, n, u, `Meals ${d}`, d),
    c.env.DB.prepare("update plan_items set logged = 1 where user_id = ? and date = ? and paid_by = 'me' and logged = 0").bind(u, d),
  ])
  return c.json({ amountCents: n })
})

food.get('/grocery', async (c) => {
  const u = c.get('userId'), from = date(c.req.query('from'), 'from'), to = date(c.req.query('to'), 'to')
  const days = (Date.parse(to) - Date.parse(from)) / 864e5 + 1
  if (days < 1 || days > 31) bad('Range must be 1-31 days, with to on or after from.')
  const { results } = await c.env.DB.prepare(`select foodId, name, serving, store, round(sum(servings), 2) as servings, sum(c) as costCents, sum(case when paid_by = 'me' then c else 0 end) as myCostCents,
      exists (select 1 from grocery_checks g where g.user_id = ?1 and g.list_from = ?2 and g.food_id = foodId) as checked from (
      select f.id as foodId, f.name, f.serving, f.store, p.servings, p.paid_by, cast(round(${PRICE_AT} * p.servings) as integer) as c
      from plan_items p join foods f on f.id = p.food_id where p.user_id = ?1 and p.date between ?2 and ?3)
    group by foodId order by name collate nocase`).bind(u, from, to).all<{ name: string; costCents: number; myCostCents: number; checked: number }>()
  const sum = (k: 'costCents' | 'myCostCents') => results.reduce((a, r) => a + r[k], 0)
  // the school lunch is bought at school: it counts toward cost but isn't on the shopping list
  return c.json({ from, to, items: results.filter((r) => r.name !== SCHOOL).map((r) => ({ ...r, checked: !!r.checked })), totals: { costCents: sum('costCents'), myCostCents: sum('myCostCents') } })
})

// ---- recipes + auto plan ----
const userFoods = async (db: D1Database, u: string) =>
  (await db.prepare('select id, name, cal, protein, fat, carbs from foods where user_id = ? and archived = 0').bind(u).all<{ id: number; name: string; cal: number; protein: number; fat: number; carbs: number }>()).results

food.get('/recipes', async (c) => {
  const foods = await userFoods(c.env.DB, c.get('userId')), by = new Map(foods.map((f) => [f.name, f]))
  return c.json(available(new Set(by.keys())).map((rc) => {
    const s = { cal: 0, protein: 0, fat: 0, carbs: 0 }
    for (const x of rc.components) for (const k of Object.keys(s) as (keyof typeof s)[]) s[k] += by.get(x.food)![k] * x.servings
    return { ...rc, cal: Math.round(s.cal), protein: r1(s.protein), fat: r1(s.fat), carbs: r1(s.carbs) }
  }))
})

food.post('/plan-week', async (c) => {
  const u = c.get('userId'), b = await json(c), ws = date(b.weekStart, 'weekStart')
  if (new Date(ws + 'T00:00:00Z').getUTCDay() !== 1) bad('weekStart must be a Monday.')
  const we = new Date(Date.parse(ws) + 6 * 864e5).toISOString().slice(0, 10)
  if (typeof b.replace !== 'boolean') bad('replace must be true or false.')
  const [foods, t, n] = await Promise.all([
    userFoods(c.env.DB, u),
    c.env.DB.prepare('select cal, protein from nutrition_targets where user_id = ?').bind(u).first<{ cal: number; protein: number }>(),
    c.env.DB.prepare('select count(*) as n from plan_items where user_id = ? and date between ? and ?').bind(u, ws, we).first<{ n: number }>(),
  ])
  if (n!.n && !b.replace) return c.json({ error: 'This week already has meals.' }, 409)
  const { items } = planWeek({ weekStart: ws, foods, targets: t!, recipes: available(new Set(foods.map((f) => f.name))) })
  if (!items.length) bad('Add some foods first.')
  // values are our own ids/numbers/constants (D1 caps bound params at 100 per statement)
  const values = items.map((i) => `('${i.date}', '${i.meal}', ${i.foodId}, ${i.servings}, '${i.paidBy}', ${i.recipe ? `'${i.recipe}'` : 'null'})`).join(', ')
  await c.env.DB.batch([
    c.env.DB.prepare('delete from plan_items where user_id = ? and date between ? and ?').bind(u, ws, we),
    c.env.DB.prepare(`insert into plan_items (user_id, date, meal, food_id, servings, paid_by, recipe) select ?, v.* from (values ${values}) v`).bind(u),
  ])
  return c.json({ days: 7, items: items.length }, 201)
})

food.put('/grocery/check', async (c) => {
  const u = c.get('userId'), b = await json(c), from = date(b.from, 'from')
  if (typeof b.checked !== 'boolean') bad('checked must be true or false.')
  if (!Number.isInteger(b.foodId) || !(await c.env.DB.prepare('select 1 from foods where id = ? and user_id = ?').bind(b.foodId, u).first())) bad('Pick a valid food.')
  await c.env.DB.prepare(b.checked ? 'insert or ignore into grocery_checks (user_id, list_from, food_id) values (?, ?, ?)' : 'delete from grocery_checks where user_id = ? and list_from = ? and food_id = ?').bind(u, from, b.foodId).run()
  return c.body(null, 204)
})

export default food
