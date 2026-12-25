import { useEffect, useState } from 'react'
import CalendarDateInput from './CalendarDateInput'
import { supabase } from '../lib/supabase'
import { searchAddresses, type AddressCandidate } from '../lib/geocode'
import { getActivity, normalizeCustomActivity } from '../lib/activities'
import ActivityPicker from './ActivityPicker'

const START_TIMES: string[] = (() => {
  const out: string[] = []
  for (let m = 5 * 60; m <= 22 * 60; m += 15) {
    out.push(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'))
  }
  return out
})()

// Draft of the New event form, kept for this browser tab so a reload does not lose what was typed.
const DRAFT_KEY = 'hf-new-event-draft'

interface NewEventDraft {
  title?: string
  activity?: string
  customActivity?: string
  date?: string
  time?: string
  place?: string
  candidates?: AddressCandidate[] | null
  pickedId?: string | null
  minimum?: string
}

export function hasNewEventDraft(): boolean {
  try {
    return sessionStorage.getItem(DRAFT_KEY) !== null
  } catch {
    return false
  }
}

export function clearNewEventDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    // storage unavailable
  }
}

function readDraft(): NewEventDraft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    const d = raw ? JSON.parse(raw) : null
    return d && typeof d === 'object' ? (d as NewEventDraft) : {}
  } catch {
    return {}
  }
}

const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback)

