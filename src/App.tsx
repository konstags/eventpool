import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { getMyProfile, type Profile } from './lib/profile'
import AuthGate from './components/AuthGate'
import { handleAuthRedirect, LINK_EXPIRED_MESSAGE } from './lib/authRedirect'
import ProfileForm from './components/ProfileForm'
import HikingEvents, { type HikeView } from './components/HikingEvents'
import HelpPage from './components/HelpPage'
import './styles/ui.css'

type AppView = HikeView | 'profile' | 'help'

const TABS: Array<{ view: AppView; hash: string; label: string }> = [
  { view: 'hikes', hash: '#/hikes', label: 'Events' },
  { view: 'my', hash: '#/my-hikes', label: 'My events' },
  { view: 'organizer', hash: '#/organizer', label: 'Organizer' },
  { view: 'profile', hash: '#/profile', label: 'My profile' },
]

function viewFromHash(): AppView {
  const h = window.location.hash
  if (h === '#/help' || h.startsWith('#/help#') || h.startsWith('#/help?')) return 'help'
  return TABS.find((t) => h === t.hash || h.startsWith(t.hash + '#') || h.startsWith(t.hash + '?'))?.view ?? 'hikes'
}

function isRealAccount(user: User | null | undefined): user is User {
  return Boolean(user && !user.is_anonymous && user.email)
}

function App() {
  const [view, setView] = useState<AppView>(viewFromHash)
  const [authReady, setAuthReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [linkSigningIn, setLinkSigningIn] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)

  useEffect(() => {
    const onHash = () => setView(viewFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    let active = true
    // Id of the user whose profile is loaded (or being loaded). undefined = nothing loaded yet.
    let loadedUserId: string | null | undefined = undefined

    async function handleUser(nextUser: User | null) {
      if (!active) return
      // supabase-js re-emits SIGNED_IN / TOKEN_REFRESHED when the tab becomes visible again.
      // Same user: nothing to reload. Reloading would blank the profile, show "Loading..."
      // and unmount open forms (New event, details editor, Join form), losing what was typed.
      if (loadedUserId !== undefined && isRealAccount(nextUser) && nextUser.id === loadedUserId) return
      // Clear any leftover anonymous session from before accounts were added.
      if (nextUser && !isRealAccount(nextUser)) {
        await supabase.auth.signOut({ scope: 'local' })
        if (!active) return
        loadedUserId = null
        setUser(null)
        setProfile(null)
        setAuthReady(true)
        return
      }

      loadedUserId = nextUser?.id ?? null
      setUser(nextUser)
      if (!nextUser) {
        setProfile(null)
        setAuthReady(true)
        return
      }

      setProfile(undefined)
      try {
        const p = await getMyProfile(nextUser.id)
        if (active) setProfile(p)
      } catch {
        if (active) setProfile(null)
      } finally {
        if (active) setAuthReady(true)
      }
    }

    let subscription: { unsubscribe: () => void } | null = null

    async function init() {
      const h = window.location.hash + window.location.search
      if (/access_token=|error=|error_code=|[?&]code=|token_hash=/.test(h)) setLinkSigningIn(true)
      const result = await handleAuthRedirect()
      if (!active) return
      setLinkSigningIn(false)
      if (result === 'expired') setLinkError(LINK_EXPIRED_MESSAGE)
      setView(viewFromHash())

      const { data: { session } } = await supabase.auth.getSession()
      await handleUser(session?.user ?? null)

      const sub = supabase.auth.onAuthStateChange((event, s) => {
        if (event === 'INITIAL_SESSION') return
        handleUser(s?.user ?? null)
      })
      subscription = sub.data.subscription
    }
    init()

    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [])

  async function handleSignOut() {
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
  }

  const signedIn = isRealAccount(user)
  const needsProfile = signedIn && profile === null

  return (
    <>
      <header className="hf-header">
        <div className="hf-header-inner">
          <a href="#/hikes" className="hf-brand">
            {'🥾'} EventPool
            <span className="hf-tagline">Less organizing. More hiking.</span>
          </a>
          {signedIn && (
            <div className="hf-header-right">
              {!needsProfile && (
                <nav className="hf-tabs" aria-label="Main">
                  {TABS.map((t) => (
                    <a
                      key={t.view}
                      href={t.hash}
                      className={'hf-tab' + (view === t.view ? ' hf-tab-active' : '')}
                      aria-current={view === t.view ? 'page' : undefined}
                    >
                      {t.label}
                    </a>
                  ))}
                </nav>
              )}
              <div className="hf-header-actions">
                {!needsProfile && (
                  <a
                    href="#/help"
                    className={'hf-help-link' + (view === 'help' ? ' is-active' : '')}
                    aria-current={view === 'help' ? 'page' : undefined}
                  >
                    Help
                  </a>
                )}
                <button
                  type="button"
                  className="hf-signout-btn"
                  onClick={handleSignOut}
                >
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </header>
      <main className="hf-main">
        {linkSigningIn ? (
          <p className="hf-page-note" role="status">Signing you in…</p>
        ) : !authReady || (signedIn && profile === undefined) ? (
          <p>Loading...</p>
        ) : !signedIn ? (
          <AuthGate initialError={linkError} />
        ) : !profile ? (
          <ProfileForm
            mode="setup"
            email={user.email ?? ''}
            onSaved={(saved) => setProfile(saved)}
          />
        ) : view === 'help' ? (
          <HelpPage />
        ) : view === 'profile' ? (
          <ProfileForm
            mode="edit"
            email={user.email ?? ''}
            initial={profile}
            onSaved={(saved) => setProfile(saved)}
          />
        ) : (
          <HikingEvents
            key={view}
            view={view}
            profile={profile}
            userEmail={user.email ?? ''}
          />
        )}
      </main>
    </>
  )
}

export default App
