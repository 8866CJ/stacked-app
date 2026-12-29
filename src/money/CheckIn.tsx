import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, cached, money, today, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, More } from '@/components/ui/kit'

type Last = { id: number; date: string; paycheckCents: number; balanceCents: number } | null
type Result = {
  paycheckCents: number
  savingsCents: number
  weeklyBudgetCents: number | null
  untrackedSpentCents: number
  untrackedIncomeCents: number
  firstCheckin: boolean
}

const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
// "", "12.5", "$1,200", "-5" -> cents; null if invalid. Blank is allowed only when `blank` is given.
const parse = (input: string, blank: number | null) => {
  const s = input.trim().replace(/^(-?)\$/, '$1').replace(/,/g, '')
  if (s === '') return blank
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Math.round(parseFloat(s) * 100) : null
}

export default function CheckIn({ onChange }: { onChange: () => Promise<void> }) {
  // undefined = not loaded yet, null = never checked in
  const [last, setLast] = useState<Last | undefined>(() => cached<Last>('/api/money/checkins/last') ?? undefined)
  const [paycheck, setPaycheck] = useState('')
  const [balance, setBalance] = useState('')
  const [result, setResult] = useState<{ r: Result; prevDate: string | null } | null>() // null = undone, keeps the section open
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState<'' | 'in' | 'undo'>('')

  const seq = useRef(0) // an older answer must not replace a newer one
  const load = useCallback(() => {
    const n = ++seq.current
    return api<Last>('/api/money/checkins/last').then((l) => { if (n === seq.current) setLast(l) }).catch(() => {})
  }, [])
  useEffect(() => {
    load()
  }, [load])
  useRefreshOnFocus(load)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const paycheckCents = parse(paycheck, 0), balanceCents = parse(balance, null)
    if (paycheckCents === null || paycheckCents < 0) return setError('Enter the paycheck as a dollar amount, or leave it blank.')
    if (balanceCents === null) return setError('Enter your current balance (0 is fine).')
    setError('')
    setBusy('in')
    try {
      const r = await api<Result>('/api/money/checkins', { method: 'POST', body: { date: today(), paycheckCents, balanceCents } })
      setResult({ r, prevDate: last?.date ?? null })
      setPaycheck('')
      setBalance('')
      setArmed(false)
      setBusy('')
      await Promise.all([load(), onChange()])
    } catch (err) {
      setError((err as Error).message)
      setBusy('')
    }
  }

  async function undo() {
    if (busy) return // a second undo would take back the check-in before this one
    setBusy('undo')
    setError('')
    try {
      await api('/api/money/checkins/last', { method: 'DELETE' })
      setResult(null)
      setArmed(false)
      await Promise.all([load(), onChange()])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy('')
    }
  }

  const r = result?.r
  const due = last === null || (!!last && Date.parse(today()) - Date.parse(last.date) >= 14 * 86400000)
  return (
    <More title={due ? 'Payday check-in is due' : 'Payday check-in'} open={result !== undefined}>
      <form onSubmit={submit} className="grid gap-3">
        <label className="type-label grid gap-1 text-muted-foreground">
          Paycheck (leave blank if no paycheck)
          <Input className="h-11 text-foreground" inputMode="decimal" placeholder="$0" value={paycheck} onChange={(e) => setPaycheck(e.target.value)} />
        </label>
        <label className="type-label grid gap-1 text-muted-foreground">
          Current balance in your spending account (with this paycheck in it)
          <Input className="h-11 text-foreground" inputMode="decimal" placeholder="$0" value={balance} onChange={(e) => setBalance(e.target.value)} />
        </label>
        <Alert>{error}</Alert>
        <Button type="submit" className="h-11" disabled={!!busy}>{busy === 'in' ? 'Checking in…' : 'Check in'}</Button>
      </form>
      {r && (
        <div role="status" className="grid gap-2">
          <ul className="stagger grid gap-1 text-muted-foreground">
            {r.savingsCents > 0 && <li className="type-heading text-foreground">Move {money(r.savingsCents)} to savings</li>}
            {r.paycheckCents > 0 && <li>Logged {money(r.paycheckCents)} paycheck</li>}
            {r.weeklyBudgetCents !== null && <li>Weekly budget is now {money(r.weeklyBudgetCents)}</li>}
            {r.firstCheckin && <li>Starting balance saved.</li>}
            {r.untrackedSpentCents > 0 && <li>Found {money(r.untrackedSpentCents)} of spending since {result.prevDate && short(result.prevDate)}</li>}
            {r.untrackedIncomeCents > 0 && <li>Found {money(r.untrackedIncomeCents)} of extra income</li>}
          </ul>
          <Button key={armed ? 'armed' : 'idle'} variant={armed ? 'destructive' : 'ghost'} className={armed ? 'enter h-11' : 'h-11'} disabled={!!busy} onClick={armed ? undo : () => setArmed(true)}>
            {busy === 'undo' ? 'Undoing…' : armed ? 'Tap again to undo' : 'Undo'}
          </Button>
        </div>
      )}
      {last !== undefined && (
        <p className="type-caption text-muted-foreground">
          {last ? `Last check-in: ${short(last.date)} · balance after savings ${money(last.balanceCents)}` : 'First check-in sets your starting balance.'}
        </p>
      )}
    </More>
  )
}
