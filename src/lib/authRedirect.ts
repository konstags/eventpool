import type { EmailOtpType } from '@supabase/supabase-js'
import { supabase } from './supabase'

const INTENDED_KEY = 'hf-intended-hash'
const ROUTE_RE = /^#\/[\w-]*$/

export const LINK_EXPIRED_MESSAGE =
  "This sign-in link has expired or was already used. Enter your email to get a new code."

// Remember the page the person was on, so a sign-in link from email lands them back there.
export function rememberIntendedHash() {
  const h = window.location.hash
  if (ROUTE_RE.test(h)) localStorage.setItem(INTENDED_KEY, h)
}

function intendedHash(): string {
  const saved = localStorage.getItem(INTENDED_KEY)
  localStorage.removeItem(INTENDED_KEY)
  return saved && ROUTE_RE.test(saved) ? saved : '#/hikes'
}

function cleanUrl(hash: string) {
  window.history.replaceState(null, '', window.location.pathname + hash)
}

export type RedirectResult = 'none' | 'signed-in' | 'expired'

// Handles sign-in links from emails: implicit #access_token, PKCE ?code=, and ?token_hash=&type=.
// Runs once per page load (React StrictMode mounts effects twice in development).
let pending: Promise<RedirectResult> | null = null
export function handleAuthRedirect(): Promise<RedirectResult> {
  if (!pending) pending = processRedirect()
  return pending
}

async function processRedirect(): Promise<RedirectResult> {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const query = new URLSearchParams(window.location.search)

  const hasError = hash.get('error') || hash.get('error_code') || query.get('error') || query.get('error_code')
  const accessToken = hash.get('access_token')
  const refreshToken = hash.get('refresh_token')
  const code = query.get('code')
  const tokenHash = query.get('token_hash')
  const type = query.get('type') as EmailOtpType | null

  if (!hasError && !(accessToken && refreshToken) && !code && !(tokenHash && type)) {
    return 'none'
  }

  const target = intendedHash()
  try {
    if (hasError) throw new Error('link error')
    if (accessToken && refreshToken) {
      const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      if (error) throw error
    } else if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (error) throw error
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      if (error) throw error
    }
    cleanUrl(target)
    return 'signed-in'
  } catch {
    cleanUrl(target)
    return 'expired'
  }
}
