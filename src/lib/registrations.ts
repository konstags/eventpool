import { supabase } from './supabase'

export async function registerForHike(eventId: string) {
  // Check whether the user is already authenticated.
  const {
    data: { user: existingUser },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError && existingUser) {
    throw userError
  }

  let user = existingUser

  // Create an anonymous user if necessary.
  if (!user) {
    const { data, error } =
      await supabase.auth.signInAnonymously()

    if (error) throw error

    user = data.user
  }

  if (!user) {
    throw new Error('Unable to authenticate participant')
  }

  // Insert the hiking registration.
  const { error } = await supabase
    .from('hiking_registrations')
    .insert({
      event_id: eventId,
      user_id: user.id,
      status: 'registered',
    })

  if (error) throw error

  return true
}