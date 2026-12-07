import assert from 'node:assert/strict'
import { goalRange, suggestAdjust, targetsFor, weeklyRate } from './goals.ts'

assert.deepEqual(targetsFor('lean_bulk', 2950, 190), { cal: 3200, protein: 170, fat: 96, carbs: 414 })
assert.deepEqual(targetsFor('recomp', 2950, 190), { cal: 2950, protein: 170, fat: 89, carbs: 367 })
assert.deepEqual(targetsFor('maintain', 2950, 190), { cal: 2950, protein: 150, fat: 89, carbs: 387 })
assert.deepEqual(targetsFor('cut', 2950, 190), { cal: 2600, protein: 170, fat: 78, carbs: 305 })
assert.equal(targetsFor('cut', 2300, 190).cal, 2200)
assert.deepEqual(goalRange('cut'), [-0.5, -0.25])

const mk = (from: number, days: number, kgAt: (i: number) => number) =>
  Array.from({ length: days }, (_, i) => ({ date: new Date(Date.parse('2026-11-01') + (from + i) * 86400000).toISOString().slice(0, 10), weightKg: kgAt(i) }))
// daily weigh-ins over 28 days, +0.1 kg/day => ~0.31 lb/day -> 2.2 lb/week
const steady = mk(0, 28, (i) => 80 + i * 0.1)
const r = weeklyRate(steady, '2026-11-28')!
assert.ok(Math.abs(r - 0.1 * 7 * 2.20462) < 0.01, String(r))
assert.equal(weeklyRate(steady.slice(-5), '2026-11-28'), null) // too few
assert.equal(weeklyRate(mk(14, 14, () => 80), '2026-11-28'), null) // nothing 14+ days back
assert.equal(weeklyRate(steady.filter((_, i) => i % 4 === 0), '2026-11-28'), null) // sparse

assert.equal(suggestAdjust('lean_bulk', 0.9).deltaCal, -100)
assert.equal(suggestAdjust('lean_bulk', 0.1).deltaCal, 100)
assert.equal(suggestAdjust('lean_bulk', 0.4).deltaCal, 0)
assert.equal(suggestAdjust('cut', -0.1).deltaCal, -100)
assert.equal(suggestAdjust('cut', -0.9).deltaCal, 100)
assert.equal(suggestAdjust('cut', -0.1, 2400).deltaCal, 0) // 2400-350=2050 already below floor
assert.equal(suggestAdjust('maintain', 0.1).deltaCal, 0)
console.log('goals ok')
