// node src/achievements/types.check.ts
import assert from 'node:assert/strict'
import { closestFirst, progressText, streakText, toToast, type Badge, type Fresh } from './types.ts'

const badge = (id: string, value: number, tier: Badge['tier']): Badge => ({ id, group: 'workout', name: id, how: '', unit: '', value, goals: [1, 10, 100], tier, dates: [null, null, null] })
assert.deepEqual(closestFirst([badge('done', 100, 3), badge('far', 2, 1), badge('near', 90, 2)]).map((b) => b.id), ['near', 'far', 'done'])
assert.equal(progressText(badge('a', 12, 2)), '12 of 100')
assert.equal(progressText(badge('a', 500, 3)), 'Complete')
assert.equal(streakText({ weeks: 0, best: 0, done: 4, goal: 3, freeWeek: true }), 'Start a streak: 3 of 3 this week')

const fresh = (n: number): Fresh[] => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, kind: 'badge', id: 'sessions', tier: 1, name: `N${i}`, text: 'T.', xp: 50 }))
assert.equal(toToast([]), null)
assert.deepEqual(toToast(fresh(3))!.keys, ['k0'])
assert.equal(toToast(fresh(9))!.title, 'You earned 9 badges')
assert.equal(toToast(fresh(9))!.keys.length, 9)
console.log('achievements ok')
