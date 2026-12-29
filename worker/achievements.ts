// Badges, XP levels, weekly challenges and the weekly streak. Progress is worked out from the real data on every call;
// the achievements table only keeps what was unlocked, this week's chosen challenges and finished weeks under budget.
// Health rules (CJ is still growing): nothing here rewards eating less, weight numbers, skipping meals, training more
// than 4 days a week or on back-to-back days. Weigh-ins count for logging only.
import { Hono } from 'hono'
import { requireUser } from './auth.ts'
import { addDays, available, carryInto, weekStart, type BudgetSettings } from './budget.ts'
import { e1rm, EXERCISES, HOME_EXERCISES, homePlan, WEEKLY_GOAL, type Setup } from './program.ts'
import { nyNow } from './today.ts'

type Group = 'workout' | 'food' | 'money' | 'weight' | 'all'
type Goals = [number, number, number]

const badge = (id: string, group: Group, name: string, goals: Goals, unit: string, how: string) => ({ id, group, name, goals, unit, how })
export const BADGES = [
  badge('sessions', 'workout', 'Showing Up', [1, 15, 50], 'workouts', 'Finish workouts. Up to 4 days a week count.'),
  badge('records', 'workout', 'Record Breaker', [3, 10, 25], 'records', 'Beat your best estimated 1-rep max.'),
  badge('volume', 'workout', 'Heavy Lifter', [5000, 40000, 150000], 'lb', 'Total weight lifted across your sets.'),
  badge('moves', 'workout', 'Move Collector', [6, 12, 20], 'moves', 'Try different exercises.'),
  badge('streak', 'workout', 'On a Roll', [2, 6, 16], 'weeks', 'Weeks in a row with 3 workout days.'),
  badge('meals', 'food', 'Well Fed', [10, 75, 300], 'meals', 'Tick off planned meals.'),
  badge('fullday', 'food', 'Full Plate', [3, 20, 75], 'days', 'Tick every planned meal in a day (3 or more).'),
  badge('protein', 'food', 'Protein Pro', [5, 30, 100], 'days', 'Reach your protein target from ticked meals.'),
  badge('planner', 'food', 'Meal Planner', [1, 8, 26], 'weeks', 'Plan your meals for the week.'),
  badge('cook', 'food', 'Home Chef', [3, 12, 25], 'recipes', 'Make different recipes.'),
  badge('budget', 'money', 'On Budget', [2, 8, 26], 'weeks', 'Finish a week within your budget.'),
  badge('checkins', 'money', 'Payday Regular', [1, 6, 18], 'check-ins', 'Do your payday check-in.'),
  badge('saver', 'money', 'Stacking Up', [50, 300, 1500], 'dollars', 'Move money to Savings.'),
  badge('weighins', 'weight', 'Steady Tracker', [5, 30, 100], 'days', 'Log your weight. Any number counts.'),
  badge('challenges', 'all', 'Challenge Champ', [3, 15, 50], 'challenges', 'Finish weekly challenges.'),
]
const TIER_NAMES = ['Bronze', 'Silver', 'Gold']
const TIER_XP = [50, 100, 200]
const CHALLENGE_XP = 60
const MAX_DAYS = 4 // workout days a week that earn anything

const ch = (group: Group, goal: number, title: string) => ({ group, goal, title })
export const CHALLENGES: Record<string, { group: Group; goal: number; title: string }> = {
  w1: ch('workout', 1, 'Get 1 workout in'),
  w2: ch('workout', 2, 'Get 2 workouts in'),
  w3: ch('workout', 3, 'Get 3 workouts in'),
  home: ch('workout', homePlan('floor').length, 'Do every home move once'),
  record: ch('workout', 1, 'Beat one personal record'),
  plan: ch('food', 12, 'Plan 12 meals this week'),
  meals: ch('food', 12, 'Tick off 12 meals'),
  fulldays: ch('food', 3, 'Tick every meal on 3 days'),
  protein: ch('food', 3, 'Hit your protein on 3 days'),
  recipes: ch('food', 2, 'Make 2 different recipes'),
  newrecipe: ch('food', 1, 'Make a recipe for the first time'),
  weigh: ch('weight', 3, 'Log your weight on 3 days'),
  logs: ch('money', 3, 'Log purchases on 3 days'),
  budget: ch('money', 1, 'Stay within budget through Sunday'),
  checkin: ch('money', 1, 'Do your payday check-in'),
}
// one of each per week: workout, food, money or weigh-in. The fallback is only used when nothing in the pool is doable.
export const POOLS = [['w2', 'w3', 'home', 'record'], ['plan', 'meals', 'fulldays', 'protein', 'recipes', 'newrecipe'], ['weigh', 'logs', 'budget', 'checkin']]
const FALLBACK = ['w1', 'plan', 'weigh']

