// One save queue for the whole app. Screens change on the tap and save behind it, so everything that reads, reloads or
// logs out has to know what is still on its way. No '@/' imports: node checks load this through food/types.ts.
const going = new Set<Promise<unknown>>()

/** Count this promise as a save in progress until it ends, well or badly. */
export function track<T>(save: Promise<T>): Promise<T> {
  const p: Promise<unknown> = save.then(() => {}, () => {}).then(() => going.delete(p))
  going.add(p)
  return save
}

export const saving = () => going.size > 0

/** Resolves when every save asked for so far has ended. Gives up after 10s, so a dead connection can't freeze the app. */
export async function settled() {
  const until = Date.now() + 10_000
  while (going.size && Date.now() < until)
    await Promise.race([Promise.all(going), new Promise((done) => setTimeout(done, until - Date.now()))])
}

let tail: Promise<unknown> = Promise.resolve()
/** Runs saves one at a time in tap order, so the last tap is the last write, also across tabs. Never read (GET) inside a job: reads wait for the queue. */
export function queued<T>(job: () => Promise<T>): Promise<T> {
  const p = tail.then(job)
  tail = p.catch(() => {})
  return track(p)
}
