import assert from 'node:assert'
import { change, rollingAvg } from './trend.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

// single entry
assert.deepStrictEqual(rollingAvg([{ date: '2026-12-01', weightKg: 60 }]), [{ date: '2026-12-01', avgKg: 60 }])
assert.deepStrictEqual(rollingAvg([]), [])

// window edges: date-6 included, date-7 excluded
const r = rollingAvg([
  { date: '2026-12-01', weightKg: 70 },
  { date: '2026-12-07', weightKg: 60 }, // 6 days later: includes 12-01
  { date: '2026-12-08', weightKg: 50 }, // 7 days after 12-01: excludes it
])
near(r[0].avgKg, 70)
near(r[1].avgKg, 65)
near(r[2].avgKg, 55)

// gaps: weigh-ins 10 days apart don't mix
const g = rollingAvg([
  { date: '2026-11-20', weightKg: 80 },
  { date: '2026-11-30', weightKg: 78 },
])
near(g[1].avgKg, 78)

// month boundary (UTC math)
near(rollingAvg([{ date: '2026-01-30', weightKg: 10 }, { date: '2026-02-04', weightKg: 20 }])[1].avgKg, 15)

// change()
const avg = [
  { date: '2026-11-01', avgKg: 70 },
  { date: '2026-11-07', avgKg: 71 },
  { date: '2026-12-07', avgKg: 72 },
]
near(change(avg, 30, '2026-12-07')!, 1) // cutoff 11-07 inclusive -> 71, 72-71
assert.strictEqual(change(avg, 60, '2026-12-07'), null) // cutoff 10-08: nothing on/before
assert.strictEqual(change([], 30, '2026-12-07'), null)
