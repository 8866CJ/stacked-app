import { useEffect, useRef } from 'react'
import { authClient } from '@/lib/auth'

export async function api<T>(path: string, init: Omit<RequestInit, 'body'> & { body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
  // Session expired: clear it so the app falls back to the login screen.
  if (res.status === 401) await authClient.signOut()
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `Request failed (${res.status})`)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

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
