import { Hono } from 'hono'
import { requireUser } from './auth.ts'
import { EAT_OUT } from './eatout.ts'
import { available, DEFAULT_USUALS, RECIPES, type MealName } from './recipes.ts'
import { FAMILY, planWeek, SCHOOL } from './mealplan.ts'
import { cheaper, leftAt, PACKS, perServing, type Buy, type BuyRow, type Macros, type Pack, type Store } from './packs.ts'
import { nyNow } from './today.ts'

const food = new Hono<{ Bindings: Env; Variables: { userId: string } }>()
food.use('*', requireUser)

const SEED_TARGETS = [3200, 170, 90, 420]
type Seed = [name: string, serving: string, cal: number, protein: number, fat: number, carbs: number, cents: number, store: Store]
// Typical numbers, used when a product has no label we trust. Price and store only count for foods without a package.
const TYPICAL: Seed[] = [
  ['Chicken breast', '4 oz raw', 120, 26, 1.5, 0, 75, 'costco'],
  ['Chicken thighs (boneless)', '4 oz raw', 160, 21, 8, 0, 82, 'costco'],
  ['Chicken nuggets (frozen)', '5 pieces', 230, 13, 14, 13, 85, 'publix'],
  ['Egg', '1 large', 70, 6, 5, 0, 15, 'costco'],
  ['Ground beef 85/15', '4 oz raw', 240, 21, 17, 0, 139, 'costco'],
  ['Hamburger bun', '1 bun', 120, 4, 2, 22, 29, 'publix'],
  ['White rice', '1 cup cooked', 205, 4, 0.4, 45, 13, 'publix'],
  ['Pasta', '2 oz dry', 200, 7, 1, 42, 16, 'publix'],
  ['Bread', '1 slice', 80, 4, 1, 15, 14, 'publix'],
  ['Bagel', '1 bagel', 270, 10, 1.5, 53, 62, 'costco'],
  ['Flour tortilla', '1 large', 210, 5, 5, 36, 19, 'costco'],
  ['Potato', '1 medium', 160, 4, 0, 37, 31, 'costco'],
  ['Fries (frozen)', '3 oz', 130, 2, 5, 20, 24, 'costco'],
  ['Milk 2%', '1 cup', 120, 8, 5, 12, 18, 'costco'],
  ['Peanut butter', '2 tbsp', 190, 7, 16, 7, 14, 'publix'],
  ['Protein bar', '1 bar', 200, 20, 7, 22, 115, 'costco'],
  ['Granola bar', '1 pouch (2 bars)', 190, 4, 7, 29, 31, 'costco'],
  ['Broccoli', '1 cup', 30, 2.5, 0.3, 6, 63, 'publix'],
  ['Side salad', '2 cups greens', 20, 1.5, 0, 4, 83, 'costco'],
  ['Apple', '1 medium', 95, 0.5, 0.3, 25, 55, 'costco'],
  ['Green grapes', '1 cup', 105, 1, 0.2, 27, 78, 'costco'],
  [SCHOOL, '1 tray', 650, 30, 22, 82, 325, 'publix'],
  ['Precooked bacon', '2 strips', 70, 5, 5.5, 0, 75, 'costco'],
  ['Bacon crumbles', '2 tbsp', 50, 6, 3, 0, 22, 'costco'],
  ['White cheddar', '1 slice', 80, 5, 6.5, 0, 30, 'costco'],
  ['Shredded Mexican cheese', '1/4 cup', 110, 6, 9, 1, 17, 'costco'],
  [FAMILY, '1 plate', 800, 40, 32, 88, 0, 'publix'],
]
/** The foods as they start out: the cheaper store's real product. */
export const SEED_FOODS = TYPICAL.map((f): Seed => {
  const b = PACKS[f[0]]
  if (!b) return f
  const s = cheaper(b, 4), n = b[s].per
  return [f[0], f[1], n?.cal ?? f[2], n?.protein ?? f[3], n?.fat ?? f[4], n?.carbs ?? f[5], perServing(b), s]
})

