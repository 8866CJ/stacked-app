import { useEffect, useState, type FormEvent } from 'react'
import { authClient } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/kit'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function Login() {
  const [signupOpen, setSignupOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch('/api/setup')
      .then((r) => r.json() as Promise<{ signupOpen: boolean }>)
      .then((d) => setSignupOpen(d.signupOpen))
      .catch(() => {})
  }, [])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const email = String(f.get('email'))
    const password = String(f.get('password'))
    setBusy(true)
    setError('')
    try {
      const { error } = signupOpen
        ? await authClient.signUp.email({ email, password, name: String(f.get('name')) })
        : await authClient.signIn.email({ email, password })
      if (error) setError(error.message ?? 'Something went wrong.')
    } catch {
      setError("Can't reach the server. Check your connection.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <h1 className="type-display">Stacked</h1>
        <p className="text-muted-foreground">
          {signupOpen ? 'Create your account. Sign-up locks after this.' : 'Log in to continue.'}
        </p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {signupOpen && (
          <div className="grid gap-2">
            <Label className="type-label" htmlFor="name">Name</Label>
            <Input className="h-11 md:text-base" id="name" name="name" autoComplete="name" readOnly={busy} required />
          </div>
        )}
        <div className="grid gap-2">
          <Label className="type-label" htmlFor="email">Email</Label>
          <Input className="h-11 md:text-base" id="email" name="email" type="email" autoComplete="email" readOnly={busy} required />
        </div>
        <div className="grid gap-2">
          <Label className="type-label" htmlFor="password">Password</Label>
          <Input
            className="h-11 md:text-base"
            readOnly={busy}
            id="password"
            name="password"
            type="password"
            minLength={8}
            autoComplete={signupOpen ? 'new-password' : 'current-password'}
            required
          />
        </div>
        {/* cleared on each try, so the same wrong password shakes again */}
        <Alert>{error}</Alert>
        <Button type="submit" className="h-11" disabled={busy}>
          {busy ? (signupOpen ? 'Creating account…' : 'Logging in…') : signupOpen ? 'Create account' : 'Log in'}
        </Button>
      </form>
    </main>
  )
}
