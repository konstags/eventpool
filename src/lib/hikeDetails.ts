import { supabase } from './supabase'
import { formatEuro } from './payments'
import { getActivity } from './activities'

export interface ScheduleItem {
  time: string
  text: string
}

export type SeasonPreset = 'auto' | 'winter' | 'spring' | 'summer' | 'autumn'
export type ResolvedSeason = 'winter' | 'spring' | 'summer' | 'autumn'

export interface HikeDetailsFields {
  activity_type?: string | null
  description: string | null
  difficulty: string
  difficulty_rating?: number | null
  distance_km?: number | null
  elevation_gain_m?: string | null
  hiking_time?: string | null
  hiking_time_includes_breaks?: boolean | null
  is_loop?: boolean | null
  drive_time?: string | null
  /** Place the estimated drive_time is measured from, e.g. Thessaloniki. */
  drive_time_from?: string | null
  meeting_point_label?: string | null
  meeting_point_url?: string | null
  cost_per_person?: number | null
  cost_note?: string | null
  schedule?: ScheduleItem[] | null
  important_note?: string | null
  plan_b?: string | null
  join_by?: string | null
  season_preset?: SeasonPreset | null
  bring_extra?: string[] | null
}

export interface UpdateHikeDetailsInput {
  description: string | null
  difficulty_rating: number | null
  distance_km: number | null
  elevation_gain_m: string | null
  hiking_time: string | null
  hiking_time_includes_breaks: boolean
  is_loop: boolean | null
  drive_time: string | null
  drive_time_from: string | null
  /** New activity type; omit or null to leave it unchanged, empty string = 'hiking'. */
  activity_type?: string | null
  meeting_point_label: string | null
  meeting_point_url: string | null
  cost_per_person: number | null
  cost_note: string | null
  schedule: ScheduleItem[]
  important_note: string | null
  plan_b: string | null
  join_by: string | null
  season_preset: SeasonPreset
  bring_extra: string[]
}

export function formatKeyInfoLine(event: HikeDetailsFields): string {
  const parts: string[] = []
  // Distance, elevation, difficulty and hiking time only make sense for hikes.
  const hiking = getActivity(event.activity_type).isHiking
  if (hiking && event.difficulty_rating != null && event.difficulty_rating >= 1 && event.difficulty_rating <= 5) {
    parts.push(`${event.difficulty_rating}/5`)
  }
  if (hiking && event.distance_km != null && Number.isFinite(Number(event.distance_km))) {
    const km = Number(event.distance_km)
    parts.push(`${Number.isInteger(km) ? km : Number(km.toFixed(1))} km`)
  }
  if (hiking && event.elevation_gain_m && event.elevation_gain_m.trim()) {
    const clean = event.elevation_gain_m
      .trim()
      .replace(/^[↑+]+\s*/, '')
      .replace(/\s*m$/i, '')
    if (clean) parts.push(`↑${clean} m`)
  }
  if (hiking && event.hiking_time && event.hiking_time.trim()) {
    parts.push(formatDurationShort(event.hiking_time))
  }
  if (event.cost_per_person != null && Number.isFinite(Number(event.cost_per_person))) {
    const cost = Number(event.cost_per_person)
    parts.push(cost === 0 ? 'transport extra' : formatEuro(cost) + ' + transport')
  }
  return parts.join(' · ')
}

