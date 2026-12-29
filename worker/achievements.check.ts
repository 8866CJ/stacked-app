// Run: node worker/achievements.check.ts
import assert from 'node:assert/strict'
import { BADGES, CHALLENGES, countedDays, countRecords, fullDays, levelFor, levelName, openDays, pickChallenges, POOLS, proteinDays, streak, tierFor, xpAt, type Day, type SetRow } from './achievements.ts'
import { addDays } from './budget.ts'

// ---- tiers and levels ----
assert.equal(tierFor(0, [1, 15, 50]), 0)
assert.equal(tierFor(1, [1, 15, 50]), 1)
assert.equal(tierFor(14, [1, 15, 50]), 1)
assert.equal(tierFor(50, [1, 15, 50]), 3)
assert.deepEqual([xpAt(1), xpAt(2), xpAt(3), xpAt(4)], [0, 150, 350, 600])
assert.deepEqual(levelFor(0), { n: 1, into: 0, need: 150 })
assert.deepEqual(levelFor(149), { n: 1, into: 149, need: 150 })
assert.deepEqual(levelFor(150), { n: 2, into: 0, need: 200 })
assert.deepEqual(levelFor(400), { n: 3, into: 50, need: 250 })
assert.deepEqual(levelFor(100, 3), { n: 3, into: 0, need: 250 }) // XP dropped, level stays
assert.equal(levelName(1), 'Rookie')
assert.equal(levelName(4), 'Starter')
assert.equal(levelName(99), 'Legend')
for (const b of BADGES) assert.ok(b.name.length <= 18, b.name)

// ---- streak ----
// three days (Mon, Wed, Fri) in each listed week
const weeks = (...mondays: string[]) => mondays.flatMap((m) => [0, 2, 4].map((n) => addDays(m, n)))
assert.deepEqual(streak([], '2026-12-30'), { weeks: 0, best: 0, done: 0, freeWeek: true })
// same day twice (home + gym) is one day
assert.equal(streak(['2026-12-07', '2026-12-07', '2026-12-09'], '2026-12-13').best, 0)
// Sunday belongs to the week before the next Monday
assert.equal(streak(['2026-12-07', '2026-12-09', '2026-12-13'], '2026-12-13').weeks, 1)
assert.equal(streak(['2026-12-07', '2026-12-09', '2026-12-14'], '2026-12-14').weeks, 0)
// this week doesn't break it before it ends, and adds once reached
assert.equal(streak(weeks('2026-12-07', '2026-12-14'), '2026-12-27').weeks, 2)
assert.equal(streak(weeks('2026-12-07', '2026-12-14', '2026-12-21'), '2026-12-25').weeks, 3)
// data after today is ignored
assert.equal(streak(weeks('2026-12-07', '2026-12-14'), '2026-12-15').weeks, 1)
// one missed week a month is forgiven and doesn't count; freeWeek is used up for that month
assert.deepEqual(streak(weeks('2026-12-07', '2026-12-21'), '2026-12-25'), { weeks: 2, best: 2, done: 3, freeWeek: false })
// second miss in the same month resets, best stays
const two = streak(weeks('2026-11-02', '2026-11-09', '2026-11-23'), '2026-12-09')
assert.equal(two.best, 3) // 11-16 forgiven
assert.equal(two.weeks, 0) // 11-30 (November's Monday) is November's second miss
// a new month gives a new free week: the week of Mon 11-30 is November, the week of 12-07 December
assert.equal(streak(weeks('2026-11-16', '2026-11-23', '2026-11-30', '2026-12-14'), '2026-12-18').weeks, 4)
// misses before there is a streak don't spend the free week
assert.equal(streak(['2026-12-01', ...weeks('2026-12-14', '2026-12-28')], '2027-01-01').weeks, 2)
// new year: the week of Mon 12-28 is December's, January's free week covers 01-04
assert.equal(streak(weeks('2026-12-21', '2027-01-11'), '2027-01-15').weeks, 2) // 12-28 (Dec) and 01-04 (Jan) both forgiven
assert.equal(streak(weeks('2026-12-14', '2027-01-11'), '2027-01-15').weeks, 1) // 12-21 forgiven, 12-28 is December's second miss

// ---- counted days: at most 4 a week ----
assert.deepEqual(countedDays(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-04']), ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-04'], 'days in a row earn once')
// Sunday to Monday is back to back too
assert.deepEqual(countedDays(['2027-01-03', '2027-01-04', '2027-01-05']), ['2027-01-03', '2027-01-05'])
assert.equal(countedDays(['2026-12-28', '2026-12-28']).length, 1)

// ---- open days (no back-to-back) ----
assert.equal(openDays([], '2026-12-28'), 4) // Mon Wed Fri Sun
assert.equal(openDays(['2026-12-28'], '2026-12-28'), 3)
assert.equal(openDays(['2027-01-02'], '2027-01-03'), 0) // trained Saturday, it's Sunday

// ---- records ----
const set = (wid: number, date: string, exercise: string, kg: number, reps: number): SetRow => ({ wid, date, exercise, kg, reps })
assert.deepEqual(countRecords([]), [])
assert.deepEqual(countRecords([set(1, 'a', 'squat', 60, 5), set(1, 'a', 'squat', 70, 5)]), []) // first session never counts
assert.deepEqual(countRecords([
  set(1, 'a', 'squat', 60, 5),
  set(2, 'b', 'squat', 62, 5), set(2, 'b', 'squat', 65, 3), // one record per session
  set(3, 'c', 'squat', 62, 5), // tie, no record
  set(4, 'd', 'squat', 60, 8), // more reps beats the estimate
  set(4, 'd', 'bench', 40, 5), // new exercise
]), ['b', 'd'])

// ---- full days and protein days ----
const day = (date: string, planned: number, ticked: number, eaten: number): Day => ({ date, planned, ticked, eaten, protein: eaten, recipes: null, made: null })
const days = [day('a', 4, 4, 180), day('b', 4, 3, 169.4), day('c', 1, 1, 30), day('d', 3, 3, 169.6), day('e', 4, 0, 0)]
assert.deepEqual(fullDays(days).map((d) => d.date), ['a', 'd']) // a 1-meal day doesn't count
assert.deepEqual(proteinDays(days, 170).map((d) => d.date), ['a', 'd']) // rounded to whole grams
assert.deepEqual(proteinDays(days, 0).map((d) => d.date), ['a', 'b', 'c', 'd']) // nothing ticked never counts

// ---- picking ----
const all = () => true
for (const monday of ['2026-12-21', '2026-12-28', '2027-01-04']) {
  const picks = pickChallenges(monday, all)
  assert.deepEqual(picks, pickChallenges(monday, all))
  picks.forEach((id, i) => assert.ok(POOLS[i].includes(id), id))
}
assert.notDeepEqual(pickChallenges('2026-12-28', all), pickChallenges('2027-01-04', all))
// consecutive weeks walk the pool across the new year
assert.equal((POOLS[0].indexOf(pickChallenges('2027-01-04', all)[0]) - POOLS[0].indexOf(pickChallenges('2026-12-28', all)[0]) + 4) % 4, 1)
assert.deepEqual(pickChallenges('2026-12-28', () => false), ['w1', 'plan', 'weigh'])
assert.equal(pickChallenges('2026-12-28', (id) => id === 'logs')[2], 'logs')
for (const id of [...POOLS.flat(), 'w1']) assert.ok(CHALLENGES[id], id)

console.log('achievements ok')
