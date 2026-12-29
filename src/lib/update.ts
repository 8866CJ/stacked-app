import { registerSW } from 'virtual:pwa-register'

// iOS keeps an installed app frozen in the background, so it never notices a new version by itself.
// Check whenever the app comes back to the front, and reload once the new version is in charge.
let ready = false
let asked = false // the Settings button was used: reload even though it sits in a sheet
const apply = () => {
  // not while something is being typed or a sheet is open; the next return to the app picks it up
  if (ready && (asked || (!document.querySelector('dialog[open]') && !document.activeElement?.matches('input, textarea, select')))) location.reload()
}

const check = async () => {
  const reg = await navigator.serviceWorker?.getRegistration()
  await reg?.update()
  return reg
}

/** For the Settings button. True if there is a new version; the app then reloads by itself. */
export async function checkForUpdate() {
  const reg = await check()
  const found = ready || !!(reg?.installing || reg?.waiting || reg?.active?.state === 'activating')
  if (found) {
    asked = true
    apply()
  }
  return found
}

export function startUpdates() {
  // Watch the browser's own event, not the plugin's onNeedReload: that one stops listening after a
  // failed download, so the app stayed old until it was closed. The empty callback stops its reload.
  let controlled = !!navigator.serviceWorker?.controller // false on the first ever visit: no reload then
  navigator.serviceWorker?.addEventListener('controllerchange', () => {
    if (controlled) {
      ready = true
      apply()
    }
    controlled = true
  })
  registerSW({ immediate: true, onNeedReload: () => {} })

  const back = () => {
    if (document.visibilityState !== 'visible') return
    apply()
    check().catch(() => {}) // offline
  }
  // iOS doesn't always send visibilitychange to a home screen app, so listen for the other two as well
  document.addEventListener('visibilitychange', back)
  window.addEventListener('pageshow', back)
  window.addEventListener('focus', back)
}
