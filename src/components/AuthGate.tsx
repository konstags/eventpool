import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { rememberIntendedHash } from '../lib/authRedirect'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RESEND_COOLDOWN_SEC = 60

function describeAuthError(error: unknown): string {
  const e = (error ?? {}) as { message?: string; code?: string; status?: number }
  const msg = (e.message ?? '').toLowerCase()
  const code = (e.code ?? '').toLowerCase()

  if (
    e.status === 429 ||
    code.includes('rate_limit') ||
    msg.includes('rate limit') ||
    msg.includes('only request this after') ||
    msg.includes('too many')
  ) {
    return 'Too many code requests right now. Please wait a minute and try again.'
  }
  if (
    code.includes('otp_expired') ||
    msg.includes('expired') ||
    msg.includes('invalid') ||
    msg.includes('token')
  ) {
    return 'That code is wrong or has expired. Check the digits or ask for a new code.'
  }
  if (msg.includes('email')) {
    return 'Please enter a valid email address.'
  }
  return e.message || 'Something went wrong. Please try again.'
}

export default function AuthGate({ initialError = null }: { initialError?: string | null }) {
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(initialError)
  const [info, setInfo] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = window.setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1))
    }, 1000)
    return () => window.clearInterval(t)
  }, [cooldown])

  async function sendCode(e?: React.FormEvent) {
    if (e) e.preventDefault()
    const trimmed = email.trim().toLowerCase()
    setError(null)
    setInfo(null)
    if (!EMAIL_RE.test(trimmed)) {
      setError('Please enter a valid email address.')
      return
    }
    setBusy(true)
    rememberIntendedHash()
    try {
      const { error: err } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: { shouldCreateUser: true },
      })
      if (err) throw err
      setEmail(trimmed)
      setCode('')
      setStep('code')
      setCooldown(RESEND_COOLDOWN_SEC)
      setInfo('We sent a sign-in code to ' + trimmed + '. Check your inbox.')
    } catch (err) {
      setError(describeAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault()
    const digits = code.replace(/\D/g, '')
    setError(null)
    if (digits.length < 6 || digits.length > 8) {
      setError('Please enter the code from your email.')
      return
    }
    setBusy(true)
    try {
      const { error: err } = await supabase.auth.verifyOtp({
        email,
        token: digits,
        type: 'email',
      })
      if (err) throw err
      // onAuthStateChange in App.tsx picks up the session and keeps the current URL hash.
    } catch (err) {
      setError(describeAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="hf-card hf-auth-card" aria-labelledby="hf-auth-title">
      <h1 id="hf-auth-title" className="hf-page-title" style={{ marginTop: 0 }}>
        Sign in to EventPool
      </h1>

      {step === 'email' ? (
        <form onSubmit={sendCode} noValidate>
          <p className="hf-page-note">
            Enter your email and we'll send you a sign-in code. No password needed.
          </p>
          <label className="hf-auth-label" htmlFor="hf-auth-email">
            Email address
          </label>
          <input
            id="hf-auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="hf-input"
          />
          {error && (
            <p role="alert" className="hf-min-err" style={{ margin: '8px 0 0' }}>
              {error}
            </p>
          )}
          <div className="hf-auth-actions">
            <button type="submit" className="hf-btn hf-btn-primary" disabled={busy}>
              {busy ? 'Sending...' : 'Send code'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={verifyCode} noValidate>
          <p className="hf-page-note">
            {info ?? 'Enter the code sent to ' + email + '.'}
          </p>
          <label className="hf-auth-label" htmlFor="hf-auth-code">
            Sign-in code
          </label>
          <input
            id="hf-auth-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
            placeholder="12345678"
            className="hf-input hf-code-input"
          />
          {error && (
            <p role="alert" className="hf-min-err" style={{ margin: '8px 0 0' }}>
              {error}
            </p>
          )}
          <div className="hf-auth-actions">
            <button type="submit" className="hf-btn hf-btn-primary" disabled={busy}>
              {busy ? 'Checking...' : 'Verify'}
            </button>
            <button
              type="button"
              className="hf-btn hf-btn-ghost"
              disabled={busy || cooldown > 0}
              onClick={() => sendCode()}
            >
              {cooldown > 0 ? 'Resend code (' + cooldown + 's)' : 'Resend code'}
            </button>
            <button
              type="button"
              className="hf-link-btn"
              disabled={busy}
              onClick={() => {
                setStep('email')
                setCode('')
                setError(null)
                setInfo(null)
              }}
            >
              Use a different email
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
