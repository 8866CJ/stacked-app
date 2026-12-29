import { useEffect, useRef } from 'react'
import { authClient } from '@/lib/auth'
import { afterHeld, settled, track } from './saves'

// Last GET answer per URL, so switching tabs shows the old data at once instead of flashing "Loading…".
const cache = new Map<string, unknown>()
export const cached = <T>(path: string): T | null => (cache.get(path) as T | undefined) ?? null
export const clearCache = () => cache.clear()

type Init = Omit<RequestInit, 'body'> & { body?: unknown }
let saves = 0 // how many saves have started, to spot a read that began before one

export function api<T>(path: string, init: Init = {}): Promise<T> {
  if (init.method && init.method !== 'GET') {
    saves++
    // A delete still waiting out its undo goes first: it could hit the row this one writes.
    // Not for the achievements pop-up, which marks things seen on its own and touches nothing else.
    const first = path.startsWith('/api/achievements') ? null : afterHeld()
    return track(first ? first.then(() => send<T>(path, init)) : send<T>(path, init))
  }
  return read<T>(path, init)
}

// A read never overtakes a save, whichever tab it came from, and an answer from before a save isn't kept.
async function read<T>(path: string, init: Init) {
  await settled()
  const before = saves
  const data = await send<T>(path, init)
  if (before === saves) cache.set(path, data)
  return data
}

async function send<T>(path: string, init: Init): Promise<T> {
  const write = !!init.method && init.method !== 'GET'
  const res = await fetch(path, {
    ...init,
    keepalive: write, // a save that has left still arrives if the app is closed or reloads
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
  // Session expired: clear it so the app falls back to the login screen.
  if (res.status === 401) {
    clearCache()
    await authClient.signOut()
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `Request failed (${res.status})`)
  }
  if (write && !path.startsWith('/api/achievements')) {
    window.dispatchEvent(new Event('stacked:saved')) // the achievements pop-up listens for this
    freshen()
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

// After a save, quietly read what other tabs show again, so they don't open on the old numbers.
let timer: ReturnType<typeof setTimeout> | undefined
function freshen() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    const d = today()
    for (const path of cache.keys())
      if (path === `/api/today?date=${d}` || path === `/api/food/day?date=${d}` || path === `/api/money/summary?today=${d}` || path === '/api/progress/weights') read(path, {}).catch(() => {})
  }, 300)
}

export const today = () => new Date().toLocaleDateString('en-CA')
export const addDays = (d: string, n: number) => {
  const x = new Date(d + 'T00:00:00')
  x.setDate(x.getDate() + n)
  return x.toLocaleDateString('en-CA')
}
/** Monday of the week containing d */
export const monday = (d: string) => addDays(d, -((new Date(d + 'T00:00:00').getDay() + 6) % 7))

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
export const money = (cents: number) => usd.format(cents / 100)

/** "12", "12.5", "$12.50" -> cents; null if invalid or <= 0 */
export function toCents(input: string): number | null {
  const s = input.trim().replace(/^\$/, '').replace(/,/g, '')
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null
  const cents = Math.round(parseFloat(s) * 100)
  return cents > 0 ? cents : null
}

/** Calls refresh when the app returns to the foreground (throttled to once per 5s). */
export function useRefreshOnFocus(refresh: () => void) {
  const ref = useRef(refresh)
  useEffect(() => {
    ref.current = refresh
  })
  useEffect(() => {
    let last = Date.now()
    const go = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 5000) return
      last = Date.now()
      ref.current()
    }
    document.addEventListener('visibilitychange', go)
    window.addEventListener('focus', go)
    return () => {
      document.removeEventListener('visibilitychange', go)
      window.removeEventListener('focus', go)
    }
  }, [])
}
