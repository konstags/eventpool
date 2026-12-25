import { useState } from 'react'
import { searchAddresses, type AddressCandidate } from '../lib/geocode'
import { saveMyProfile, type Profile } from '../lib/profile'

export default function ProfileForm({
  mode,
  email,
  initial,
  onSaved,
}: {
  mode: 'setup' | 'edit'
  email: string
  initial?: Profile | null
  onSaved: (profile: Profile) => void
}) {
  const [displayName, setDisplayName] = useState(initial?.display_name ?? '')
  const [homeAddress, setHomeAddress] = useState(initial?.home_address ?? '')
  const [candidates, setCandidates] = useState<AddressCandidate[] | null>(
    initial?.home_address && initial.home_lat !== null && initial.home_lng !== null
      ? [
          {
            id: 'saved',
            lat: initial.home_lat,
            lng: initial.home_lng,
            label: initial.home_address + ' (saved location)',
            displayName: initial.home_address,
          },
        ]
      : null
  )
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    initial?.home_address && initial.home_lat !== null && initial.home_lng !== null ? 'saved' : null
  )
  const [searching, setSearching] = useState(false)
  const [hasCar, setHasCar] = useState(initial?.has_car ?? false)
  const [defaultSeats, setDefaultSeats] = useState(initial?.default_seats ?? 3)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)

  function clearCandidates() {
    setCandidates(null)
    setSelectedCandidateId(null)
  }

  async function handleFindAddress() {
    const trimmed = homeAddress.trim()
    setError(null)
    clearCandidates()
    if (!trimmed) {
      setError('Enter an address first, or leave it blank.')
      return
    }
    setSearching(true)
    try {
      const found = await searchAddresses(trimmed)
      setCandidates(found)
      if (found.length === 0) {
        setError(
          'We couldn\'t find "' + trimmed + '" on the map. Try street and number, then town, e.g. "Tsimiski 45, Thessaloniki".'
        )
      } else if (found.length === 1) {
        setSelectedCandidateId(found[0].id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Address lookup failed')
    } finally {
      setSearching(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSavedMsg(null)

    const trimmedName = displayName.trim()
    if (!trimmedName) {
      setError('Please enter your name.')
      return
    }

    const trimmedAddr = homeAddress.trim()
    const picked = trimmedAddr
      ? (candidates ?? []).find((c) => c.id === selectedCandidateId) ?? null
      : null

    if (trimmedAddr && !picked) {
      setError('Press "Find address" and pick a match, or clear the address to skip it.')
      return
    }

    setSaving(true)
    try {
      const saved = await saveMyProfile({
        displayName: trimmedName,
        homeAddress: trimmedAddr || null,
        homeLat: picked ? picked.lat : null,
        homeLng: picked ? picked.lng : null,
        hasCar,
        defaultSeats,
      })
      onSaved(saved)
      if (mode === 'edit') {
        setSavedMsg('Profile saved.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="hf-card hf-auth-card" aria-labelledby="hf-profile-title">
      <h1 id="hf-profile-title" className="hf-page-title" style={{ marginTop: 0 }}>
        {mode === 'setup' ? 'Welcome! Set up your profile' : 'My profile'}
      </h1>
      <p className="hf-page-note">
        {mode === 'setup'
          ? 'Only your name is required. Adding your home area and car prefills the form when you join an event.'
          : 'Signed in as ' + email + '. These details prefill the form when you join an event.'}
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <div className="hf-field">
          <label className="hf-auth-label" htmlFor="hf-prof-name">
            Your name
          </label>
          <input
            id="hf-prof-name"
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Maria Kostopoulou"
            className="hf-input"
          />
        </div>

        <div className="hf-field">
          <label className="hf-auth-label" htmlFor="hf-prof-addr">
            Home address (optional — for ride pickups or starting point)
          </label>
          <input
            id="hf-prof-addr"
            type="text"
            value={homeAddress}
            onChange={(e) => {
              setHomeAddress(e.target.value)
              clearCandidates()
              setError(null)
            }}
            placeholder="Street and number, town"
            className="hf-input"
          />
          <div style={{ marginTop: '6px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="hf-btn hf-btn-ghost"
              disabled={searching || saving}
              onClick={handleFindAddress}
            >
              {searching ? 'Searching...' : 'Find address'}
            </button>
            {homeAddress && (
              <button
                type="button"
                className="hf-link-btn"
                disabled={saving}
                onClick={() => {
                  setHomeAddress('')
                  clearCandidates()
                }}
              >
                Clear address
              </button>
            )}
          </div>
          {candidates && candidates.length > 0 && (
            <div className="hf-candidates">
              {candidates.map((c) => (
                <label key={c.id} className="hf-candidate-opt">
                  <input
                    type="radio"
                    name="profile-addr-candidate"
                    checked={selectedCandidateId === c.id}
                    onChange={() => setSelectedCandidateId(c.id)}
                  />{' '}
                  {c.label}
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="hf-field">
          <label style={{ fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={hasCar}
              onChange={(e) => setHasCar(e.target.checked)}
            />{' '}
            I have a car (default to offering a ride)
          </label>
          {hasCar && (
            <div style={{ marginTop: '8px' }}>
              <label htmlFor="hf-prof-seats">
                Default free seats (1–8):{' '}
                <input
                  id="hf-prof-seats"
                  type="number"
                  min={1}
                  max={8}
                  value={defaultSeats}
                  onChange={(e) =>
                    setDefaultSeats(Math.min(8, Math.max(1, Number(e.target.value) || 1)))
                  }
                  style={{ width: '64px', padding: '4px 6px', borderRadius: '6px', border: '1px solid #d1d5db' }}
                />
              </label>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="hf-min-err" style={{ margin: '8px 0' }}>
            {error}
          </p>
        )}
        {savedMsg && (
          <p role="status" className="hf-min-ok" style={{ margin: '8px 0', fontWeight: 600 }}>
            {savedMsg}
          </p>
        )}

        <div className="hf-auth-actions">
          <button type="submit" className="hf-btn hf-btn-primary" disabled={saving}>
            {saving ? 'Saving...' : mode === 'setup' ? 'Save and continue' : 'Save changes'}
          </button>
        </div>
      </form>
    </section>
  )
}
