import { useEffect, useState } from 'react'
import { api, clearCache } from '@/lib/api'
import { authClient } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Alert, More, Segmented, Sheet } from '@/components/ui/kit'
import { widgetScript } from './widget'

const URL_BASE = `${location.origin}/api/quick`
// [button name, path, method, steps between "make a shortcut" and "show the answer"]
const SHORTCUTS = [
  ['Ate it', '/ate', 'POST', null],
  ["What's next", '/next', 'GET', null],
  ['Log weight', '/weight', 'POST', 'weight'],
  ['Log spending', '/spend', 'POST', 'amount'],
] as const

function Copy({ text, label }: { text: string; label: string }) {
  const [msg, setMsg] = useState(label)
  return (
    <Button variant="outline" className="h-11" onClick={() => navigator.clipboard.writeText(text).then(() => setMsg('Copied'), () => setMsg("Couldn't copy"))}>
      <span aria-live="polite">{msg}</span>
    </Button>
  )
}

function Phone() {
  const [exists, setExists] = useState(false)
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])
  useEffect(() => {
    api<{ exists: boolean }>('/api/quick-key').then((r) => setExists(r.exists), (e) => setError((e as Error).message))
  }, [])
  async function change(method: 'POST' | 'DELETE') {
    try {
      const r = await api<{ key: string } | undefined>('/api/quick-key', { method })
      setKey(r?.key ?? '')
      setExists(method === 'POST')
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">Home screen buttons that log things without opening Stacked. Set them up once in Apple's Shortcuts app.</p>
      <Alert>{error}</Alert>
      <div className="grid gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h3 className="font-medium">1. Get your key</h3>
        {key ? (
          <>
            <p className="rounded-lg bg-muted p-3 font-mono text-xs break-all select-all">{key}</p>
            <Copy text={`Bearer ${key}`} label="Copy key for Shortcuts" />
            <p className="text-sm text-muted-foreground">Shown once. Treat it like a password: anyone who has it can log to your account.</p>
          </>
        ) : (
          <>
            <Button className="h-11" onClick={() => change('POST')}>{exists ? 'Replace my key' : 'Create my key'}</Button>
            {exists && <p className="text-sm text-muted-foreground">You already have one. Replacing it stops your current buttons until you paste the new key.</p>}
          </>
        )}
        {exists && <Button variant="ghost" className="h-11 text-destructive" onClick={() => (armed ? change('DELETE') : setArmed(true))}>{armed ? 'Tap again to turn off' : 'Turn off phone buttons'}</Button>}
      </div>

      <h3 className="mt-1 font-medium">2. Make a button</h3>
      {SHORTCUTS.map(([name, path, method, field]) => (
        <More key={path} title={name}>
          <ol className="grid list-decimal gap-2 pl-5 text-sm">
            <li>In Shortcuts, tap + and name it "{name}".</li>
            {field && <li>Add "Ask for Input". Set the type to Number.</li>}
            <li>Add "Get Contents of URL" and paste the address below.</li>
            {method === 'POST' && <li>Tap the arrow on it. Set Method to POST.</li>}
            <li>{method === 'GET' && 'Tap the arrow on it. '}Under Headers add <b>Authorization</b>, and paste your key as its value.</li>
            {field && <li>Under Request Body pick JSON. Add a Number field named <b>{field}</b> and choose Provided Input as its value.</li>}
            <li>Add "Show Notification" and choose Contents of URL as the text.</li>
            <li>Press and hold your home screen, add the Shortcuts widget, and pick this shortcut.</li>
          </ol>
          <Copy text={URL_BASE + path} label="Copy address" />
        </More>
      ))}

      <h3 className="mt-1 font-medium">3. Widget (optional)</h3>
      <More title="Show today on your home screen">
        <ol className="grid list-decimal gap-2 pl-5 text-sm">
          <li>Install the free app Scriptable from the App Store.</li>
          <li>Tap + in Scriptable, paste the script, and name it Stacked.</li>
          <li>Add a Scriptable widget to your home screen, press and hold it, tap Edit Widget, and pick Stacked.</li>
        </ol>
        {key ? <Copy text={widgetScript(location.origin, key)} label="Copy widget script" /> : <p className="text-sm text-muted-foreground">Create or replace your key above first. The script needs it.</p>}
        <p className="text-sm text-muted-foreground">iPhone decides when widgets refresh, so it can be a bit behind. Tapping it opens Safari, where you log in once.</p>
      </More>
    </div>
  )
}

export default function Settings({ onClose, onUnit }: { onClose: () => void; onUnit: () => void }) {
  const [unit, setUnit] = useState<'lb' | 'kg'>('lb')
  const [phone, setPhone] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    api<{ unit: 'lb' | 'kg' }>('/api/prefs').then((p) => setUnit(p.unit), (e) => setError((e as Error).message))
  }, [])
  async function pick(u: 'lb' | 'kg') {
    try {
      await api('/api/prefs', { method: 'PUT', body: { unit: u } })
      setUnit(u)
      clearCache()
      onUnit()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  if (phone) return <Sheet key="phone" title="iPhone buttons" onClose={() => setPhone(false)}><Phone /></Sheet>
  return (
    <Sheet key="settings" title="Settings" onClose={onClose}>
      <Alert>{error}</Alert>
      <div className="grid gap-2">
        <p className="text-sm text-muted-foreground">Weight units</p>
        <Segmented label="Weight units" options={[['lb', 'Pounds'], ['kg', 'Kilograms']]} value={unit} onChange={pick} />
      </div>
      <Button variant="outline" className="h-12 justify-start px-4 text-base" onClick={() => setPhone(true)}>Set up iPhone buttons</Button>
      <Button variant="ghost" className="h-12 text-base text-muted-foreground" onClick={() => { onClose(); clearCache(); authClient.signOut() }}>Log out</Button>
    </Sheet>
  )
}
