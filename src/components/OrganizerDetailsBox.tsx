import { useEffect, useState } from 'react'
import DurationInput from './DurationInput'
import { parseDurationMinutes } from '../lib/hikeDetails'
import CalendarDateInput from './CalendarDateInput'
import Collapsible from './Collapsible'
import { getActivity } from '../lib/activities'
import ActivityPicker, { activityToPicker, pickerToActivity } from './ActivityPicker'
import {
  updateHikeDetails,
  formatDriveTime,
  formatDurationShort,
  type HikeDetailsFields,
  type ScheduleItem,
  type SeasonPreset,
} from '../lib/hikeDetails'

interface OrganizerDetailsEvent extends HikeDetailsFields {
  id: string
  title: string
  event_date?: string | null
}

interface OrganizerDetailsBoxProps<T extends OrganizerDetailsEvent> {
  event: T
  onSaved: (updated: T) => void
  autoOpen?: boolean
}

const DEFAULT_COST_NOTE = 'Fuel and tolls shared within each car'

const TEMPLATE_TEXTS = [
  'Departure from ',
  'Start of the hike',
  'End of the hike',
  'Arrival back in ',
]
const templateRows = (): ScheduleItem[] => TEMPLATE_TEXTS.map((text) => ({ time: '', text }))
const GENERIC_TEMPLATE_TEXTS = [
  'Departure from ',
  'Start of the activity',
  'End of the activity',
  'Arrival back in ',
]
// Compared trimmed: the 'Departure from ' / 'Arrival back in ' templates end with a space.
const ALL_TEMPLATE_TEXTS = [...TEMPLATE_TEXTS, ...GENERIC_TEMPLATE_TEXTS].map((t) => t.trim())