// ---- pure logic ----
export const tierFor = (value: number, goals: Goals) => goals.filter((g) => value >= g).length

/** XP where level n starts: each level n needs 100 + 50*(n-1) more than the one before. */
export const xpAt = (n: number) => (n - 1) * (100 + 25 * n)
/** `floor` = highest level already reached: XP can drop, the level shown can't. */
export function levelFor(xp: number, floor = 1) {
  let n = floor
  while (xp >= xpAt(n + 1)) n++
  return { n, into: Math.max(0, xp - xpAt(n)), need: xpAt(n + 1) - xpAt(n) }
}
const LEVEL_NAMES = ['Rookie', 'Starter', 'Regular', 'Grinder', 'Contender', 'Athlete', 'Veteran', 'Captain', 'Elite', 'Legend']
export const levelName = (n: number) => LEVEL_NAMES[Math.min(Math.floor((n - 1) / 3), LEVEL_NAMES.length - 1)]

/** Workout days that earn something: at most MAX_DAYS a week, and never two in a row, because rest is part of the plan. */
export function countedDays(dates: string[]) {
  const perWeek = new Map<string, number>()
  let last = ''
  return [...new Set(dates)].sort().filter((d) => {
    if (last && addDays(last, 1) === d) return false
    const w = weekStart(d), n = (perWeek.get(w) ?? 0) + 1
    perWeek.set(w, n)
    if (n > MAX_DAYS) return false
    last = d
    return true
  })
}

/** A week counts with 3 workout days. One missed week per calendar month (of its Monday) is forgiven; this week can't break it. */
export function streak(dates: string[], today: string) {
  const perWeek = new Map<string, number>()
  for (const d of new Set(dates)) if (d <= today) perWeek.set(weekStart(d), (perWeek.get(weekStart(d)) ?? 0) + 1)
  const now = weekStart(today), forgiven = new Set<string>()
  let weeks = 0, best = 0
  for (let w = [...perWeek.keys()].sort()[0] ?? now; w <= now; w = addDays(w, 7)) {
    if ((perWeek.get(w) ?? 0) >= WEEKLY_GOAL) best = Math.max(best, ++weeks)
    else if (w < now && weeks > 0) {
      // the free week is only spent when there is a streak to protect
      if (forgiven.has(w.slice(0, 7))) weeks = 0
      else forgiven.add(w.slice(0, 7))
    }
  }
  return { weeks, best, done: perWeek.get(now) ?? 0, freeWeek: !forgiven.has(now.slice(0, 7)) }
}

/** Workout days still possible this week without training two days in a row. */
export function openDays(dates: string[], today: string) {
  const start = dates.includes(today) ? addDays(today, 2) : dates.includes(addDays(today, -1)) ? addDays(today, 1) : today
  const sunday = addDays(weekStart(today), 6)
  return start > sunday ? 0 : Math.floor((Date.parse(sunday) - Date.parse(start)) / (2 * 86_400_000)) + 1
}

export type SetRow = { wid: number; date: string; exercise: string | null; reps: number; kg: number }
/** Dates of personal records: a later session of an exercise beating its best estimated 1RM. rows are oldest first. */
export function countRecords(rows: SetRow[]) {
  const by = new Map<string, Map<number, { date: string; best: number }>>()
  for (const r of rows) {
    if (r.exercise === null) continue
    const sessions = by.get(r.exercise) ?? new Map<number, { date: string; best: number }>()
    by.set(r.exercise, sessions)
    sessions.set(r.wid, { date: r.date, best: Math.max(sessions.get(r.wid)?.best ?? 0, e1rm(r.kg, r.reps)) })
  }
  const records: string[] = []
  for (const sessions of by.values()) {
    let best: number | null = null
    for (const s of sessions.values()) {
      if (best !== null && s.best > best + 1e-9) records.push(s.date)
      best = Math.max(best ?? 0, s.best)
    }
  }
  return records
}

