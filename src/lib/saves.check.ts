// Run: node src/lib/saves.check.ts
import assert from 'node:assert/strict'
import { afterHeld, currentUndo, flush, offerUndo, queued, saving, settled, track, undoable, UNDONE } from './saves.ts'

const log: string[] = []
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
// like api() for a write
const save = (name: string, ms = 5) => {
  const first = afterHeld()
  const go = async () => { await wait(ms); log.push(name) }
  return track(first ? first.then(go) : go())
}
const within = <T>(p: Promise<T>) => Promise.race([p, wait(500).then(() => { throw new Error('stuck') })])

// tap order, even when an earlier save is slower
await within(Promise.all([queued(() => save('a', 20)), queued(() => save('b', 1))]))
assert.deepEqual(log.splice(0), ['a', 'b'])

// undone: nothing is sent
const one = undoable('x deleted', () => save('x'))
assert.equal(currentUndo()?.text, 'x deleted')
assert.ok(saving())
currentUndo()!.undo()
await assert.rejects(within(one), (e) => e === UNDONE)
assert.ok(!saving() && currentUndo() === null)
assert.deepEqual(log.splice(0), [])

// two quick deletes: the first is sent, the second can still be undone (this used to lock up)
const first = undoable('1', () => save('1')), second = undoable('2', () => save('2'))
await within(first)
assert.equal(currentUndo()?.text, '2')
currentUndo()!.undo()
await assert.rejects(within(second))
assert.deepEqual(log.splice(0), ['1'])

// a later save waits for a held delete, queued or not
const held = undoable('d', () => save('d', 20))
await within(Promise.all([save('direct'), held]))
assert.deepEqual(log.splice(0), ['d', 'direct'])
const again = undoable('d', () => save('d', 20))
await within(Promise.all([queued(() => save('queued')), again]))
assert.deepEqual(log.splice(0), ['d', 'queued'])

// a failed delete rejects with its own error, and the queue goes on
const bad = undoable('bad', async () => { throw new Error('500') })
flush()
await assert.rejects(within(bad), /500/)
await within(queued(() => save('after')))
assert.deepEqual(log.splice(0), ['after'])

// reversing something already saved runs once
let n = 0
offerUndo('Logged', () => n++)
const o = currentUndo()!
o.undo()
o.undo()
assert.equal(n, 1)
await within(settled())
console.log('saves ok')