export default function NewHikeForm<T extends { id: string }>({
  onCreated,
  onCancel,
}: {
  onCreated: (hike: T) => void
  onCancel: () => void
}) {
  const [draft] = useState(readDraft)
  const [title, setTitle] = useState(() => str(draft.title, ''))
  const [activity, setActivity] = useState(() => str(draft.activity, 'hiking'))
  const [customActivity, setCustomActivity] = useState(() => str(draft.customActivity, ''))
  const isOther = activity === 'other'
  const isHiking = !isOther && getActivity(activity).isHiking
  const placeWord = isHiking ? 'trailhead' : 'place'
  const [date, setDate] = useState(() => str(draft.date, ''))
  const [time, setTime] = useState(() => str(draft.time, '08:00'))
  const [place, setPlace] = useState(() => str(draft.place, ''))
  const [candidates, setCandidates] = useState<AddressCandidate[] | null>(() =>
    Array.isArray(draft.candidates) ? draft.candidates : null,
  )
  const [picked, setPicked] = useState<AddressCandidate | null>(() =>
    Array.isArray(draft.candidates) && draft.pickedId
      ? (draft.candidates.find((c) => c.id === draft.pickedId) ?? null)
      : null,
  )
  const [searching, setSearching] = useState(false)
  const [minimum, setMinimum] = useState(() => str(draft.minimum, '20'))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)


  // Keep the draft up to date while the form is open.
  useEffect(() => {
    const d: NewEventDraft = {
      title, activity, customActivity, date, time, place, candidates,
      pickedId: picked?.id ?? null, minimum,
    }
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    } catch {
      // storage unavailable: the form still works, just without a draft
    }
  }, [title, activity, customActivity, date, time, place, candidates, picked, minimum])

  async function handleFind() {
    setError(null)
    setPicked(null)
    if (!place.trim()) {
      setError(isHiking ? 'Type the trailhead or a place name first.' : 'Type a place name first.')
      return
    }
    setSearching(true)
    try {
      const found = await searchAddresses(place.trim())
      setCandidates(found)
      if (found.length === 1) setPicked(found[0])
      if (found.length === 0) setError("Couldn't find that place. Try adding the town or mountain name.")
    } catch {
      setError('Address search failed. Try again.')
    } finally {
      setSearching(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!title.trim()) return setError('Enter a title.')
    if (isOther && !customActivity.trim()) return setError('Type the activity.')
    const activityType = isOther ? normalizeCustomActivity(customActivity) : activity
    if (!date) return setError('Pick a date.')
    const start = new Date(date + 'T' + time + ':00')
    if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) return setError('Pick a date in the future.')
    if (!picked) return setError('Press Find address and pick the ' + placeWord + '.')
    const min = Number(minimum)
    if (!Number.isInteger(min) || min < 1) return setError('Minimum must be a whole number of at least 1.')
    setSaving(true)
    try {
      const { data, error: rpcError } = await supabase.rpc('create_hike', {
        p_title: title.trim(),
        p_event_date: start.toISOString(),
        p_location: place.trim(),
        p_lat: picked.lat,
        p_lng: picked.lng,
        p_min: min,
        p_activity_type: activityType,
      })
      if (rpcError) throw rpcError
      clearNewEventDraft()
      onCreated(data as T)
    } catch (err) {
      setError((err as { message?: string })?.message || 'Could not create the event.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="hf-card hf-new-hike" onSubmit={handleSubmit}>
      <h3 className="hf-card-title">New event</h3>
      <div className="hf-new-sec">
        <p className="hf-new-sec-title">What &amp; when</p>
        <ActivityPicker
          id="nh-activity"
          activity={activity}
          custom={customActivity}
          onActivityChange={setActivity}
          onCustomChange={setCustomActivity}
        />
        <div className="hf-pay-field">
          <label htmlFor="nh-title">Title</label>
          <input id="nh-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isHiking ? 'e.g. Mount Paiko Loop' : 'e.g. ' + (isOther ? 'Day trip' : getActivity(activity).label + ' day trip')} />
        </div>
        <div className="hf-new-row">
          <div className="hf-pay-field">
            <label htmlFor="nh-date">Date</label>
            <CalendarDateInput id="nh-date" value={date} onChange={setDate} />
          </div>
          <div className="hf-pay-field hf-new-time">
            <label htmlFor="nh-time">Start time</label>
            <select id="nh-time" value={time} onChange={(e) => setTime(e.target.value)}>
              {START_TIMES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <div className="hf-new-sec">
        <p className="hf-new-sec-title">Where &amp; who</p>
        <div className="hf-pay-field">
          <label htmlFor="nh-place">{isHiking ? 'Trailhead' : 'Place'}</label>
          <div className="hf-friend-row">
            <input
              id="nh-place"
              type="text"
              value={place}
              onChange={(e) => {
                setPlace(e.target.value)
                setCandidates(null)
                setPicked(null)
              }}
              placeholder={isHiking ? 'e.g. Goumenissa, Paiko' : 'e.g. Town or meeting place'}
            />
            <button type="button" className="hf-btn-sm" disabled={searching} onClick={handleFind}>
              {searching ? 'Searching...' : 'Find address'}
            </button>
          </div>
        </div>
        {candidates && candidates.length > 0 && (
          <fieldset className="hf-new-hike-cands">
            <legend>{candidates.length === 1 ? 'Found this place. Is it correct?' : 'Which of these is the ' + placeWord + '?'}</legend>
            {candidates.map((c, i) => (
              <label key={i} title={c.displayName}>
                <input type="radio" name="nh-cand" checked={picked === c} onChange={() => setPicked(c)} /> {c.label}
              </label>
            ))}
          </fieldset>
        )}
        <div className="hf-pay-field">
          <label htmlFor="nh-min">Minimum participants</label>
          <div className="hf-stepper">
            <button
              type="button"
              className="hf-stepper-btn"
              aria-label="Decrease minimum participants"
              disabled={!(Number(minimum) > 1)}
              onClick={() => setMinimum(String(Math.max(1, (Number.parseInt(minimum, 10) || 1) - 1)))}
            >
              −
            </button>
            <input id="nh-min" type="text" inputMode="numeric" value={minimum} onChange={(e) => setMinimum(e.target.value)} />
            <button
              type="button"
              className="hf-stepper-btn"
              aria-label="Increase minimum participants"
              onClick={() => setMinimum(String(Math.max(1, (Number.parseInt(minimum, 10) || 0) + 1)))}
            >
              +
            </button>
          </div>
          <span className="hf-new-hike-hint">The event goes ahead once this many join. More are welcome.</span>
        </div>
      </div>
      {error && <p role="alert" className="hf-min-err" style={{ margin: 0 }}>{error}</p>}
      <div className="hf-new-hike-actions">
        <button type="submit" className="hf-btn-sm hf-btn-primary" disabled={saving}>
          {saving ? 'Creating...' : 'Create event'}
        </button>
        <button type="button" className="hf-btn-sm" onClick={() => { clearNewEventDraft(); onCancel() }} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}