export type Day = { date: string; planned: number; ticked: number; protein: number; eaten: number; recipes: string | null; made: string | null }
/** Every planned meal ticked. Needs 3+ meals, so planning less can't earn it. */
export const fullDays = (days: Day[]) => days.filter((d) => d.planned >= 3 && d.ticked === d.planned)
export const proteinDays = (days: Day[], target: number) => days.filter((d) => d.ticked > 0 && Math.round(d.eaten) >= target)

/** Three challenge ids, stable for the week. `ok` says whether one can be done. */
export function pickChallenges(monday: string, ok: (id: string) => boolean) {
  const week = Math.floor(Date.parse(monday) / (7 * 86_400_000))
  return POOLS.map((pool, i) => {
    const open = pool.filter(ok)
    return open.length ? open[(week + i) % open.length] : FALLBACK[i]
  })
}

// ---- data ----
type Money = { date: string; spent: number; saved: number; logged: number }
type Stored = { id: string; tier: number; seen: number; at: number }
type New = [id: string, tier: number, seen: 0 | 1]

const INSERT = `insert or ignore into achievements (user_id, id, tier, seen)
  select ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]') from json_each(?2)`
const STORED = 'select id, tier, seen, unlocked_at as at from achievements where user_id = ?1'

const recipeList = (s: string | null) => (s ? s.split(',').filter((r) => !r.startsWith('out:')) : [])
const exerciseOf = (key: string) => (/^[hx]:/.test(key) ? key.slice(2) : ([...EXERCISES, ...HOME_EXERCISES].find((e) => e.key === key)?.exerciseId ?? key))

