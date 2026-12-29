// One answer shared by the card, the page and the pop-up. Requests never overlap, so an old answer can't replace a newer one.
import { useEffect, useSyncExternalStore } from 'react'
import { api, cached, today, useRefreshOnFocus } from '@/lib/api'
import type { Achievements } from './types'

const path = () => `/api/achievements?today=${today()}`
let running: Promise<void> | null = null
let stale = false
let failed = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}

/** Fetch now. `saved` means something changed, so a request already on its way is too old and one more follows it. */
export function load(saved = false): Promise<void> {
  if (running) {
    stale ||= saved
    return running
  }
  running = (async () => {
    do {
      stale = false
      try {
        await api(path())
        failed = false
      } catch {
        failed = true
      }
      emit()
    } while (stale)
    running = null
  })()
  return running
}

export function retry() {
  failed = false
  emit()
  load()
}

export const useData = () => useSyncExternalStore(subscribe, () => cached<Achievements>(path()))

/** The data, loaded on mount and when the app comes back. */
export function useAchievements() {
  const data = useData()
  const error = useSyncExternalStore(subscribe, () => failed)
  useEffect(() => {
    load()
  }, [])
  useRefreshOnFocus(load)
  return { data, error }
}

export const OPEN = 'stacked:achievements'
/** Opens the achievements page from anywhere. <UnlockPopup /> is what shows it. */
export const openAchievements = () => void window.dispatchEvent(new Event(OPEN))