// Seed once per user, atomically: one batch (= one transaction). The foods insert is a single statement guarded by
// "user has no foods yet" (not targets: the goals API may create the targets row first), so parallel first
// requests can't double-seed and a failure leaves nothing half-done.
// Seed values are our own constants, inlined because D1 caps bound parameters at 100 per statement.
const SEED_VALUES = SEED_FOODS.map((f) => `('${f[0]}', '${f[1]}', ${f.slice(2, 7).join(', ')}, '${f[7]}')`).join(',\n')
export const seedFoods = async (db: D1Database, u: string) => {
  if (!(await db.prepare('select 1 from foods where user_id = ?').bind(u).first())) {
    await db.batch([
      db.prepare(`insert into foods (user_id, name, serving, cal, protein, fat, carbs, price_cents, store)
        select ?, v.* from (values ${SEED_VALUES}) v where not exists (select 1 from foods where user_id = ?)`).bind(u, u),
      db.prepare(`insert into food_prices (user_id, food_id, price_cents, date)
        select user_id, id, price_cents, '2000-01-01' from foods where user_id = ? and not exists (select 1 from food_prices where user_id = ?)`).bind(u, u),
      db.prepare('insert or ignore into nutrition_targets (user_id, cal, protein, fat, carbs) values (?, ?, ?, ?, ?)').bind(u, ...SEED_TARGETS),
    ])
  }
}
food.use('*', async (c, next) => {
  await seedFoods(c.env.DB, c.get('userId'))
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

// Before a food's numbers change: meals from past days, and meals already ticked, keep the ones they were eaten with.
const freeze = (db: D1Database, u: string, fid: number) => db.prepare(`update plan_items set (cal, protein, fat, carbs) = (select cal, protein, fat, carbs from foods where id = ?2)
  where user_id = ?1 and food_id = ?2 and cal is null
  and (date < ?3 or exists (select 1 from meal_checks m where m.user_id = ?1 and m.date = plan_items.date and m.meal = plan_items.meal))`).bind(u, fid, nyNow().date)

// ---- real products: the baseline in packs.ts, with CJ's own product or price on top ----
type Own = { foodId: number; store: Store; product: string | null; upc: string | null; size: string | null; servings: number | null; cents: number | null; confirmedOn: string | null } & { [k in keyof Macros]: number | null }
type Mine = Pack & { per: Macros; generic: boolean; upc: string | null; confirmedOn: string | null }
const OWN = 'select food_id as foodId, store, product, upc, size, servings, price_cents as cents, confirmed_on as confirmedOn, cal, protein, fat, carbs from food_products where user_id = ?'
const buyOf = (f: { id: number; name: string }, own: Own[]): (Buy & Record<Store, Mine>) | null => {
  const base = Object.hasOwn(PACKS, f.name) ? PACKS[f.name] : null
  if (!base) return null
  const [, , cal, protein, fat, carbs] = TYPICAL.find((x) => x[0] === f.name)! // typical numbers, for a product with no label
  const merge = (s: Store): Mine => {
    const o = own.find((x) => x.foodId === f.id && x.store === s), b = base[s]
    return {
      ...b, product: o?.product ?? b.product, size: o?.size ?? b.size, servings: o?.servings ?? b.servings, cents: o?.cents ?? b.cents,
      per: o && o.cal !== null ? { cal: o.cal, protein: o.protein!, fat: o.fat!, carbs: o.carbs! } : b.per ?? { cal, protein, fat, carbs }, generic: !b.per && (!o || o.cal === null), upc: o?.upc ?? null, 
      // a baseline price only counts as real for the baseline product
      confirmedOn: o?.confirmedOn ?? (o?.product ? null : b.checked ?? null),
    }
  }
  return { ...base, costco: merge('costco'), publix: merge('publix') }
}
/** Buy this food at `s` from now on: its price and nutrition follow that store's product. */
const useStore = async (db: D1Database, u: string, f: { id: number; name: string }, s: Store, from: string) => {
  const b = buyOf(f, (await db.prepare(OWN).bind(u).all<Own>()).results), x = b?.[s]
  if (!x) return void (await db.prepare('update foods set store = ?, store_pinned = 1 where id = ? and user_id = ?').bind(s, f.id, u).run())
  const cents = Math.round(x.cents / x.servings), n = x.per
  await db.batch([
    freeze(db, u, f.id),
    db.prepare('update foods set cal = ?, protein = ?, fat = ?, carbs = ? where id = ? and user_id = ?').bind(n.cal, n.protein, n.fat, n.carbs, f.id, u),
    db.prepare('update foods set store = ?, store_pinned = 1, price_cents = ? where id = ? and user_id = ?').bind(s, cents, f.id, u),
    db.prepare('insert into food_prices (user_id, food_id, price_cents, date) values (?, ?, ?, ?) on conflict (food_id, date) do update set price_cents = excluded.price_cents').bind(u, f.id, cents, from),
  ])
}

food.get('/foods', async (c) => {
  // r = this user's prices ranked newest first; rank 2 = the price before the current one
  const [{ results }, own] = await c.env.DB.batch([c.env.DB.prepare(`with r as (select food_id, price_cents, date, row_number() over (partition by food_id order by date desc) as rn from food_prices where user_id = ?1)
    select f.id, f.name, f.serving, f.cal, f.protein, f.fat, f.carbs, f.price_cents as priceCents, r2.price_cents as prevPriceCents, r1.date as priceChangedOn, f.store
    from foods f left join r r2 on r2.food_id = f.id and r2.rn = 2 left join r r1 on r1.food_id = f.id and r1.rn = 1 and r2.food_id is not null
    where f.user_id = ?1 and f.archived = 0 order by f.name collate nocase`).bind(c.get('userId')), c.env.DB.prepare(OWN).bind(c.get('userId'))])
  return c.json((results as { id: number; name: string; store: Store }[]).map((f) => {
    const x = buyOf(f, own.results as Own[])?.[f.store]
    return { ...f, product: x?.product ?? null, confirmedOn: x?.confirmedOn ?? null }
  }))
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
  const res = await c.env.DB.batch([
    ...(keys.some((k) => ['cal', 'protein', 'fat', 'carbs'].includes(k)) ? [freeze(c.env.DB, u, fid)] : []),
    c.env.DB.prepare(`update foods set ${keys.map((k) => FIELDS[k] + ' = ?').join(', ')} where id = ? and user_id = ? returning ${FOOD}`).bind(...vals, fid, u),
    ...(np !== undefined && np !== cur.p
      ? [c.env.DB.prepare('insert into food_prices (user_id, food_id, price_cents, date) values (?, ?, ?, ?) on conflict (food_id, date) do update set price_cents = excluded.price_cents').bind(u, fid, np, d)]
      : []),
  ])
  return c.json(res.find((x) => x.results.length)!.results[0])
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
  coalesce(p.cal, f.cal) as cal, coalesce(p.protein, f.protein) as protein, coalesce(p.fat, f.fat) as fat, coalesce(p.carbs, f.carbs) as carbs, ${PRICE_AT} as priceCents from plan_items p join foods f on f.id = p.food_id`
const toItem = (r: Row) => {
  const { priceCents: _, ...rest } = r
  return { ...rest, logged: !!r.logged, ...scale(r, r.servings) }
}
const getItem = async (db: D1Database, u: string, iid: number) => {
  const r = await db.prepare(`${ITEM} where p.id = ? and p.user_id = ?`).bind(iid, u).first<Row>()
  return r && toItem(r)
}

// ---- day ----
const TITLES: Record<MealName, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'After-school snack', dinner: 'Dinner', late: 'Late snack' }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const label = (r: Row) => (r.recipe && !r.recipe.startsWith('out:') && RECIPES.find((x) => x.id === r.recipe)?.name) || (r.name === 'Milk 2%' ? 'milk' : r.name.replace(' (estimate)', ''))

export const getDay = async (db: D1Database, u: string, d: string) => {
  const [t, rows, checks, foods] = await db.batch([
    db.prepare(`select ${TARGETS} from nutrition_targets where user_id = ?`).bind(u),
    db.prepare(`${ITEM} where p.user_id = ? and p.date = ?
      order by case p.meal when 'breakfast' then 0 when 'lunch' then 1 when 'snack' then 2 when 'dinner' then 3 else 4 end, p.id`).bind(u, d),
    db.prepare('select meal from meal_checks where user_id = ? and date = ?').bind(u, d),
    db.prepare('select name from foods where user_id = ? and archived = 0').bind(u),
  ])
  const raw = rows.results as Row[], items = raw.map(toItem)
  const checked = new Set((checks.results as { meal: string }[]).map((x) => x.meal))
  const meals = (Object.keys(TITLES) as MealName[]).flatMap((m) => {
    const mine = raw.filter((r) => r.meal === m)
    if (!mine.length) return []
    const total = itemTotals(items.filter((i) => i.meal === m))
    return [{ meal: m, title: TITLES[m], name: cap([...new Set(mine.map(label))].join(' + ')), recipe: mine[0].recipe, cal: total.cal, protein: total.protein, eaten: checked.has(m) }]
  })
  const { cal, protein, fat, carbs } = itemTotals(items.filter((i) => checked.has(i.meal)))
  // one dinner to suggest, a different one each day; nuggets are a treat, only in 1 of 3 weeks
  const day = Date.parse(d) / 864e5
  const dinners = available(new Set((foods.results as { name: string }[]).map((f) => f.name)))
    .filter((r) => r.meals.includes('dinner') && (r.id !== 'nuggets-fries' || Math.floor(day / 7) % 3 === 0))
  return {
    date: d, targets: t.results[0] as { cal: number; protein: number; fat: number; carbs: number }, items, totals: itemTotals(items),
    meals, eaten: { cal, protein, fat, carbs }, dinnerIdea: dinners[day % dinners.length]?.id ?? null,
  }
}

food.get('/day', async (c) => c.json(await getDay(c.env.DB, c.get('userId'), date(c.req.query('date')))))

food.put('/eaten', async (c) => {
  const u = c.get('userId'), b = await json(c), d = date(b.date), m = meal(b.meal)
  if (typeof b.eaten !== 'boolean') bad('eaten must be true or false.')
  await (b.eaten
    // only a meal that has food can be checked
    ? c.env.DB.prepare('insert or ignore into meal_checks (user_id, date, meal) select ?1, ?2, ?3 where exists (select 1 from plan_items where user_id = ?1 and date = ?2 and meal = ?3)')
    : c.env.DB.prepare('delete from meal_checks where user_id = ? and date = ? and meal = ?')
  ).bind(u, d, m).run()
  return c.body(null, 204)
})

// A bought meal from the library; a missing one tells the user instead of silently planning nothing.
const libraryFood = async (db: D1Database, u: string, name: string) =>
  (await db.prepare('select id from foods where user_id = ? and name = ? and archived = 0 order by id').bind(u, name).first<{ id: number }>())?.id ??
  bad(`Add a food named "${name}" to your foods first.`)

// Eat-out foods are kept archived: hidden from the library, pickers and planner, still shown on the day.
const eatOutFood = async (db: D1Database, u: string, o: (typeof EAT_OUT)[number]) => {
  const name = `${o.place}: ${o.name}`
  const have = await db.prepare('select id from foods where user_id = ? and name = ?').bind(u, name).first<{ id: number }>()
  if (have) return have.id
  const [ins] = await db.batch([
    db.prepare("insert into foods (user_id, name, serving, cal, protein, fat, carbs, price_cents, archived) values (?, ?, '1 meal', ?, ?, ?, ?, 0, 1) returning id").bind(u, name, o.cal, o.protein, o.fat, o.carbs),
    db.prepare("insert into food_prices (user_id, food_id, price_cents, date) values (?, last_insert_rowid(), 0, '2000-01-01')").bind(u),
  ])
  return (ins.results[0] as { id: number }).id
}

food.put('/meal', async (c) => {
  const u = c.get('userId'), db = c.env.DB, b = await json(c), d = date(b.date), m = meal(b.meal)
  const choice = text(b.choice, 60, 'choice')
  let add: { foodId: number; servings: number }[], recipe: string | null = null, paid = 'family'
  if (choice === 'family' || choice === 'school') {
    add = [{ foodId: await libraryFood(db, u, choice === 'family' ? FAMILY : SCHOOL), servings: 1 }]
    if (choice === 'school') paid = 'me'
  } else if (choice.startsWith('out:')) {
    const o = EAT_OUT.find((x) => x.id === choice) ?? bad('Pick a valid meal.')
    add = [{ foodId: await eatOutFood(db, u, o), servings: 1 }]
    recipe = o.id
  } else {
    const by = new Map((await userFoods(db, u)).map((f) => [f.name, f.id]))
    const rc = available(new Set(by.keys())).find((x) => x.id === choice) ?? bad('Pick a valid meal.')
    add = rc.components.map((x) => ({ foodId: by.get(x.food)!, servings: x.servings }))
    recipe = rc.id
  }
  const { results: old } = await db.prepare('select food_id as foodId, recipe, logged from plan_items where user_id = ? and date = ? and meal = ?').bind(u, d, m).all<{ foodId: number; recipe: string | null; logged: number }>()
  // already this choice: keep it, so it stays checked and logged
  const same = recipe ? old.length > 0 && old.every((x) => x.recipe === recipe) : old.length === 1 && old[0].recipe === null && old[0].foodId === add[0].foodId
  if (same) return c.body(null, 204)
  const logged = old.some((x) => x.logged) ? 1 : 0 // already paid in Money: swapping away and back must not charge twice
  await db.batch([
    db.prepare('delete from plan_items where user_id = ? and date = ? and meal = ?').bind(u, d, m),
    db.prepare('delete from meal_checks where user_id = ? and date = ? and meal = ?').bind(u, d, m),
    ...add.map((x) => db.prepare('insert into plan_items (user_id, date, meal, food_id, servings, paid_by, recipe, logged) values (?, ?, ?, ?, ?, ?, ?, ?)').bind(u, d, m, x.foodId, x.servings, paid, recipe, logged)),
  ])
  return c.body(null, 204)
})

food.get('/eatout', (c) => c.json(EAT_OUT))

// ---- usuals ----
const getUsuals = async (db: D1Database, u: string) => {
  const raw = (await db.prepare('select usuals from prefs where user_id = ?').bind(u).first<{ usuals: string | null }>())?.usuals
  try {
    const v: unknown = JSON.parse(raw ?? 'null')
    const ids = Array.isArray(v) ? RECIPES.map((r) => r.id).filter((x) => v.includes(x)) : []
    return ids.length ? ids : DEFAULT_USUALS
  } catch {
    return DEFAULT_USUALS
  }
}

food.get('/usuals', async (c) => c.json({ ids: await getUsuals(c.env.DB, c.get('userId')) }))

food.put('/usuals', async (c) => {
  const { ids } = await json(c)
  if (!Array.isArray(ids) || !ids.length || !ids.every((x) => RECIPES.some((r) => r.id === x))) bad('Pick at least one recipe.')
  await c.env.DB.prepare('insert into prefs (user_id, usuals) values (?, ?) on conflict (user_id) do update set usuals = excluded.usuals')
    .bind(c.get('userId'), JSON.stringify([...new Set(ids as string[])])).run()
  return c.body(null, 204)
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
  const u = c.get('userId')
  const [r] = await c.env.DB.batch([
    c.env.DB.prepare('delete from plan_items where id = ? and user_id = ?').bind(id(c.req.param('id')), u),
    // an emptied meal can't stay "eaten"
    c.env.DB.prepare('delete from meal_checks where user_id = ?1 and not exists (select 1 from plan_items p where p.user_id = ?1 and p.date = meal_checks.date and p.meal = meal_checks.meal)').bind(u),
  ])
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

// ---- grocery list: packages to buy, leftovers carried over ----
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10)
const mondayOf = (d: string) => addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7))
const isMonday = (d: string) => (mondayOf(d) === d ? d : bad('from must be a Monday.'))
type Shop = { id: number; name: string; serving: string; store: Store; pinned: number; priceCents: number }

async function groceries(db: D1Database, u: string, from: string) {
  const to = addDays(from, 6)
  const [plan, buyRows, foods, school, own] = await db.batch([
    // school lunch, family dinner and eating out are never on the shopping list
    db.prepare(`select p.date, p.food_id as id, sum(p.servings) as n from plan_items p join foods f on f.id = p.food_id
      where p.user_id = ?1 and p.date between min(?2, coalesce((select min(list_from) from grocery_buys where user_id = ?1), ?2)) and ?3
      and f.name not in (?4, ?5) and coalesce(p.recipe, '') not like 'out:%' group by p.date, p.food_id`).bind(u, from, to, SCHOOL, FAMILY),
    db.prepare('select food_id as id, list_from as "from", servings, out from grocery_buys where user_id = ? and list_from <= ?').bind(u, from),
    db.prepare('select id, name, serving, store, store_pinned as pinned, price_cents as priceCents from foods where user_id = ?').bind(u),
    db.prepare(`select coalesce(sum(cast(round(${PRICE_AT} * p.servings) as integer)), 0) as n from plan_items p join foods f on f.id = p.food_id
      where p.user_id = ? and p.date between ? and ? and f.name = ?`).bind(u, from, to, SCHOOL),
    db.prepare(OWN).bind(u),
  ])
  const needs = new Map<string, number>() // "food week" -> servings
  for (const r of plan.results as { date: string; id: number; n: number }[]) {
    const k = `${r.id} ${mondayOf(r.date)}`
    needs.set(k, (needs.get(k) ?? 0) + r.n)
  }
  const list = (foods.results as Shop[]).flatMap((f) => {
    const need = needs.get(`${f.id} ${from}`) ?? 0
    if (!need) return []
    const known = buyOf(f, own.results as Own[]), buys = (buyRows.results as (BuyRow & { id: number })[]).filter((r) => r.id === f.id)
    const store: Store = known && !f.pinned ? cheaper(known, need) : f.store
    const pack = known?.[store] ?? null
    const size = pack?.servings ?? 1
    const left = leftAt(from, buys, (w) => needs.get(`${f.id} ${w}`) ?? 0, known?.keeps ?? 30)
    const bought = buys.find((r) => r.from === from)?.servings ?? 0
    const short = need - left - bought
    const packs = Math.max(0, Math.ceil(short / size - 1e-6))
    return [{ f, need, known, store, pack, size, left, bought, packs }]
  })
  return { list, schoolCents: (school.results[0] as { n: number }).n }
}

food.get('/grocery', async (c) => {
  const from = isMonday(date(c.req.query('from'), 'from'))
  const { list, schoolCents } = await groceries(c.env.DB, c.get('userId'), from)
  const items = list.filter((x) => x.packs || x.bought).map(({ f, need, known, store, pack, size, left, bought, packs }) => {
    const checked = !packs
    const n = checked ? Math.max(1, Math.round(bought / size)) : packs
    const other: Store = store === 'costco' ? 'publix' : 'costco'
    const missing = Math.max(0, need - left)
    return {
      foodId: f.id, name: pack?.product ?? f.name, food: f.name, store, checked, confirmedOn: pack?.confirmedOn ?? null, packs: n,
      pack: pack && { unit: pack.unit, units: pack.units, size: pack.size, cents: pack.cents },
      serving: f.serving, servings: Math.round(need * 100) / 100,
      costCents: pack ? n * pack.cents : Math.round((checked ? bought : missing) * f.priceCents),
      other: known && !checked ? { store: other, costCents: Math.max(1, Math.ceil(missing / known[other].servings - 1e-6)) * known[other].cents } : null,
    }
  })
  return c.json({
    from, to: addDays(from, 6),
    items: items.sort((a, b) => a.name.localeCompare(b.name)),
    have: list.filter((x) => !x.packs && !x.bought).map((x) => ({ foodId: x.f.id, name: x.pack?.product ?? x.f.name, left: x.left, serving: x.f.serving })),
    totals: { costCents: items.reduce((a, i) => a + i.costCents, 0), schoolCents },
  })
})

const ownFood = async (db: D1Database, u: string, v: unknown) =>
  (Number.isInteger(v) && (await db.prepare('select id, name from foods where id = ? and user_id = ?').bind(v, u).first<{ id: number; name: string }>())) || bad('Pick a valid food.')

food.put('/grocery/check', async (c) => {
  const db = c.env.DB, u = c.get('userId'), b = await json(c), from = isMonday(date(b.from, 'from'))
  if (typeof b.checked !== 'boolean') bad('checked must be true or false.')
  const f = await ownFood(db, u, b.foodId)
  if (!b.checked) await db.prepare('update grocery_buys set servings = 0 where user_id = ? and food_id = ? and list_from = ?').bind(u, f.id, from).run()
  else {
    const x = (await groceries(db, u, from)).list.find((i) => i.f.id === f.id)
    // the amount is worked out here; ticking twice adds nothing
    if (x?.packs) await db.prepare(`insert into grocery_buys (user_id, food_id, list_from, servings) values (?, ?, ?, ?)
      on conflict (user_id, food_id, list_from) do update set servings = excluded.servings`).bind(u, f.id, from, x.bought + x.packs * x.size).run()
  }
  return c.body(null, 204)
})

food.put('/grocery/out', async (c) => {
  const db = c.env.DB, u = c.get('userId'), b = await json(c), from = isMonday(date(b.from, 'from'))
  if (typeof b.out !== 'boolean') bad('out must be true or false.')
  const f = await ownFood(db, u, b.foodId)
  await db.prepare(`insert into grocery_buys (user_id, food_id, list_from, out) values (?, ?, ?, ?)
    on conflict (user_id, food_id, list_from) do update set out = excluded.out`).bind(u, f.id, from, b.out ? 1 : 0).run()
  return c.body(null, 204)
})

const store = (v: unknown): Store => (v === 'costco' || v === 'publix' ? v : bad('store must be costco or publix.'))
food.put('/grocery/store', async (c) => {
  const db = c.env.DB, u = c.get('userId'), b = await json(c), from = isMonday(date(b.from, 'from')), s = store(b.store)
  await useStore(db, u, await ownFood(db, u, b.foodId), s, from)
  return c.body(null, 204)
})

// a price read off a receipt or the shelf
const setPrice = (db: D1Database, u: string, fid: number, s: Store, cents: number) =>
  db.prepare(`insert into food_products (user_id, food_id, store, price_cents, confirmed_on) values (?, ?, ?, ?, ?)
    on conflict (user_id, food_id, store) do update set price_cents = excluded.price_cents, confirmed_on = excluded.confirmed_on`).bind(u, fid, s, cents, nyNow().date)

food.put('/grocery/price', async (c) => {
  const db = c.env.DB, u = c.get('userId'), b = await json(c), from = isMonday(date(b.from, 'from')), s = store(b.store)
  const cents = num(b.packCents, 1, 100000, 'Price', true), f = await ownFood(db, u, b.foodId)
  if (!buyOf(f, [])) bad('That food has no package. Change its price per serving instead.')
  await setPrice(db, u, f.id, s, cents).run()
  await useStore(db, u, f, s, from)
  return c.body(null, 204)
})

food.get('/foods/:id/products', async (c) => {
  const db = c.env.DB, u = c.get('userId'), f = await ownFood(db, u, id(c.req.param('id')))
  const [own, row] = await db.batch([db.prepare(OWN).bind(u), db.prepare('select serving, store from foods where id = ? and user_id = ?').bind(f.id, u)])
  const b = buyOf(f, own.results as Own[]) ?? bad('That food has no package.')
  const { serving, store: s } = row.results[0] as { serving: string; store: Store }
  return c.json({ serving, grams: b.grams, store: s, costco: b.costco, publix: b.publix })
})

// CJ buys a different product: from the barcode or typed off the label
food.put('/foods/:id/product', async (c) => {
  const db = c.env.DB, u = c.get('userId'), b = await json(c), f = await ownFood(db, u, id(c.req.param('id'))), s = store(b.store)
  const now = buyOf(f, (await db.prepare(OWN).bind(u).all<Own>()).results)?.[s] ?? bad('That food has no package.')
  const upc = b.upc === null || b.upc === undefined ? null : typeof b.upc === 'string' && /^\d{8,14}$/.test(b.upc) ? b.upc : bad('A barcode is 8 to 14 digits.')
  const v = [text(b.product, 80, 'Product'), upc, typeof b.size === 'string' && b.size.trim().length <= 40 ? b.size.trim() : bad('Size must be 40 characters or less.'),
    num(b.servings, 0.25, 1000, 'Servings per package'), num(b.cal, 0, 2000, 'Calories'), num(b.protein, 0, 200, 'Protein'), num(b.fat, 0, 200, 'Fat'), num(b.carbs, 0, 300, 'Carbs'),
    now.cents] // kept with the product, so a new baseline price can't land on it; still an estimate
  const cents = b.cents === undefined ? null : num(b.cents, 1, 100000, 'Price', true) // only sent when CJ typed it
  await db.batch([
    db.prepare(`insert into food_products (user_id, food_id, store, product, upc, size, servings, cal, protein, fat, carbs, price_cents) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      on conflict (user_id, food_id, store) do update set product = excluded.product, upc = excluded.upc, size = excluded.size, servings = excluded.servings,
      cal = excluded.cal, protein = excluded.protein, fat = excluded.fat, carbs = excluded.carbs, price_cents = excluded.price_cents`).bind(u, f.id, s, ...v),
    ...(cents === null ? [] : [setPrice(db, u, f.id, s, cents)]),
  ])
  await useStore(db, u, f, s, nyNow().date)
  return c.body(null, 204)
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
  const u = c.get('userId'), db = c.env.DB, b = await json(c), ws = date(b.weekStart, 'weekStart'), now = date(b.today, 'today')
  if (new Date(ws + 'T00:00:00Z').getUTCDay() !== 1) bad('weekStart must be a Monday.')
  const we = new Date(Date.parse(ws) + 6 * 864e5).toISOString().slice(0, 10)
  if (typeof b.replace !== 'boolean') bad('replace must be true or false.')
  if (typeof b.school !== 'boolean') bad('school must be true or false.')
  if (now > we) bad('That week is already over.')
  const from = now > ws ? now : ws
  const [foods, t, usuals, meals, checks] = await Promise.all([
    userFoods(db, u),
    db.prepare('select cal, protein from nutrition_targets where user_id = ?').bind(u).first<{ cal: number; protein: number }>(),
    getUsuals(db, u),
    db.prepare('select date, meal, max(logged) as logged from plan_items where user_id = ? and date between ? and ? group by date, meal').bind(u, from, we).all<{ date: string; meal: string; logged: number }>(),
    db.prepare('select date, meal from meal_checks where user_id = ? and date between ? and ?').bind(u, from, we).all<{ date: string; meal: string }>(),
  ])
  // eaten or logged meals are locked: not deleted, not planned over
  const key = (x: { date: string; meal: string }) => `${x.date} ${x.meal}`
  const locked = new Set([...checks.results, ...meals.results.filter((x) => x.logged)].map(key))
  if (!b.replace && meals.results.some((x) => !locked.has(key(x)))) return c.json({ error: 'This week already has meals.' }, 409)
  const recipes = available(new Set(foods.map((f) => f.name))).filter((r) => usuals.includes(r.id))
  const plan = planWeek({ weekStart: ws, foods, targets: t!, recipes, school: b.school as boolean })
  if (!plan.items.length) bad('Add some foods first.')
  const items = plan.items.filter((i) => i.date >= from && !locked.has(key(i)))
  // values are our own ids/numbers/constants (D1 caps bound params at 100 per statement)
  const values = items.map((i) => `('${i.date}', '${i.meal}', ${i.foodId}, ${i.servings}, '${i.paidBy}', ${i.recipe ? `'${i.recipe}'` : 'null'})`).join(', ')
  await db.batch([
    db.prepare(`delete from plan_items where user_id = ?1 and date between ?2 and ?3
      and not exists (select 1 from meal_checks m where m.user_id = ?1 and m.date = plan_items.date and m.meal = plan_items.meal)
      and not exists (select 1 from plan_items l where l.user_id = ?1 and l.date = plan_items.date and l.meal = plan_items.meal and l.logged = 1)`).bind(u, from, we),
    ...(items.length ? [db.prepare(`insert into plan_items (user_id, date, meal, food_id, servings, paid_by, recipe) select ?, v.* from (values ${values}) v`).bind(u)] : []),
  ])
  return c.json({ days: (Date.parse(we) - Date.parse(from)) / 864e5 + 1, items: items.length }, 201)
})

export default food