export async function getAchievements(db: D1Database, u: string, today: string) {
  const monday = weekStart(today), sunday = addDays(monday, 6)
  // ponytail: reads the whole history each call (a few rows per day); keep running totals if that ever gets slow
  const read = await db.batch([
    db.prepare(`select w.id as wid, w.date, w.place, s.exercise, s.reps, max(s.weight_kg) as kg, total(s.weight_kg * s.reps) as volume
      from workouts w left join sets s on s.workout_id = w.id and s.user_id = ?1
      where w.user_id = ?1 and w.finished = 1 and w.date <= ?2 group by w.id, s.exercise, s.reps order by w.date, w.id`).bind(u, today),
    // up to Sunday: meals planned for the rest of this week count as planning, nothing else after today is used
    db.prepare(`select date, count(*) as planned, sum(ticked) as ticked, total(protein) as protein, total(protein * ticked) as eaten,
        group_concat(recipe) as recipes, group_concat(case when ticked then recipe end) as made
      from (select p.date, p.meal, max(c.meal is not null) as ticked, sum(coalesce(p.protein, f.protein) * p.servings) as protein, max(p.recipe) as recipe
        from plan_items p join foods f on f.id = p.food_id and f.user_id = p.user_id
        left join meal_checks c on c.user_id = p.user_id and c.date = p.date and c.meal = p.meal
        where p.user_id = ?1 and p.date <= ?2 group by p.date, p.meal)
      group by date order by date`).bind(u, sunday),
    // same Savings rule as money.ts; 'Untracked ...' rows are added by a check-in, so they aren't a logged purchase
    db.prepare(`select date, total(case when savings then 0 else amount_cents end) as spent, total(case when savings then amount_cents end) as saved,
        max(not savings and note not like 'Untracked %') as logged
      from (select t.date, t.amount_cents, t.note, coalesce(c.name = 'Savings', 0) as savings from transactions t
        left join categories c on c.id = t.category_id and c.user_id = t.user_id
        where t.user_id = ?1 and t.kind = 'expense' and t.date <= ?2)
      group by date`).bind(u, today),
    db.prepare('select date from weights where user_id = ?1 and date <= ?2').bind(u, today),
    db.prepare('select distinct date from checkins where user_id = ?1 and date <= ?2 and paycheck_cents > 0 order by date').bind(u, today),
    db.prepare(`select (select protein from nutrition_targets where user_id = ?1) as protein, (select pay_weeks from money_prefs where user_id = ?1) as payWeeks,
      (select home_setup from prefs where user_id = ?1) as setup`).bind(u),
    db.prepare('select weekly_budget_cents as weeklyBudgetCents, anchor_week as anchorWeek, anchor_carry_cents as anchorCarryCents from budget_settings where user_id = ?1').bind(u),
    db.prepare(STORED).bind(u),
  ])
  const sets = read[0].results as (SetRow & { place: string; volume: number })[]
  const days = read[1].results as Day[]
  const money = read[2].results as Money[]
  const weighs = (read[3].results as { date: string }[]).map((r) => r.date)
  const checkins = (read[4].results as { date: string }[]).map((r) => r.date)
  const prefs = read[5].results[0] as { protein: number | null; payWeeks: number | null; setup: Setup | null }
  const budget = read[6].results[0] as BudgetSettings | undefined

  const rows = new Map<string, Stored>()
  const remember = (list: Stored[]) => list.forEach((r) => rows.set(`${r.id}|${r.tier}`, r))
  remember(read[7].results as Stored[])
  const now = Math.floor(Date.now() / 1000)
  const added: New[] = []
  const unlock = (id: string, tier: number, seen: 0 | 1 = 0) => {
    if (rows.has(`${id}|${tier}`)) return
    added.push([id, tier, seen])
    rows.set(`${id}|${tier}`, { id, tier, seen, at: now })
  }
  const stored = (prefix: string) => [...rows.values()].filter((r) => r.id.startsWith(prefix))

  const workoutDates = [...new Set(sets.map((s) => s.date))]
  const countedList = countedDays(workoutDates), counted = new Set(countedList)
  const records = countRecords(sets)
  const past = days.filter((d) => d.date <= today)
  const protein = prefs.protein ?? 170
  const full = fullDays(past), reached = proteinDays(past, protein).map((d) => d.date)
  // Kept once the day is over: the target moves with body weight, and that must not take old days away.
  for (const d of reached) if (d < today) unlock(`protein:${d}`, 0, 1)
  const proteined = [...new Set([...stored('protein:').map((r) => r.id.slice(8)), ...reached])]
  const planned = new Map<string, number>() // week -> meals planned
  for (const d of days) planned.set(weekStart(d.date), (planned.get(weekStart(d.date)) ?? 0) + d.planned)

  // ---- finished weeks within budget (stored, because budgets change) ----
  const spentByWeek = new Map<string, number>()
  for (const m of money) spentByWeek.set(weekStart(m.date), (spentByWeek.get(weekStart(m.date)) ?? 0) + m.spent)
  const spentIn = (w: string) => spentByWeek.get(w) ?? 0
  let before = 0 // spent since the anchor, before the week being looked at
  // ponytail: a week is lost if a check-in or budget change re-anchors before any achievements call that week; the Today card calls first
  if (budget) for (let w = budget.anchorWeek; w < monday; w = addDays(w, 7)) {
    const spent = spentIn(w)
    // a week he never opened the money side of doesn't count, but spending nothing does
    const used = [...money, ...checkins.map((date) => ({ date }))].some((m) => weekStart(m.date) === w)
    if (used && available(budget, carryInto(w, budget, before), spent) >= 0) unlock(`good:${w}`, 0, 1)
    before += spent
  }

  // ---- this week's challenges: chosen once ----
  if (!stored(`pick:${monday}:`).length) {
    const week = days.filter((d) => d.date >= monday)
    const madeBefore = new Set(days.filter((d) => d.date < monday).flatMap((d) => recipeList(d.made)))
    const plannedRecipes = new Set(week.flatMap((d) => recipeList(d.recipes)))
    const done = countedList.filter((d) => d >= monday).length, open = openDays(workoutDates, today)
    const count = planned.get(monday) ?? 0
    const lastPayday = checkins.at(-1)
    const can: Record<string, boolean> = {
      w2: done + open >= 2,
      w3: done + open >= 3,
      home: open > 0,
      record: open > 0 && sets.some((s) => s.date < monday && s.exercise !== null),
      plan: count < 12,
      meals: count >= 12,
      fulldays: week.filter((d) => d.planned >= 3).length >= 3,
      protein: week.filter((d) => d.protein >= protein).length >= 3,
      recipes: plannedRecipes.size >= 2,
      newrecipe: [...plannedRecipes].some((r) => !madeBefore.has(r)),
      weigh: true,
      logs: true,
      budget: !!budget && budget.anchorWeek <= monday && available(budget, carryInto(monday, budget, before), spentIn(monday)) >= 0,
      checkin: !lastPayday || (lastPayday < monday && addDays(lastPayday, 7 * (prefs.payWeeks ?? 2)) <= sunday),
    }
    const picks = pickChallenges(monday, (id) => !!can[id]).map((id): New => [`pick:${monday}:${id}`, 0, 1])
    // One guarded statement, so two first requests at once can't both pick; then read back whichever set won.
    const [, saved] = await db.batch([
      db.prepare(`${INSERT} where not exists (select 1 from achievements where user_id = ?1 and id like ?3)`).bind(u, JSON.stringify(picks), `pick:${monday}:%`),
      db.prepare(`${STORED} and id like ?2`).bind(u, `pick:${monday}:%`),
    ])
    remember(saved.results as Stored[])
  }

  const progress = (id: string, from: string): number => {
    const to = addDays(from, 6) < today ? addDays(from, 6) : today
    const in_ = (d: string) => d >= from && d <= to
    const week = days.filter((d) => in_(d.date))
    const made = () => new Set(week.flatMap((d) => recipeList(d.made)))
    switch (id) {
      case 'w1': case 'w2': case 'w3': return countedList.filter(in_).length
      case 'home': return new Set(sets.filter((s) => s.place === 'home' && s.exercise !== null && in_(s.date)).map((s) => s.exercise)).size
      case 'record': return records.filter(in_).length
      case 'plan': return planned.get(from) ?? 0
      case 'meals': return week.reduce((s, d) => s + d.ticked, 0)
      case 'fulldays': return fullDays(week).length
      case 'protein': return proteined.filter(in_).length
      case 'recipes': return made().size
      case 'newrecipe': {
        const old = new Set(days.filter((d) => d.date < from).flatMap((d) => recipeList(d.made)))
        return [...made()].filter((r) => !old.has(r)).length
      }
      case 'weigh': return weighs.filter(in_).length
      case 'logs': return money.filter((m) => m.logged && in_(m.date)).length
      case 'budget': return rows.has(`good:${from}|0`) ? 1 : 0
      case 'checkin': return checkins.filter(in_).length
      default: return 0
    }
  }

  // the last 4 weeks too, so one finished on a Sunday night still counts when the app is opened later
  const since = addDays(monday, -28)
  const chosen = stored('pick:').map((r) => {
    const [, from, id] = r.id.split(':')
    return { from, id }
  }).filter((p) => p.from >= since && p.from <= monday && CHALLENGES[p.id])
  for (const p of chosen) if (progress(p.id, p.from) >= CHALLENGES[p.id].goal) unlock(`week:${p.from}:${p.id}`, 1)

  // ---- badges ----
  const s = streak(countedList, today)
  const values: Record<string, number> = {
    sessions: counted.size,
    records: records.length,
    volume: Math.round(sets.reduce((a, r) => (counted.has(r.date) ? a + r.volume : a), 0) * 2.20462),
    moves: new Set([...new Set(sets.flatMap((r) => r.exercise ?? []))].map(exerciseOf)).size,
    streak: s.best,
    meals: past.reduce((a, d) => a + d.ticked, 0),
    fullday: full.length,
    protein: proteined.length,
    planner: [...planned].filter(([w, n]) => w <= monday && n >= 3).length,
    cook: new Set(past.flatMap((d) => recipeList(d.made))).size,
    budget: stored('good:').length,
    checkins: checkins.length,
    saver: Math.floor(money.reduce((a, m) => a + m.saved, 0) / 100),
    weighins: weighs.length,
    challenges: stored('week:').length,
  }
  let badgeXp = 0
  const badges = BADGES.map((b) => {
    for (let t = tierFor(values[b.id], b.goals); t > 0; t--) unlock(b.id, t)
    const tier = Math.max(0, ...[1, 2, 3].filter((t) => rows.has(`${b.id}|${t}`)))
    badgeXp += TIER_XP.slice(0, tier).reduce((a, x) => a + x, 0)
    const dates = [1, 2, 3].map((t) => {
      const r = rows.get(`${b.id}|${t}`)
      return r ? nyNow(new Date(r.at * 1000)).date : null
    })
    return { ...b, value: values[b.id], tier, dates }
  })

  const xp = badgeXp + 50 * counted.size + 5 * values.meals + 15 * full.length + 10 * proteined.length + 20 * values.planner
    + 5 * weighs.length + 25 * checkins.length + 40 * values.budget + CHALLENGE_XP * values.challenges
  const level = levelFor(xp, Math.max(1, ...stored('level').map((r) => r.tier)))
  if (level.n > 1) unlock('level', level.n)

  if (added.length) await db.prepare(INSERT).bind(u, JSON.stringify(added)).run()

  // ---- response ----
  const unseen = [...rows.values()].filter((r) => !r.seen)
  const top = (id: string) => Math.max(0, ...unseen.filter((r) => r.id === id).map((r) => r.tier))
  const fresh: { key: string; kind: 'badge' | 'challenge' | 'level'; id: string; tier: number; name: string; text: string; xp: number }[] = []
  for (const b of BADGES) {
    const tier = top(b.id)
    if (!tier) continue
    const goal = b.goals[tier - 1]
    const unit = goal === 1 ? b.unit.replace(/s$/, '') : b.unit
    fresh.push({ key: `${b.id}|${tier}`, kind: 'badge', id: b.id, tier, name: b.name, text: `${TIER_NAMES[tier - 1]}: ${goal.toLocaleString('en-US')} ${unit}`, xp: unseen.filter((r) => r.id === b.id).reduce((a, r) => a + TIER_XP[r.tier - 1], 0) })
  }
  for (const r of unseen.filter((r) => r.id.startsWith('week:'))) {
    const c = CHALLENGES[r.id.split(':')[2]]
    if (c) fresh.push({ key: `${r.id}|1`, kind: 'challenge', id: r.id.split(':')[2], tier: 1, name: c.title, text: `Challenge done: ${c.title}`, xp: CHALLENGE_XP })
  }
  const up = top('level')
  if (up) fresh.push({ key: `level|${up}`, kind: 'level', id: 'level', tier: up, name: levelName(up), text: `Level ${up}: ${levelName(up)}`, xp: 0 })

  const slot = (id: string) => (id === 'w1' ? 0 : POOLS.findIndex((pool) => pool.includes(id)))
  const closeness = (b: (typeof badges)[number]) => b.value / b.goals[b.tier]
  return {
    level: { n: level.n, name: levelName(level.n), xp, into: level.into, need: level.need },
    streak: { weeks: s.weeks, best: s.best, done: s.done, goal: WEEKLY_GOAL as 3, freeWeek: s.freeWeek },
    // always workout, food, money or weigh-in
    challenges: chosen.filter((p) => p.from === monday).sort((a, b) => slot(a.id) - slot(b.id)).map((p) => {
      const c = CHALLENGES[p.id]
      const complete = rows.has(`week:${monday}:${p.id}|1`)
      return { id: p.id, group: c.group, title: c.title, done: complete ? c.goal : Math.min(progress(p.id, monday), c.goal), goal: c.goal, complete, xp: CHALLENGE_XP }
    }),
    daysLeft: (Date.parse(sunday) - Date.parse(today)) / 86_400_000 + 1,
    badges,
    next: badges.filter((b) => b.tier < 3).sort((a, b) => closeness(b) - closeness(a))[0]?.id ?? null,
    fresh,
  }
}

