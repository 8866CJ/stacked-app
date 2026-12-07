import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, money, useRefreshOnFocus } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'

type Last = { id: number; date: string; paycheckCents: number; balanceCents: number } | null
type Result = {
  paycheckCents: number
  savingsCents: number
  weeklyBudgetCents: number | null
  untrackedSpentCents: number
  untrackedIncomeCents: number
  firstCheckin: boolean
}

const today = () => new Date().toLocaleDateString('en-CA')
const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
// "", "12.5", "$1,200", "-5" -> cents; null if invalid. Blank is allowed only when `blank` is given.
const parse = (input: string, blank: number | null) => {
  const s = input.trim().replace(/^(-?)\$/, '$1').replace(/,/g, '')
  if (s === '') return blank
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Math.round(parseFloat(s) * 100) : null
}

export default function CheckIn({ onChange }: { onChange: () => Promise<void> }) {
  const [last, setLast] = useState<Last>(null)
  const [paycheck, setPaycheck] = useState('')
  const [balance, setBalance] = useState('')
  const [result, setResult] = useState<{ r: Result; prevDate: string | null } | null>(null)
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false)

  const load = useCallback(() => api<Last>('/api/money/checkins/last').then(setLast).catch(() => {}), [])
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
    const paycheckCents = parse(paycheck, 0), balanceCents = parse(balance, null)
    if (paycheckCents === null || paycheckCents < 0) return setError('Enter the paycheck as a dollar amount, or leave it blank.')
    if (balanceCents === null) return setError('Enter your current balance (0 is fine).')
    setError('')
    try {
      const r = await api<Result>('/api/money/checkins', { method: 'POST', body: { date: today(), paycheckCents, balanceCents } })
      setResult({ r, prevDate: last?.date ?? null })
      setPaycheck('')
      setBalance('')
      setArmed(false)
      await Promise.all([load(), onChange()])
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function undo() {
    try {
      await api('/api/money/checkins/last', { method: 'DELETE' })
      setResult(null)
      setArmed(false)
      await Promise.all([load(), onChange()])
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const r = result?.r
  return (
    <Card className="p-4">
      <form onSubmit={submit} className="grid gap-3">
        <h2 className="font-medium">Payday check-in</h2>
        <label className="grid gap-1 text-sm text-muted-foreground">
          Paycheck (leave blank if no paycheck)
          <Input className="h-11" inputMode="decimal" placeholder="$0" value={paycheck} onChange={(e) => setPaycheck(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm text-muted-foreground">
          Current balance in your spending account (with this paycheck in it)
          <Input className="h-11" inputMode="decimal" placeholder="$0" value={balance} onChange={(e) => setBalance(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="h-11">Check in</Button>
      </form>
      <p className="text-sm text-muted-foreground">
        {last ? `Last check-in: ${short(last.date)} · balance after savings ${money(last.balanceCents)}` : 'First check-in sets your starting balance.'}
      </p>
      {r && (
        <div className="grid gap-1 text-sm">
          <ul className="grid gap-1">
            {r.paycheckCents > 0 && <li>Logged {money(r.paycheckCents)} paycheck</li>}
            {r.savingsCents > 0 && <li className="font-semibold">Move {money(r.savingsCents)} to savings</li>}
            {r.weeklyBudgetCents !== null && <li>Weekly budget is now {money(r.weeklyBudgetCents)}</li>}
            {r.firstCheckin && <li>Starting balance saved.</li>}
            {r.untrackedSpentCents > 0 && <li>Found {money(r.untrackedSpentCents)} of spending since {result.prevDate && short(result.prevDate)}</li>}
            {r.untrackedIncomeCents > 0 && <li>Found {money(r.untrackedIncomeCents)} of extra income</li>}
          </ul>
          <Button variant={armed ? 'destructive' : 'ghost'} size="sm" className="h-9 w-fit" onClick={armed ? undo : () => setArmed(true)}>
            {armed ? 'Tap again to undo' : 'Undo'}
          </Button>
        </div>
      )}
    </Card>
  )
}
