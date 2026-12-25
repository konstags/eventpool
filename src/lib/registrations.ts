import { supabase } from './supabase'

export type RideType = 'driver' | 'passenger' | 'own_way'

export interface RegistrationOptions {
  rideType: RideType
  seatsAvailable: number
  pickupAddress: string | null
  pickupLat: number | null
  pickupLng: number | null
  // Passenger who could still drive if cars are missing (seatsAvailable = their seats).
  backupDriver?: boolean
}

// Reads the saved signed-in account from the browser (no anonymous sign-ins).
async function getCurrentUser() {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  const user = session?.user ?? null
  if (!user || user.is_anonymous || !user.email) return null
  return user
}

// Every ride field is always written, so switching type clears what no longer applies.
// Email is synced from auth.users.email server-side by a trigger.
function buildDetails(options: RegistrationOptions, accountEmail: string) {
  const needsRideDetails = options.rideType !== 'own_way'
  const isBackup = options.rideType === 'passenger' && options.backupDriver === true
  return {
    ride_type: options.rideType,
    seats_available:
      options.rideType === 'driver' || isBackup ? options.seatsAvailable : 0,
    backup_driver: isBackup,
    email: accountEmail.trim().toLowerCase(),
    pickup_address: needsRideDetails ? options.pickupAddress : null,
    pickup_lat: needsRideDetails ? options.pickupLat : null,
    pickup_lng: needsRideDetails ? options.pickupLng : null,
  }
}

export interface MyRegistration {
  ride_type: RideType
  seats_available: number
  backup_driver: boolean
  email: string | null
  pickup_address: string | null
  pickup_lat: number | null
  pickup_lng: number | null
}

// The current participant's active registration for one hike (or null).
export async function getMyRegistration(eventId: string): Promise<MyRegistration | null> {
  const user = await getCurrentUser()
  if (!user) return null
  const { data, error } = await supabase
    .from('hiking_registrations')
    .select('ride_type, seats_available, backup_driver, email, pickup_address, pickup_lat, pickup_lng')
    .eq('event_id', eventId)
    .eq('user_id', user.id)
    .eq('status', 'registered')
    .maybeSingle()
  if (error) throw error
  return (data as MyRegistration | null) ?? null
}

// Saves changed details on an existing registration ("Change my details").
export async function updateMyRegistration(eventId: string, options: RegistrationOptions) {
  const user = await getCurrentUser()
  if (!user || !user.email) throw new Error('Please sign in to change your details.')
  const { data, error } = await supabase
    .from('hiking_registrations')
    .update({ status: 'registered', ...buildDetails(options, user.email) })
    .eq('event_id', eventId)
    .eq('user_id', user.id)
    .select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error('Your registration was not found.')
  return true
}

// "I can't make it": keeps the row but marks it cancelled. Joining again re-activates it.
export async function cancelMyRegistration(eventId: string) {
  const user = await getCurrentUser()
  if (!user) throw new Error('Please sign in first.')
  const { data, error } = await supabase
    .from('hiking_registrations')
    .update({ status: 'cancelled' })
    .eq('event_id', eventId)
    .eq('user_id', user.id)
    .select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error('Your registration was not found.')
  return true
}

export async function registerForHike(
  eventId: string,
  options: RegistrationOptions
) {
  const user = await getCurrentUser()
  if (!user || !user.email) {
    throw new Error('Please sign in to join an event.')
  }

  const details = buildDetails(options, user.email)

  const { error } = await supabase.from('hiking_registrations').upsert(
    {
      event_id: eventId,
      user_id: user.id,
      status: 'registered',
      ...details,
    },
    { onConflict: 'event_id,user_id' }
  )

  if (error?.code === '23505') {
    const { error: updateError } = await supabase
      .from('hiking_registrations')
      .update({ status: 'registered', ...details })
      .eq('event_id', eventId)
      .eq('user_id', user.id)
    if (updateError) throw updateError
  } else if (error) {
    throw error
  }

  return true
}

// Returns the ids of the hikes the current participant has joined.
export async function getMyRegistrations(): Promise<string[]> {
  const user = await getCurrentUser()
  if (!user) return []

  const { data, error } = await supabase
    .from('hiking_registrations')
    .select('event_id')
    .eq('user_id', user.id)
    .eq('status', 'registered')

  if (error) throw error
  return (data ?? []).map((r) => r.event_id as string)
}
