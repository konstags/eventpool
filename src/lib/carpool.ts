import { supabase } from './supabase'

export interface CarpoolSummary {
  event_id: string
  drivers: number
  passengers: number
  cars_used: number
  passengers_matched: number
  unmatched_count: number
  seats_missing: number
  total_seats: number
  spare_seats: number
  fair_cap_per_car: number
  // Plain note for normal "nothing to match" cases (empty hike, no drivers).
  message?: string | null
  group_notes?: string[]
}

export interface CarpoolPickup {
  pickup_order: number
  pickup_address: string | null
  detour_km: number | string | null
  detour_min?: number | null
  opposite_direction?: boolean
  far_pickup_warning?: boolean
  passenger_name?: string | null
  passenger_email?: string | null
}

export interface MyCarpool {
  registered: boolean
  ride_type?: 'driver' | 'passenger' | 'own_way'
  matching_done?: boolean
  seats_available?: number
  pickups?: CarpoolPickup[]
  matched?: boolean
  has_result?: boolean
  unmatched_reason?: 'no_seats' | 'no_car_on_way' | null
  pickup_order?: number | null
  detour_km?: number | string | null
  detour_min?: number | null
  opposite_direction?: boolean
  far_pickup_warning?: boolean
  driver_start_address?: string | null
  driver_name?: string | null
  driver_email?: string | null
}

// Recomputes the carpool assignments for a hike (demo: any signed-in user).
export async function matchCarpools(
  eventId: string
): Promise<CarpoolSummary> {
  const { data, error } = await supabase.rpc('match_carpools', {
    p_event_id: eventId,
  })
  if (error) throw error
  return data as CarpoolSummary
}

// Returns the caller's own car / ride for a hike.
export async function getMyCarpool(eventId: string): Promise<MyCarpool> {
  const { data, error } = await supabase.rpc('get_my_carpool', {
    p_event_id: eventId,
  })
  if (error) throw error
  return data as MyCarpool
}

export function formatKm(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return ''
  const n = Number(value)
  return Number.isFinite(n) ? n.toFixed(1) + ' km' : ''
}

// Organizer view: every car for a hike (demo: any signed-in user).
export async function getEventCarpools(
  eventId: string
): Promise<import('../components/OrganizerView').EventCarpools> {
  const { data, error } = await supabase.rpc('get_event_carpools', {
    p_event_id: eventId,
  })
  if (error) throw error
  return data as import('../components/OrganizerView').EventCarpools
}

export interface EventStats {
  event_id: string
  registered: number
  drivers: number
  own_way: number
  passengers: number
  free_seats: number
  unseated_passengers: number
  min_participants: number
  missing_participants: number
  cars_registered: number
  cars_needed_for_minimum: number
  cars_missing: number
  backup_drivers: number
  backup_seats: number
  // True when rides have been matched for this hike (results exist).
  matching_done: boolean
  // Count of generated test participants currently on this hike.
  test_participants: number
}

// Counts for every hike (works before signing in). Returns a map by event id.
export async function getEventStats(): Promise<Record<string, EventStats>> {
  const { data, error } = await supabase.rpc('get_event_stats')
  if (error) throw error
  const out: Record<string, EventStats> = {}
  for (const row of (data ?? []) as EventStats[]) out[row.event_id] = row
  return out
}

// Turns a Supabase/Postgres error into a short, plain explanation for the user.
export function describeMatchError(error: unknown): string {
  const e = (error ?? {}) as { code?: string; message?: string; status?: number }
  const msg = typeof e.message === 'string' ? e.message : ''
  if (e.code === '42501' || /permission denied/i.test(msg)) {
    if (/anon/i.test(msg)) return 'Join an event first to use matching.'
    return 'You do not have permission to run matching for this event.'
  }
  if (e.code === 'PGRST301' || /JWT|not authenticated|no session/i.test(msg)) {
    return 'Join an event first to use matching.'
  }
  if (/Failed to fetch|NetworkError/i.test(msg)) {
    return 'Could not reach the server. Check your internet connection and try again.'
  }
  if (msg) return 'Matching failed: ' + msg
  return 'Matching failed for an unknown reason. Please try again.'
}

