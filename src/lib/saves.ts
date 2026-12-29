// One save queue for the whole app. Screens change on the tap and save behind it, so everything that reads, reloads or
// logs out has to know what is still on its way. No '@/' imports: node checks load this through food/types.ts.
const going = new Set<Promise<unknown>>()

/** Count this promise as a save in progress until it ends, well or badly. */
export function track<T>(save: Promise<T>): Promise<T> {
  const p: Promise<unknown> = save.then(() => {}, () => {}).then(() => going.delete(p))
  going.add(p)
  return save
}

export const saving = () => going.size > 0 || held

/** Resolves when every save asked for so far has ended. Gives up after 10s, so a dead connection can't freeze the app. */
export async function settled() {
  const until = Date.now() + 10_000
  while (going.size && Date.now() < until)
    await Promise.race([Promise.all(going), new Promise((done) => setTimeout(done, until - Date.now()))])
}

let tail: Promise<unknown> = Promise.resolve()
let inJob = false // a queued save must never wait for the queue it is in
/** Runs saves one at a time in tap order, so the last tap is the last write, also across tabs. Never read (GET) inside a job: reads wait for the queue. */
export function queued<T>(job: () => Promise<T>): Promise<T> {
  if (held) flush() // a waiting delete goes first, so the order stays the order of the taps
  return enqueue(job)
}
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const p = tail.then(() => {
    inJob = true
    try {
      return job() // its save starts right here, so the flag covers it
    } finally {
      inJob = false
    }
  })
  tail = p.catch(() => {})
  return track(p)
}

// ---- undo ----
export const UNDO_MS = 8000
/** What the toast shows: `undo` takes it back, `end` lets it stand. */
export type Undo = { text: string; undo: () => void; end: () => void }
let offer: Undo | null = null
const listeners = new Set<() => void>()
const show = (next: Undo | null) => {
  offer = next
  listeners.forEach((f) => f())
}
export const currentUndo = () => offer
export const onUndoChange = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}

/** Thrown by undoable() when it was taken back: roll the screen back, but there is no error to show. */
export const UNDONE = new Error('Undone')

/** For a save that isn't queued: sends a waiting delete first and resolves when it's through. Null when none is waiting. */
export function afterHeld() {
  if (!held || inJob) return null
  flush()
  return tail
}

let held = false // a delete is waiting out its undo time and hasn't been sent

/**
 * A delete that can be taken back: it is only sent after the toast ends, so undoing leaves the server untouched.
 * The caller takes the row off the screen first, and puts it back if this rejects.
 */
export function undoable<T>(text: string, job: () => Promise<T>): Promise<T> {
  flush()
  return new Promise<T>((resolve, reject) => {
    const mine: Undo = {
      text,
      undo: () => settle(() => reject(UNDONE)),
      end: () => settle(() => enqueue(job).then(resolve, reject)),
    }
    const settle = (then: () => void) => {
      if (offer !== mine) return
      held = false
      show(null)
      then()
    }
    held = true
    show(mine)
  })
}

/** Offers to reverse something that is already saved. */
export function offerUndo(text: string, undo: () => void) {
  flush()
  const mine: Undo = { text, undo: () => { if (offer === mine) { show(null); undo() } }, end: () => { if (offer === mine) show(null) } }
  show(mine)
}

/** Ends the undo time now: before another save, a tab change, logging out, or the app going away. */
export const flush = () => offer?.end()

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && held && flush())
  addEventListener('pagehide', () => held && flush())
}
