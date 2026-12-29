// Run: node worker/program.check.ts
import assert from 'node:assert/strict'
import { EXERCISES, e1rm, homePlan, nextTargetKg, SETUPS, swapped, workoutStatus, type Session } from './program.ts'

const LB = 2.20462
const kg = (lb: number) => lb / LB
const lb = (k: number | null) => Math.round(k! * LB * 1000) / 1000
const ex = (key: string) => EXERCISES.find((e) => e.key === key)!
const sess = (w: number, reps: number[]): Session => ({ weightKg: w, sets: reps.map((r) => ({ weightKg: w, reps: r })) })
const win = (w: number) => sess(w, [5, 5, 5])
const miss = (w: number) => sess(w, [5, 5, 3])

assert.equal(nextTargetKg([], ex('squat'), 'lb'), null)

// success adds increment
assert.equal(lb(nextTargetKg([win(kg(135))], ex('squat'), 'lb')), 145) // lower +10
assert.equal(lb(nextTargetKg([win(kg(135))], ex('bench'), 'lb')), 140) // upper +5
assert.equal(nextTargetKg([win(60)], ex('squat'), 'kg'), 65)
assert.equal(nextTargetKg([win(60)], ex('bench'), 'kg'), 62.5)
assert.equal(nextTargetKg([sess(60, [10, 10, 10])], ex('leg_press'), 'kg'), 65)

// missing sets or reps is a miss -> repeat exactly
assert.equal(nextTargetKg([miss(60)], ex('bench'), 'kg'), 60)
assert.equal(nextTargetKg([sess(60, [5, 5])], ex('bench'), 'kg'), 60)
assert.equal(nextTargetKg([miss(60), miss(60)], ex('bench'), 'kg'), 60)

// 3 misses at the same weight -> deload 10%, rounded
assert.equal(nextTargetKg([miss(100), miss(100), miss(100)], ex('bench'), 'kg'), 90)
assert.equal(lb(nextTargetKg([miss(kg(135)), miss(kg(135)), miss(kg(135))], ex('bench'), 'lb')), 120) // 121.5 -> 120

// misses at different weights don't stack; a win in between resets
assert.equal(nextTargetKg([miss(60), miss(60), miss(57.5)], ex('bench'), 'kg'), 60)
assert.equal(nextTargetKg([miss(60), win(60), miss(60), miss(60)], ex('bench'), 'kg'), 60)

// deload then reset: after a deload, one miss at the new weight repeats; a win progresses
assert.equal(nextTargetKg([miss(90), miss(100), miss(100), miss(100)], ex('bench'), 'kg'), 90)
assert.equal(nextTargetKg([win(90), miss(100), miss(100), miss(100)], ex('bench'), 'kg'), 92.5)

// round-trip sanity
assert.equal(lb(nextTargetKg([win(kg(125))], ex('bench'), 'lb')), 130)

// swap: new key, inherits sets/reps/kind (so lower-body increment too)
const sw = swapped(ex('squat'), 'front-squat', 'Front Squat')
assert.equal(sw.key, 'x:front-squat')
assert.equal(sw.slot, 'squat')
assert.equal(sw.sets, 3)
assert.equal(nextTargetKg([win(60)], sw, 'kg'), 65)

// e1rm
assert.equal(e1rm(100, 1), 100)
assert.equal(e1rm(100, 5), 100 * (1 + 5 / 30))

// at home: starts light, +5 lb per dumbbell on big moves, +2.5 on small ones
const home = homePlan('floor'), press = home.find((e) => e.slot === 'h_press')!, raise = home.find((e) => e.slot === 'h_raise')!
assert.equal(lb(nextTargetKg([], press, 'lb')), 20)
assert.equal(lb(nextTargetKg([sess(kg(20), [10, 10])], press, 'lb')), 25)
assert.equal(lb(nextTargetKg([], raise, 'lb')), 5)
assert.equal(lb(nextTargetKg([sess(kg(5), [12, 12])], raise, 'lb')), 7.5)
assert.equal(lb(nextTargetKg([1, 2, 3].map(() => sess(kg(20), [10, 7])), press, 'lb')), 15) // light deload still drops
for (const s of SETUPS) assert.deepEqual(homePlan(s).map((e) => e.slot), home.map((e) => e.slot))

// 2026-12-28 is a Monday
assert.deepEqual(workoutStatus([], '2026-12-28'), { status: 'due', doneThisWeek: 0 })
assert.deepEqual(workoutStatus(['2026-12-27'], '2026-12-28'), { status: 'rest', doneThisWeek: 0 })
assert.deepEqual(workoutStatus(['2026-12-28'], '2026-12-28'), { status: 'done', doneThisWeek: 1 })
assert.deepEqual(workoutStatus(['2026-12-28', '2026-12-30', '2027-01-01'], '2027-01-03'), { status: 'week-done', doneThisWeek: 3 })

console.log('program checks passed')
