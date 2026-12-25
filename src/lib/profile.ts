import { supabase } from './supabase'

export interface Profile {
  id: string
  display_name: string
  home_address: string | null
  home_lat: number | null
  home_lng: number | null
  has_car: boolean
  default_seats: number
  created_at?: string
  updated_at?: string
}

export interface ProfileInput {
  displayName: string
  homeAddress: string | null
  homeLat: number | null
  homeLng: number | null
  hasCar: boolean
  defaultSeats: number
}

export async function getMyProfile(userId?: string): Promise<Profile | null> {
  let uid = userId
  if (!uid) {
    const { data: { session } } = await supabase.auth.getSession()
    uid = session?.user?.id
  }
  if (!uid) return null

  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, home_address, home_lat, home_lng, has_car, default_seats, created_at, updated_at')
    .eq('id', uid)
    .maybeSingle()

  if (error) throw error
  return (data as Profile | null) ?? null
}

export async function saveMyProfile(input: ProfileInput): Promise<Profile> {
  const { data: { session } } = await supabase.auth.getSession()
  const user = session?.user
  if (!user || user.is_anonymous) {
    throw new Error('Please sign in first.')
  }

  const name = input.displayName.trim()
  if (!name) throw new Error('Please enter your name.')

  const seats = Math.min(8, Math.max(1, Math.round(input.defaultSeats || 3)))
  const hasAddress = Boolean(input.homeAddress?.trim() && input.homeLat !== null && input.homeLng !== null)

  const { data, error } = await supabase
    .from('profiles')
    .upsert(
      {
        id: user.id,
        display_name: name,
        home_address: hasAddress ? input.homeAddress!.trim() : null,
        home_lat: hasAddress ? input.homeLat : null,
        home_lng: hasAddress ? input.homeLng : null,
        has_car: input.hasCar,
        default_seats: seats,
      },
      { onConflict: 'id' }
    )
    .select('id, display_name, home_address, home_lat, home_lng, has_car, default_seats, created_at, updated_at')
    .single()

  if (error) throw error
  return data as Profile
}