function todayLocalYmd(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isRegistrationClosed(joinBy?: string | null): boolean {
  if (!joinBy) return false
  const ymd = joinBy.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false
  return todayLocalYmd() > ymd
}

export function isJoinByUpcoming(joinBy?: string | null): boolean {
  if (!joinBy) return false
  const ymd = joinBy.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false
  return todayLocalYmd() <= ymd
}

export function formatShortDate(isoDate: string): string {
  const ymd = isoDate.slice(0, 10)
  const parts = ymd.split('-').map(Number)
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) return isoDate
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function resolveSeason(
  preset: SeasonPreset | null | undefined,
  eventDateIso: string,
): ResolvedSeason {
  if (preset && preset !== 'auto') return preset
  const d = new Date(eventDateIso)
  const m = Number.isNaN(d.getTime()) ? new Date().getMonth() : d.getMonth()
  if (m === 11 || m === 0 || m === 1) return 'winter'
  if (m >= 2 && m <= 4) return 'spring'
  if (m >= 5 && m <= 7) return 'summer'
  return 'autumn'
}

export function hasExpandableDetails(event: HikeDetailsFields): boolean {
  const hiking = getActivity(event.activity_type).isHiking
  return Boolean(
    (event.description && event.description.trim()) ||
      (event.meeting_point_label && event.meeting_point_label.trim()) ||
      (event.meeting_point_url && event.meeting_point_url.trim()) ||
      (hiking && event.is_loop != null) ||
      (hiking && Boolean(event.hiking_time && event.hiking_time.trim())) ||
      (event.drive_time && event.drive_time.trim()) ||
      event.cost_per_person != null ||
      (event.cost_note && event.cost_note.trim()) ||
      (Array.isArray(event.schedule) && event.schedule.length > 0) ||
      (event.important_note && event.important_note.trim()) ||
      (event.plan_b && event.plan_b.trim()),
  )
}

export async function updateHikeDetails<T>(
  eventId: string,
  input: UpdateHikeDetailsInput,
): Promise<T> {
  const cleanSchedule = input.schedule
    .map((row) => ({ time: row.time.trim(), text: row.text.trim() }))
    .filter((row) => row.time || row.text)
  const cleanBring = input.bring_extra.map((x) => x.trim()).filter(Boolean)

  const { data, error } = await supabase.rpc('update_hike_details', {
    p_event_id: eventId,
    p_description: input.description,
    p_difficulty_rating: input.difficulty_rating,
    p_distance_km: input.distance_km,
    p_elevation_gain_m: input.elevation_gain_m,
    p_hiking_time: input.hiking_time,
    p_is_loop: input.is_loop,
    p_drive_time: input.drive_time,
    p_drive_time_from: input.drive_time_from,
    ...(input.activity_type !== undefined ? { p_activity_type: input.activity_type } : {}),
    p_meeting_point_label: input.meeting_point_label,
    p_meeting_point_url: input.meeting_point_url,
    p_cost_per_person: input.cost_per_person,
    p_cost_note: input.cost_note,
    p_schedule: cleanSchedule,
    p_important_note: input.important_note,
    p_plan_b: input.plan_b,
    p_join_by: input.join_by || null,
    p_season_preset: input.season_preset || 'auto',
    p_bring_extra: cleanBring,
    p_hiking_time_includes_breaks: input.hiking_time_includes_breaks,
  })
  if (error) throw error
  return data as T
}

/** Parse a drive time into minutes. Accepts "90", "1:30", "1h30", "1.5 h", "~2 h", "90 min", "1 h 30 min from X". */
export function parseDurationMinutes(value: string | null | undefined): number | null {
  if (value == null) return null
  const s = String(value).toLowerCase().replace(',', '.').trim()
  if (!s) return null
  if (/^\d+$/.test(s)) return Number(s)
  let m = /(\d+):(\d{1,2})/.exec(s)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  m = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours|ώρ\S*)\s*(?:(\d+)\s*(?:m|min|mins|minutes|λ\S*)?)?/.exec(s)
  if (m) return Math.round(Number(m[1]) * 60) + (m[2] ? Number(m[2]) : 0)
  m = /(\d+)\s*(?:m|min|mins|minutes|λ)/.exec(s)
  if (m) return Number(m[1])
  return null
}

/** Friendly duration: "45 min", "1 h", "1 h 30 min". */
export function formatDuration(minutes: number | null): string {
  if (minutes == null || minutes <= 0) return ''
  const h = Math.floor(minutes / 60)
  const min = minutes % 60
  if (!h) return min + ' min'
  return min ? h + ' h ' + min + ' min' : h + ' h'
}

/** Drive time with its starting place: "35 min from Thessaloniki", or just "35 min" when no place is set. */
export function formatDriveTimeFrom(event: { drive_time?: string | null; drive_time_from?: string | null }): string {
  const t = formatDriveTime(event.drive_time)
  const from = (event.drive_time_from ?? '').trim()
  return t && from ? t + ' from ' + from : t
}

/** Display text for a stored drive time; falls back to the raw text if it can't be parsed. */
export function formatDriveTime(value: string | null | undefined): string {
  const mins = parseDurationMinutes(value)
  return mins != null ? formatDuration(mins) : (value ?? '').trim()
}

/** Compact duration for the card line: "~3 h", "~5 h 30", "~45 min". */
export function formatDurationShort(value: string | null | undefined): string {
  const mins = parseDurationMinutes(value)
  if (mins == null || mins <= 0) return (value ?? '').trim()
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (!h) return '~' + m + ' min'
  return '~' + h + ' h' + (m ? ' ' + String(m).padStart(2, '0') : '')
}

/** Details panel text: "5 h 30 min (breaks included)". */
export function formatHikingTime(value: string | null | undefined, breaks?: boolean | null): string {
  const base = formatDriveTime(value)
  return base && breaks ? base + ' (breaks included)' : base
}