// Cars still needed, shown on the card.
// Below the minimum: enough cars for the minimum group AND for the unseated passengers.
// Minimum reached: the same, but for the people who actually joined.
// An extra car is driven by one unseated passenger and takes 3 more, so ceil(unseated / 4).
export function carsStillNeeded(s: EventStats): number {
  const group = s.registered < s.min_participants ? s.min_participants : s.registered
  return Math.max(
    Math.ceil(group / 4) - s.cars_registered,
    Math.ceil(Math.max(0, s.unseated_passengers) / 4),
    0,
  )
}

// True when more cars would help (drives the "Have a car?" nudge and backup checkbox).
export function carsWanted(s: EventStats | undefined): boolean {
  return !!s && carsStillNeeded(s) > 0
}

// Organizer: change a hike's minimum participants (temporarily open to everyone).
export async function setEventMinParticipants(eventId: string, min: number): Promise<number> {
  const { data, error } = await supabase.rpc('set_event_min_participants', {
    p_event_id: eventId,
    p_min: min,
  })
  if (error) throw error
  return data as number
}

// Email-based "Ride with a friend" links and accepted ride groups.
export interface RideLinkItem {
  id: string
  email: string
  created_at: string
}

export interface GroupMember {
  registration_id: string
  email: string
}

export interface MyRideLinks {
  event_id: string
  my_registration_id: string
  incoming: RideLinkItem[]
  outgoing: RideLinkItem[]
  group: GroupMember[]
}

export async function getMyRideLinks(): Promise<Record<string, MyRideLinks>> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.user) return {}
  const { data, error } = await supabase.rpc('get_my_ride_links')
  if (error) throw error
  const out: Record<string, MyRideLinks> = {}
  for (const row of (data ?? []) as MyRideLinks[]) out[row.event_id] = row
  return out
}

export async function requestRideWithEmail(eventId: string, email: string) {
  const { data, error } = await supabase.rpc('request_ride_with_email', {
    p_event_id: eventId,
    p_email: email,
  })
  if (error) throw error
  return data as { id: string; event_id: string; status: string; message: string }
}

export async function respondRideRequest(linkId: string, accept: boolean) {
  const { data, error } = await supabase.rpc('respond_ride_request', {
    p_link_id: linkId,
    p_accept: accept,
  })
  if (error) throw error
  return data as { id: string; event_id: string; status: string }
}

export async function cancelRideLink(linkId: string) {
  const { data, error } = await supabase.rpc('cancel_ride_link', {
    p_link_id: linkId,
  })
  if (error) throw error
  return data as { id: string; event_id: string; status: string }
}

export async function leaveRideGroup(eventId: string) {
  const { data, error } = await supabase.rpc('leave_ride_group', {
    p_event_id: eventId,
  })
  if (error) throw error
  return data as { event_id: string; left_count: number }
}

export interface AddTestParticipantsResult {
  event_id: string
  added: number
  drivers: number
  passengers: number
  min_participants: number
  test_participants: number
}

export interface RemoveTestParticipantsResult {
  event_id: string
  removed: number
  test_participants: number
}

// Organizer: add generated test participants around Thessaloniki.
export async function addTestParticipants(
  eventId: string,
  count: number,
  cars: number,
  min: number,
): Promise<AddTestParticipantsResult> {
  const { data, error } = await supabase.rpc('add_test_participants', {
    p_event_id: eventId,
    p_count: count,
    p_cars: cars,
    p_min: min,
  })
  if (error) throw error
  return data as AddTestParticipantsResult
}

// Organizer: remove all generated test participants from a hike.
export async function removeTestParticipants(
  eventId: string,
): Promise<RemoveTestParticipantsResult> {
  const { data, error } = await supabase.rpc('remove_test_participants', {
    p_event_id: eventId,
  })
  if (error) throw error
  return data as RemoveTestParticipantsResult
}
