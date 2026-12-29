import { Fragment, useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { api, cached, clearCache } from '@/lib/api'
import { flush, queued, settled } from '@/lib/saves'
import { checkForUpdate } from '@/lib/update'
import { authClient } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Alert, Loading, More, Segmented, Sheet, Skeleton } from '@/components/ui/kit'
import { widgetScript } from './widget'

const URL_BASE = `${location.origin}/api/quick`
// [button name, path, method, steps between "make a shortcut" and "show the answer"]
const SHORTCUTS = [
  ['Post URL and Return to Home Screen', '/ate', 'POST', null],
  ['Get Next Item and Return Home', '/next', 'GET', null],
  ['Log Weight and Return Home', '/weight', 'POST', 'weight'],
  ['Log Spend and Return Home', '/spend', 'POST', 'amount'],
] as const

const WIDGETS = [
  ['today', 'Medium. Next meal, progress, money and buttons.'],
  ['meals', 'Large. All meals today.'],
  ['meal', 'Small or lock screen. Next meal.'],
  ['workout', 'Small or lock screen. This week.'],
  ['level', 'Small or lock screen. Your level and XP.'],
  ['money', 'Small or lock screen. Left this week.'],
  ['protein', 'Small. The round lock screen one always shows this.'],
] as const

// For making the shortcut from a description. The key stays out: it's pasted into the finished shortcut by hand.
const prompt = (name: string, path: string, method: string, field: string | null) =>
  [
    `Make a shortcut named "${name}".`,
    field && `First, ask me for a number with the question "${field === 'weight' ? 'What do you weigh?' : 'How much did you spend?'}".`,
    `${field ? 'Then use' : 'Use'} Get Contents of URL with the address ${URL_BASE + path} and the method ${method}.`,
    'Add one header named Authorization with the value PASTE_KEY.',
    field && `Set the request body to JSON with one number field named ${field}, using the number I entered.`,
    'Show a notification with the text that the web address returned. Finally, go to the Home Screen. Do not add any other actions.',
  ].filter(Boolean).join(' ')

const TITLES = { '/ate': 'Ate it', '/next': "What's next", '/weight': 'Log weight', '/spend': 'Log spending' }

function Copy({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  useEffect(() => {
    if (!result) return
    const t = setTimeout(() => setResult(null), 2000)
    return () => clearTimeout(t)
  }, [result])
  return (
    <Button variant="outline" className="h-11" onClick={() => navigator.clipboard.writeText(text).then(() => setResult('copied'), () => setResult('failed'))}>
      <span aria-live="polite">
        <span key={result} className={result ? 'enter flex items-center gap-1.5' : 'flex'}>
          {result === 'copied' && <Check />}
          {result === 'copied' ? 'Copied' : result === 'failed' ? "Couldn't copy" : label}
        </span>
      </span>
    </Button>
  )
}

function Phone() {
  const [exists, setExists] = useState<boolean | null>(null) // null = still asking
  const [busy, setBusy] = useState<'POST' | 'DELETE' | null>(null)
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])
  useEffect(() => {
    api<{ exists: boolean }>('/api/quick-key').then((r) => setExists(r.exists), (e) => { setExists(false); setError((e as Error).message) })
  }, [])
  async function change(method: 'POST' | 'DELETE') {
    setBusy(method)
    setArmed(false)
    try {
      const r = await api<{ key: string } | undefined>('/api/quick-key', { method })
      setKey(r?.key ?? '')
      setExists(method === 'POST')
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(null)
  }
  return (
    <div className="grid gap-3">
      <p className="type-caption text-muted-foreground">Home screen buttons that log things without opening Stacked. Set them up once in Apple's Shortcuts app.</p>
      <Alert>{error}</Alert>
      <div className="grid gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h3 className="type-heading">1. Get your key</h3>
        {exists === null ? (
          <Loading><Skeleton className="h-11" /></Loading>
        ) : key ? (
          <>
            <p className="rounded-lg bg-muted p-3 type-caption font-mono break-all select-all">{key}</p>
            <Copy text={`Bearer ${key}`} label="Copy key for Shortcuts" />
            <p className="type-caption text-muted-foreground">Shown once. Treat it like a password: anyone who has it can log to your account.</p>
          </>
        ) : (
          <>
            <Button className="h-11" disabled={busy !== null} onClick={() => change('POST')}>{busy === 'POST' ? (exists ? 'Replacing…' : 'Creating…') : exists ? 'Replace my key' : 'Create my key'}</Button>
            {exists && <p className="type-caption text-muted-foreground">You already have one. Replacing it stops your current buttons until you paste the new key.</p>}
          </>
        )}
        {exists && <Button variant="ghost" className="h-11 text-destructive" disabled={busy !== null} onClick={() => (armed ? change('DELETE') : setArmed(true))}>{busy === 'DELETE' ? 'Turning off…' : armed ? 'Tap again to turn off' : 'Turn off phone buttons'}</Button>}
      </div>

      <div className="mt-3 grid gap-1">
        <h3 className="type-heading">2. Make a button</h3>
        <p className="type-caption text-muted-foreground">Your iPhone can build these from a prompt on iOS 27 with an iPhone 15 Pro or newer. Otherwise, make them by hand. Keep your key out of the prompt.</p>
      </div>
      {SHORTCUTS.map(([name, path, method, field]) => (
        <More key={path} title={TITLES[path]}>
          <ol className="grid list-decimal gap-2 pl-5">
            <li>Copy the prompt. In Shortcuts, tap +, then paste it into the box that asks you to describe a shortcut.</li>
            <li>Open the new shortcut and replace <b>PASTE_KEY</b> with your key, including the word Bearer.</li>
            <li>Run it once to check it. Then add the Shortcuts widget to your home screen and pick it.</li>
          </ol>
          <Copy text={prompt(name, path, method, field)} label="Copy prompt" />
          <details>
          <summary className="press type-label flex min-h-11 cursor-pointer items-center rounded-lg text-muted-foreground underline underline-offset-4">Make it by hand instead</summary>
          <div className="enter grid gap-3">
          <ol className="grid list-decimal gap-2 pl-5">
            <li>In Shortcuts, tap + and name it "{name}".</li>
            {field && <li>Add "Ask for Input". Set the type to Number.</li>}
            <li>Add "Get Contents of URL" and paste the address below.</li>
            {method === 'POST' && <li>Tap the arrow on it. Set Method to POST.</li>}
            <li>{method === 'GET' && 'Tap the arrow on it. '}Under Headers add <b>Authorization</b>, and paste your key as its value.</li>
            {field && <li>Under Request Body pick JSON. Add a Number field named <b>{field}</b> and choose Provided Input as its value.</li>}
            <li>Add "Show Notification" and choose Contents of URL as the text.</li>
            <li>Add "Go to Home Screen".</li>
            <li>Press and hold your home screen, add the Shortcuts widget, and pick this shortcut.</li>
          </ol>
          <Copy text={URL_BASE + path} label="Copy address" />
          </div>
          </details>
        </More>
      ))}

      <h3 className="type-heading mt-3">3. Widgets (optional)</h3>
      <More title="Set up the widgets">
        <ol className="grid list-decimal gap-2 pl-5">
          <li>Install the free app Scriptable from the App Store.</li>
          <li>Tap + in Scriptable, paste the script below, and name it Stacked.</li>
          <li>Tap play and paste your key when it asks. Lost it? It's the Authorization value in any of your shortcuts.</li>
          <li>Add a Scriptable widget to your home screen, press and hold it, tap Edit Widget, and set Script to Stacked.</li>
          <li>To choose what it shows, type a name from the list below into Parameter.</li>
          <li>Set When Interacting to Run Script. Then Ate it saves and updates the widget right there. Update Scriptable if the button still opens Shortcuts.</li>
        </ol>
        <Copy text={widgetScript(location.origin)} label="Copy widget script" />
        <dl className="type-caption grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {WIDGETS.map(([name, what]) => (
            <Fragment key={name}><dt>{name}</dt><dd className="text-muted-foreground">{what}</dd></Fragment>
          ))}
        </dl>
        <p className="type-caption text-muted-foreground">The other buttons run your shortcuts, so keep the names Log Spend and Return Home, and Log Weight and Return Home. After a change in Stacked, tap the round arrow on the widget to update it.</p>
      </More>
    </div>
  )
}