// ---- API ----
const achievements = new Hono<{ Bindings: Env; Variables: { userId: string } }>()
achievements.use('*', requireUser)

class BadInput extends Error {}
const bad = (msg: string): never => {
  throw new BadInput(msg)
}
achievements.onError((e, c) => (e instanceof BadInput ? c.json({ error: e.message }, 400) : (console.error(e), c.json({ error: 'Server error.' }, 500))))

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v

achievements.get('/', async (c) => {
  const d = c.req.query('today')
  return c.json(await getAchievements(c.env.DB, c.get('userId'), isDate(d) ? d : bad('today must be a real date like 2026-12-07.')))
})

achievements.post('/seen', async (c) => {
  const keys: unknown = ((await c.req.json().catch(() => null)) as { keys?: unknown } | null)?.keys
  if (!Array.isArray(keys) || keys.length > 100 || !keys.every((k) => typeof k === 'string')) bad('keys must be a list of up to 100 strings.')
  // 'id|tier': seeing a tier also clears the lower ones
  const seen = (keys as string[]).map((k) => [k.slice(0, k.lastIndexOf('|')), Number(k.slice(k.lastIndexOf('|') + 1)) || 0])
  await c.env.DB.prepare(`update achievements set seen = 1 where user_id = ?1 and exists (
    select 1 from json_each(?2) where json_extract(value, '$[0]') = achievements.id and achievements.tier <= json_extract(value, '$[1]'))`)
    .bind(c.get('userId'), JSON.stringify(seen)).run()
  return c.body(null, 204)
})

export default achievements