const TIME_OPTIONS: string[] = (() => {
  const out: string[] = []
  for (let m = 5 * 60; m <= 22 * 60; m += 15) {
    out.push('~' + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'))
  }
  return out
})()

function initialSchedule(src: ScheduleItem[] | null | undefined, hiking = true): ScheduleItem[] {
  const rows = Array.isArray(src) ? src.map((r) => ({ time: r.time ?? '', text: r.text ?? '' })) : []
  if (rows.length > 0) return rows
  return hiking ? templateRows() : GENERIC_TEMPLATE_TEXTS.map((text) => ({ time: '', text }))
}

/** Local calendar day (yyyy-mm-dd) of an event timestamp. */
function localDay(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return undefined
  const pad = (n: number) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

export default function OrganizerDetailsBox<T extends OrganizerDetailsEvent>({
  event,
  onSaved,
  autoOpen = false,
}: OrganizerDetailsBoxProps<T>) {
  const eventDay = localDay(event.event_date)
  const savedActivity = (event as { activity_type?: string | null }).activity_type
  const [activityChoice, setActivityChoice] = useState(() => activityToPicker(savedActivity))
  // Hiking-only fields follow the activity currently chosen in the picker, before saving.
  const chosenActivity = pickerToActivity(activityChoice.activity, activityChoice.custom)
  const isHiking = getActivity(activityChoice.activity === 'other' && !activityChoice.custom.trim() ? 'other-pending' : chosenActivity).isHiking
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(
    autoOpen ? { schedule: true } : {},
  )
  const toggle = (key: string) => setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }))
  const anyOpen = Object.values(openSections).some(Boolean)
  const savedInfo = getActivity(savedActivity)
  const savedActivityValue = savedInfo.isCustom ? savedInfo.label : savedInfo.key
  const activityChanged =
    activityChoice.activity === 'other' && !activityChoice.custom.trim()
      ? true
      : chosenActivity !== savedActivityValue
  const [description, setDescription] = useState(event.description ?? '')
  const [difficultyRating, setDifficultyRating] = useState(
    event.difficulty_rating != null ? String(event.difficulty_rating) : '',
  )
  const [distanceKm, setDistanceKm] = useState(
    event.distance_km != null ? String(event.distance_km) : '',
  )
  const [elevationGain, setElevationGain] = useState(event.elevation_gain_m ?? '')
  const [hikingTime, setHikingTime] = useState(normDrive(event.hiking_time))
  const [hikingBreaks, setHikingBreaks] = useState(Boolean(event.hiking_time_includes_breaks))
  const [routeType, setRouteType] = useState<'unknown' | 'loop' | 'oneway'>(
    event.is_loop === true ? 'loop' : event.is_loop === false ? 'oneway' : 'unknown',
  )
  const [driveTime, setDriveTime] = useState(normDrive(event.drive_time))
  const [driveFrom, setDriveFrom] = useState(event.drive_time_from ?? '')
  const [meetingLabel, setMeetingLabel] = useState(event.meeting_point_label ?? '')
  const [meetingUrl, setMeetingUrl] = useState(event.meeting_point_url ?? '')
  const [costPerPerson, setCostPerPerson] = useState(
    event.cost_per_person != null ? String(event.cost_per_person) : '',
  )
  const [costNote, setCostNote] = useState(event.cost_note?.trim() || DEFAULT_COST_NOTE)
  const [joinBy, setJoinBy] = useState(event.join_by ? event.join_by.slice(0, 10) : '')
  const [seasonPreset, setSeasonPreset] = useState<SeasonPreset>(event.season_preset ?? 'auto')
  const [schedule, setSchedule] = useState<ScheduleItem[]>(() => initialSchedule(event.schedule, isHiking))
  const [importantNote, setImportantNote] = useState(event.important_note ?? '')
  const [planB, setPlanB] = useState(event.plan_b ?? '')
  const [bringExtra, setBringExtra] = useState<string[]>(
    Array.isArray(event.bring_extra) ? [...event.bring_extra] : [],
  )
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    setDescription(event.description ?? '')
    setDifficultyRating(event.difficulty_rating != null ? String(event.difficulty_rating) : '')
    setDistanceKm(event.distance_km != null ? String(event.distance_km) : '')
    setElevationGain(event.elevation_gain_m ?? '')
    setHikingTime(normDrive(event.hiking_time))
    setHikingBreaks(Boolean(event.hiking_time_includes_breaks))
    setRouteType(event.is_loop === true ? 'loop' : event.is_loop === false ? 'oneway' : 'unknown')
    setDriveTime(normDrive(event.drive_time))
    setDriveFrom(event.drive_time_from ?? '')
    setMeetingLabel(event.meeting_point_label ?? '')
    setMeetingUrl(event.meeting_point_url ?? '')
    setCostPerPerson(event.cost_per_person != null ? String(event.cost_per_person) : '')
    setCostNote(event.cost_note?.trim() || DEFAULT_COST_NOTE)
    setJoinBy(event.join_by ? event.join_by.slice(0, 10) : '')
    setSeasonPreset(event.season_preset ?? 'auto')
    setSchedule(initialSchedule(event.schedule, isHiking))
    setImportantNote(event.important_note ?? '')
    setPlanB(event.plan_b ?? '')
    setBringExtra(Array.isArray(event.bring_extra) ? [...event.bring_extra] : [])
    setActivityChoice(activityToPicker((event as { activity_type?: string | null }).activity_type))
  }, [event])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setNote(null)
    if (activityChoice.activity === 'other' && !activityChoice.custom.trim()) {
      setNote({ ok: false, text: 'Type the activity.' })
      return
    }

    const parsedDiff = difficultyRating ? Number(difficultyRating) : null
    if (parsedDiff !== null && (!Number.isInteger(parsedDiff) || parsedDiff < 1 || parsedDiff > 5)) {
      setNote({ ok: false, text: 'Difficulty must be between 1 and 5.' })
      return
    }
    const parsedDist = distanceKm.trim() ? Number(distanceKm.replace(',', '.')) : null
    if (parsedDist !== null && (!Number.isFinite(parsedDist) || parsedDist < 0)) {
      setNote({ ok: false, text: 'Enter a valid distance in km.' })
      return
    }
    const parsedCost = costPerPerson.trim() ? Number(costPerPerson.replace(',', '.')) : null
    if (parsedCost !== null && (!Number.isFinite(parsedCost) || parsedCost < 0)) {
      setNote({ ok: false, text: 'Enter a valid cost per person.' })
      return
    }
    const trimmedUrl = meetingUrl.trim()
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setNote({ ok: false, text: 'Meeting point link must start with http:// or https://.' })
      return
    }

    const rowsToSave = schedule
      .map((r) => ({ time: r.time.trim(), text: r.text.trim() }))
      .filter((r) => r.time || (r.text && !ALL_TEMPLATE_TEXTS.includes(r.text)))
    if (rowsToSave.some((r) => !r.time)) {
      setNote({ ok: false, text: 'Pick a time for each row.' })
      return
    }

    setSaving(true)
    try {
      const updated = await updateHikeDetails<T>(event.id, {
        description: description.trim() || null,
        difficulty_rating: parsedDiff,
        distance_km: parsedDist,
        elevation_gain_m: elevationGain.trim() || null,
        hiking_time: hikingTime.trim() || null,
        hiking_time_includes_breaks: Boolean(hikingTime.trim()) && hikingBreaks,
        is_loop: routeType === 'loop' ? true : routeType === 'oneway' ? false : null,
        drive_time: driveTime.trim() || null,
        drive_time_from: driveFrom.trim() || null,
        meeting_point_label: meetingLabel.trim() || null,
        meeting_point_url: trimmedUrl || null,
        cost_per_person: parsedCost,
        cost_note: costNote.trim() || null,
        schedule: rowsToSave,
        important_note: importantNote.trim() || null,
        plan_b: planB.trim() || null,
        join_by: joinBy || null,
        season_preset: seasonPreset,
        bring_extra: bringExtra,
        activity_type: chosenActivity,
      })
      onSaved(updated)
      setNote({ ok: true, text: isHiking ? 'Hike details saved.' : 'Event details saved.' })
    } catch (err) {
      const msg = (err as { message?: string })?.message
      setNote({ ok: false, text: msg || (isHiking ? 'Could not save hike details.' : 'Could not save event details.') })
    } finally {
      setSaving(false)
    }
  }


  const join = (parts: (string | null | false | undefined)[], empty: string) =>
    parts.filter(Boolean).join(' · ') || empty
  const routeSummary = isHiking ? join(
    [
      distanceKm.trim() && distanceKm.trim() + ' km',
      elevationGain.trim() && '↑' + elevationGain.trim().replace(/\s*m$/i, '') + ' m',
      hikingTime && formatDurationShort(hikingTime),
      difficultyRating && difficultyRating + '/5',
    ],
    'Not set yet',
  ) : (description.trim() ? 'Description added' : 'Optional')
  const meetSummary = join([meetingLabel.trim(), driveTime && formatDriveTime(driveTime) + (driveFrom.trim() ? ' from ' + driveFrom.trim() : ' drive')], 'Not set yet')
  const fee = costPerPerson.trim() ? Number(costPerPerson.replace(',', '.')) : null
  const costSummary =
    fee != null && Number.isFinite(fee)
      ? (fee === 0 ? 'No event fee' : '€' + fee + ' event fee') + ' + transport'
      : 'Not set yet'
  const timesSet = schedule.filter((r) => r.time.trim()).length
  const scheduleSummary = timesSet ? timesSet + (timesSet === 1 ? ' time set' : ' times set') : 'Not set yet'
  const savedJoinBy = event.join_by ? event.join_by.slice(0, 10) : ''
  const joinByChanged = joinBy !== savedJoinBy
  const extras = bringExtra.filter((x) => x.trim()).length
  const notesSummary = join(
    [
      importantNote.trim() && 'Important note',
      planB.trim() && 'Plan B',
      extras > 0 && extras + (extras === 1 ? ' extra item' : ' extra items'),
    ],
    'Optional',
  )

  return (
    <div className="hf-org-details">
      <p className="hf-coll-group">{isHiking ? 'Hike details' : 'Event details'}</p>
      <form onSubmit={handleSave} className="hf-org-details-form hf-coll-stack">
        <div className="hf-pay-grid hf-pay-grid-top hf-org-joinby">
          <div className="hf-pay-field hf-pay-field-md">
            <label htmlFor={'det-joinby-' + event.id}>Join by</label>
            <CalendarDateInput
              id={'det-joinby-' + event.id}
              value={joinBy}
              onChange={setJoinBy}
              clearable
              allowPast
              maxDate={eventDay}
            />
            <span className="hf-new-hike-hint">Registration closes after this date.</span>
          </div>
        </div>
        <ActivityPicker
          id={'det-activity-' + event.id}
          activity={activityChoice.activity}
          custom={activityChoice.custom}
          onActivityChange={(v) => setActivityChoice((prev) => ({ ...prev, activity: v }))}
          onCustomChange={(v) => setActivityChoice((prev) => ({ ...prev, custom: v }))}
          autoFocusCustom={false}
          className="hf-pay-field hf-org-activity"
        />
        <Collapsible title={isHiking ? 'Route' : 'About'} summary={routeSummary} open={!!openSections.route} onToggle={() => toggle('route')}>
              <div className="hf-pay-field">
                <label htmlFor={'det-desc-' + event.id}>Short description</label>
                <textarea
                  id={'det-desc-' + event.id}
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isHiking ? 'A brief overview of the hike, scenery, and highlights' : 'A brief overview of the event and highlights'}
                />
              </div>
              {isHiking && (<>
              <div className="hf-pay-grid hf-pay-grid-top">
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-diff-' + event.id}>Difficulty (1–5)</label>
                  <select
                    id={'det-diff-' + event.id}
                    value={difficultyRating}
                    onChange={(e) => setDifficultyRating(e.target.value)}
                  >
                    <option value="">Not set</option>
                    <option value="1">1/5 — Easy</option>
                    <option value="2">2/5 — Easy to Moderate</option>
                    <option value="3">3/5 — Moderate</option>
                    <option value="4">4/5 — Challenging</option>
                    <option value="5">5/5 — Hard</option>
                  </select>
                </div>
                <div className="hf-pay-field hf-pay-field-sm">
                  <label htmlFor={'det-dist-' + event.id}>Distance (km)</label>
                  <input
                    id={'det-dist-' + event.id}
                    type="number"
                    min="0"
                    step="0.1"
                    value={distanceKm}
                    onChange={(e) => setDistanceKm(e.target.value)}
                    placeholder="7"
                  />
                </div>
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-elev-' + event.id}>Elevation gain (m)</label>
                  <input
                    id={'det-elev-' + event.id}
                    type="text"
                    value={elevationGain}
                    onChange={(e) => setElevationGain(e.target.value)}
                    placeholder="350-450"
                  />
                </div>
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-time-' + event.id}>Hiking time</label>
                  <DurationInput
                    id={'det-time-' + event.id}
                    value={hikingTime}
                    onChange={setHikingTime}
                    maxHours={12}
                  />
                  <label className="hf-check-inline">
                    <input
                      type="checkbox"
                      checked={hikingBreaks}
                      onChange={(e) => setHikingBreaks(e.target.checked)}
                      disabled={!hikingTime}
                    />
                    Breaks included
                  </label>
                </div>
              </div>
          <div className="hf-pay-grid">
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-route-' + event.id}>Route type</label>
                  <select
                    id={'det-route-' + event.id}
                    value={routeType}
                    onChange={(e) => setRouteType(e.target.value as 'unknown' | 'loop' | 'oneway')}
                  >
                    <option value="unknown">Not specified</option>
                    <option value="loop">Circular route (loop)</option>
                    <option value="oneway">One-way / out-and-back</option>
                  </select>
                </div>
          </div>
              </>)}
        </Collapsible>

        <Collapsible title="Group meeting point & drive" summary={meetSummary} open={!!openSections.meet} onToggle={() => toggle('meet')}>
              <div className="hf-pay-grid hf-pay-grid-top">
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-mp-' + event.id}>Meeting point</label>
                  <input
                    id={'det-mp-' + event.id}
                    type="text"
                    value={meetingLabel}
                    onChange={(e) => setMeetingLabel(e.target.value)}
                    placeholder="Chapel of Agios Konstantinos, Vrontou"
                  />
                  <span className="hf-new-hike-hint">Where the whole group meets, e.g. the trailhead or parking.</span>
                </div>
                <div className="hf-pay-field hf-pay-field-lg">
                  <label htmlFor={'det-mp-url-' + event.id}>Meeting point map link</label>
                  <input
                    id={'det-mp-url-' + event.id}
                    type="url"
                    value={meetingUrl}
                    onChange={(e) => setMeetingUrl(e.target.value)}
                    placeholder="https://maps.google.com/..."
                  />
                </div>
              </div>
          <div className="hf-pay-grid hf-pay-grid-top">
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-drive-' + event.id}>Drive time</label>
                  <DurationInput
                    id={'det-drive-' + event.id}
                    value={driveTime}
                    onChange={setDriveTime}
                  />
                </div>
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-drive-from-' + event.id}>From</label>
                  <input
                    id={'det-drive-from-' + event.id}
                    type="text"
                    maxLength={60}
                    value={driveFrom}
                    onChange={(e) => setDriveFrom(e.target.value)}
                    placeholder="Thessaloniki"
                  />
                  <span className="hf-new-hike-hint">Where the drive time is measured from.</span>
                </div>
          </div>
        </Collapsible>

        <Collapsible title="Costs" summary={costSummary} open={!!openSections.costs} onToggle={() => toggle('costs')}>
              <div className="hf-pay-grid">
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-cost-' + event.id}>Event fee (€ per person)</label>
                  <input
                    id={'det-cost-' + event.id}
                    type="number"
                    min="0"
                    step="0.5"
                    value={costPerPerson}
                    onChange={(e) => setCostPerPerson(e.target.value)}
                    placeholder="15"
                  />
                  <span className="hf-new-hike-hint">Paid to the organizer. Doesn't include transport.</span>
                </div>
                <div className="hf-pay-field hf-pay-field-lg">
                  <label htmlFor={'det-cost-note-' + event.id}>Transport cost</label>
                  <input
                    id={'det-cost-note-' + event.id}
                    type="text"
                    value={costNote}
                    onChange={(e) => setCostNote(e.target.value)}
                    placeholder={DEFAULT_COST_NOTE}
                  />
                </div>
              </div>
        </Collapsible>

        <Collapsible title="Schedule" summary={scheduleSummary} open={!!openSections.schedule} onToggle={() => toggle('schedule')}>
              <div className="hf-org-sublist">
                <div className="hf-org-sublist-head">
                  <span>Indicative schedule</span>
                  <span className="hf-org-sublist-actions">
                    <button
                      type="button"
                      className="hf-link-btn"
                      onClick={() => {
                        const hasContent = schedule.some((r) => r.time || (r.text && !ALL_TEMPLATE_TEXTS.includes(r.text)))
                        if (hasContent && !window.confirm('Replace the current schedule with the template rows?')) return
                        setSchedule(initialSchedule([], isHiking))
                      }}
                    >
                      Reset to template
                    </button>
                    <button
                      type="button"
                      className="hf-btn-sm"
                      onClick={() => setSchedule((prev) => [...prev, { time: '', text: '' }])}
                    >
                      + Add row
                    </button>
                  </span>
                </div>
                <div className="hf-org-sched-cols" aria-hidden="true">
                  <span className="hf-org-sched-time-col">Time</span>
                  <span>Activity</span>
                </div>
                {schedule.map((row, idx) => (
                  <div key={idx} className="hf-org-sched-row">
                    <select
                      className="hf-org-sched-time"
                      value={row.time}
                      onChange={(e) =>
                        setSchedule((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, time: e.target.value } : r)),
                        )
                      }
                      aria-label={'Schedule time ' + (idx + 1)}
                    >
                      <option value="">Time</option>
                      {row.time && !TIME_OPTIONS.includes(row.time) && (
                        <option value={row.time}>{row.time}</option>
                      )}
                      {TIME_OPTIONS.map((t) => (
                        <option key={t} value={t}>{t.slice(1)}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="hf-org-sched-text"
                      value={row.text}
                      onChange={(e) =>
                        setSchedule((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, text: e.target.value } : r)),
                        )
                      }
                      placeholder="Departure from Thessaloniki"
                      aria-label={'Schedule activity ' + (idx + 1)}
                    />
                    <button
                      type="button"
                      className="hf-btn-sm"
                      onClick={() => setSchedule((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={'Remove schedule row ' + (idx + 1)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
        </Collapsible>

        <Collapsible title="Notes & what to bring" summary={notesSummary} open={!!openSections.notes} onToggle={() => toggle('notes')}>
              <div className="hf-pay-grid">
                <div className="hf-pay-field hf-pay-field-md">
                  <label htmlFor={'det-season-' + event.id}>What to bring season</label>
                  <select
                    id={'det-season-' + event.id}
                    value={seasonPreset}
                    onChange={(e) => setSeasonPreset(e.target.value as SeasonPreset)}
                  >
                    <option value="auto">Auto (from event date)</option>
                    <option value="winter">Winter</option>
                    <option value="spring">Spring</option>
                    <option value="summer">Summer</option>
                    <option value="autumn">Autumn</option>
                  </select>
                </div>
              </div>
              <div className="hf-pay-field">
                <label htmlFor={'det-imp-' + event.id}>Important note (optional)</label>
                <textarea
                  id={'det-imp-' + event.id}
                  rows={2}
                  value={importantNote}
                  onChange={(e) => setImportantNote(e.target.value)}
                  placeholder="e.g. Refuge is closed — bring enough water and snacks"
                />
              </div>
    
              <div className="hf-pay-field">
                <label htmlFor={'det-planb-' + event.id}>Plan B / alternative route (optional)</label>
                <textarea
                  id={'det-planb-' + event.id}
                  rows={2}
                  value={planB}
                  onChange={(e) => setPlanB(e.target.value)}
                  placeholder="e.g. If snow conditions are poor, we take the lower forest trail"
                />
              </div>
              <div className="hf-org-sublist">
                <div className="hf-org-sublist-head">
                  <span>Extra items to bring (from organizer)</span>
                  <button
                    type="button"
                    className="hf-btn-sm"
                    onClick={() => setBringExtra((prev) => [...prev, ''])}
                  >
                    + Add item
                  </button>
                </div>
                {bringExtra.map((item, idx) => (
                  <div key={idx} className="hf-org-sched-row">
                    <input
                      type="text"
                      className="hf-org-sched-text"
                      value={item}
                      onChange={(e) =>
                        setBringExtra((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      placeholder="e.g. Packed lunch (refuge is closed)"
                      aria-label={'Extra item ' + (idx + 1)}
                    />
                    <button
                      type="button"
                      className="hf-btn-sm"
                      onClick={() => setBringExtra((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={'Remove extra item ' + (idx + 1)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
        </Collapsible>

        {(anyOpen || activityChanged || joinByChanged) && (
          <div className="hf-pay-actions">
            <button type="submit" className="hf-btn-sm hf-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save details'}
            </button>
          </div>
        )}
        {note && (
          <p
            role="status"
            className={note.ok ? 'hf-min-ok' : 'hf-min-err'}
            style={{ margin: '6px 0 0', fontSize: '0.88em' }}
          >
            {note.text}
          </p>
        )}
      </form>
    </div>
  )
}

function normDrive(v: string | null | undefined): string {
  const m = parseDurationMinutes(v)
  return m != null && m > 0 ? String(m) : ''
}