type WeightUnit = 'lb' | 'kg'

export default function Settings({ onClose, onUnit }: { onClose: () => void; onUnit: () => void }) {
  const [unit, setUnit] = useState<WeightUnit>(() => cached<{ unit: WeightUnit }>('/api/prefs')?.unit ?? 'lb')
  const [phone, setPhone] = useState(false)
  const [update, setUpdate] = useState('Check for updates')
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')
  const taps = useRef(0)
  const saved = useRef(unit) // what the server last agreed to
  useEffect(() => {
    api<{ unit: WeightUnit }>('/api/prefs').then(
      (p) => { if (!taps.current) setUnit((saved.current = p.unit)) },
      (e) => setError((e as Error).message),
    )
  }, [])
  // The switch moves at once; the screen behind reloads when the last save lands.
  function pick(u: WeightUnit) {
    const n = ++taps.current
    setUnit(u)
    setError('')
    const done = () => { if (n === taps.current) { clearCache(); onUnit() } }
    queued(() => api('/api/prefs', { method: 'PUT', body: { unit: u } })).then(
      () => { saved.current = u; done() },
      (e: Error) => { if (n !== taps.current) return; setUnit(saved.current); setError(e.message); done() },
    )
  }
  if (phone) return <Sheet key="phone" title="iPhone setup" onClose={() => setPhone(false)}><Phone /></Sheet>
  return (
    <Sheet key="settings" title="Settings" onClose={onClose}>
      <Alert>{error}</Alert>
      <div className="grid gap-2">
        <p className="type-label text-muted-foreground">Weight units</p>
        <Segmented label="Weight units" options={[['lb', 'Pounds'], ['kg', 'Kilograms']]} value={unit} onChange={pick} />
      </div>
      <Button variant="outline" className="h-12 justify-start px-4" onClick={() => setPhone(true)}>Set up iPhone buttons and widgets</Button>
      <Button
        variant="outline"
        className="h-12 justify-start px-4"
        disabled={update === 'Checking…' || update === 'Updating…'}
        onClick={() => {
          setUpdate('Checking…')
          checkForUpdate().then((found) => setUpdate(found ? 'Updating…' : 'You have the latest version'), () => setUpdate("Couldn't check. Are you online?"))
        }}
      >
        <span aria-live="polite">{update}</span>
      </Button>
      <Button variant="ghost" className="h-12 text-muted-foreground" disabled={leaving} onClick={async () => { setLeaving(true); flush(); await settled(); onClose(); clearCache(); authClient.signOut() }}>{leaving ? 'Logging out…' : 'Log out'}</Button>
    </Sheet>
  )
}
