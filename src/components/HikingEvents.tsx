import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { registerForHike } from '../lib/registrations'

interface HikingEvent {
  id: string
  title: string
  description: string | null
  location: string
  event_date: string
  difficulty: string
  min_participants: number
  max_participants: number
  status: string
}

export default function HikingEvents() {
  // State variables
  const [events, setEvents] = useState<HikingEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [registeringId, setRegisteringId] =
    useState<string | null>(null)

  const [message, setMessage] =
    useState<string | null>(null)

  // Load hiking events from Supabase
  useEffect(() => {
    async function loadEvents() {
      const { data, error } = await supabase
        .from('hiking_events')
        .select('*')
        .order('event_date', { ascending: true })

      if (error) {
        setError(error.message)
      } else {
        setEvents(data ?? [])
      }

      setLoading(false)
    }

    loadEvents()
  }, [])

  // Handle participant registration
  async function handleRegistration(eventId: string) {
    setRegisteringId(eventId)
    setMessage(null)

    try {
      await registerForHike(eventId)

      setMessage('Successfully registered for the hike!')
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Registration failed'
      )
    } finally {
      setRegisteringId(null)
    }
  }

  // Loading state
  if (loading) {
    return <p>Loading hiking events...</p>
  }

  // Error state
  if (error) {
    return <p>Error loading events: {error}</p>
  }

  // Main application UI
  return (
    <div>
      <h1>🥾 HikeFlow</h1>

      <p>Less organizing. More hiking.</p>

      <h2>Upcoming Hiking Events</h2>

      {/* Registration feedback */}
      {message && (
        <p role="status">{message}</p>
      )}

      {/* Hiking event cards */}
      {events.length === 0 && (
        <p>No hiking events available.</p>
      )}

      {events.map((event) => (
        <div
          key={event.id}
          style={{
            border: '1px solid #ddd',
            borderRadius: '12px',
            padding: '20px',
            marginBottom: '16px',
            backgroundColor: '#fff',
          }}
        >
          <h3>{event.title}</h3>

          <p>📍 {event.location}</p>

          <p>
            📅{' '}
            {new Date(event.event_date).toLocaleString('en-GB')}
          </p>

          <p>
            Difficulty: {event.difficulty}
          </p>

          <p>
            Minimum participants: {event.min_participants}
          </p>

          <p>
            Maximum participants: {event.max_participants}
          </p>

          <p>
            Status: {event.status}
          </p>

          <p>{event.description}</p>

          {/* Join Hike button */}
          <button
            type="button"
            disabled={registeringId !== null}
            onClick={() => handleRegistration(event.id)}
            style={{
              backgroundColor: '#166534',
              color: '#fff',
              padding: '10px 20px',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              marginTop: '10px',
            }}
          >
            {registeringId === event.id
              ? 'Registering...'
              : 'Join Hike'}
          </button>
        </div>
      ))}
    </div>
  )
}