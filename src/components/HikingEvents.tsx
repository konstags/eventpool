import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react'
import { formatDriveTimeFrom, formatHikingTime } from '../lib/hikeDetails'
import EuDateInput from './EuDateInput'
import { supabase } from '../lib/supabase'
import {
  registerForHike,
  getMyRegistrations,
  getMyRegistration,
  updateMyRegistration,
  cancelMyRegistration,
  type RideType,
} from '../lib/registrations'
import AddToCalendar from './AddToCalendar'
import type { Profile } from '../lib/profile'
import { searchAddresses, type AddressCandidate } from '../lib/geocode'
import {
  matchCarpools,
  getMyCarpool,
  formatKm,
  type CarpoolSummary,
  type MyCarpool,
  getEventCarpools,
  getEventStats,
  describeMatchError,
  type EventStats,
  carsStillNeeded,
  carsWanted,
  setEventMinParticipants,
  addTestParticipants,
  removeTestParticipants,
  getMyRideLinks,
  requestRideWithEmail,
  respondRideRequest,
  cancelRideLink,
  leaveRideGroup,
  type MyRideLinks,
} from '../lib/carpool'
import type { EventCarpools } from './OrganizerView'
import {
  formatEuro,
  formatIban,
  formatPayBy,
  getMyPaymentInfo,
  getPaymentOverview,
  markMyPayment,
  setPaymentConfirmed,
  setPaymentRequest,
  type MyPaymentInfo,
  type PaymentOverview,
} from '../lib/payments'
import {
  formatKeyInfoLine,
  formatShortDate,
  hasExpandableDetails,
  isJoinByUpcoming,
  isRegistrationClosed,
  type HikeDetailsFields,
} from '../lib/hikeDetails'
import { fetchHikeForecast, type HikeForecast } from '../lib/packingList'
import WhatToBringModal from './WhatToBringModal'
import OrganizerDetailsBox from './OrganizerDetailsBox'
import Collapsible from './Collapsible'
import DetourInfo from './DetourInfo'
import HikeAdminActions from './HikeAdminActions'
import NewHikeForm, { hasNewEventDraft } from './NewHikeForm'
import { activityChips, getActivity } from '../lib/activities'

// The map library is only downloaded when the organizer view is opened.
const OrganizerView = lazy(() => import('./OrganizerView'))

interface HikingEvent extends HikeDetailsFields {
  id: string
  title: string
  location: string
  event_date: string
  min_participants: number
  max_participants: number
  status: string
  trailhead_lat?: number | null
  trailhead_lng?: number | null
  end_date?: string | null
  is_cancelled?: boolean | null
  cancel_reason?: string | null
}

export type HikeView = 'hikes' | 'my' | 'organizer'

const MAX_PASSENGERS = 8
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const greenButton = {
  backgroundColor: '#166534',
  color: '#fff',
  padding: '10px 20px',
  border: 'none',
  borderRadius: '8px',
  cursor: 'pointer',
  marginTop: '10px',
}

const outlineButton = {
  ...greenButton,
  backgroundColor: '#fff',
  color: '#166534',
  border: '1px solid #166534',
  marginLeft: '8px',
}

const plainButton = {
  ...greenButton,
  backgroundColor: '#e5e7eb',
  color: '#111827',
  marginLeft: '8px',
}

const fieldInput = {
  display: 'block',
  width: '100%',
  maxWidth: '420px',
  padding: '8px',
  marginTop: '4px',
  border: '1px solid #d1d5db',
  borderRadius: '6px',
  boxSizing: 'border-box' as const,
}

const rideOptions: Array<{ value: RideType; label: string }> = [
  { value: 'driver', label: "I'm driving" },
  { value: 'passenger', label: 'I need a ride' },
  { value: 'own_way', label: "I'm driving, but no free seats" },
]

// Remember expanded cards while switching tabs in this session; resets to next-only on fresh load.
const sessionExpanded = new Map<HikeView, Set<string>>()

function hashTargetHikeId(): string | null {
  const m = /hike-([0-9a-f-]{8,})/i.exec(window.location.hash)
  return m ? m[1] : null
}

export default function HikingEvents({ view = 'hikes', profile, userEmail }: { view?: HikeView; profile: Profile; userEmail: string }) {
  // State variables
  const [events, setEvents] = useState<HikingEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [registeringId, setRegisteringId] =
    useState<string | null>(null)

  const [message, setMessage] =
    useState<string | null>(null)

  // Hike whose Join form is open to change an existing registration
  const [editingId, setEditingId] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  // Cards whose Details panel is expanded
  const [detailsOpen, setDetailsOpen] = useState<Set<string>>(new Set())
  // Hike whose "What to bring" modal is open
  const [packingEventId, setPackingEventId] = useState<string | null>(null)
  // Weather forecasts keyed by event id (fetched from Open-Meteo when within 16 days)
  const [forecasts, setForecasts] = useState<Record<string, HikeForecast | null>>({})
  const [forecastsLoading, setForecastsLoading] = useState(false)
  // New hike form (Organizer tab) and the hike whose details editor opens right after creating it
  // Reopen the New event form after a reload if an unsaved draft exists.
  const [newHikeOpen, setNewHikeOpen] = useState(() => view === 'organizer' && hasNewEventDraft())
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null)
  // Which hike cards are expanded (default: next upcoming hike only, plus any deep-linked hike)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(sessionExpanded.get(view) ?? []))
  const [expandedInit, setExpandedInit] = useState<boolean>(() => sessionExpanded.has(view))
  // Activity filter chip ('all' or an activity key)
  const [activityFilter, setActivityFilter] = useState<string>('all')

  // Hikes the current participant has joined
  const [joinedIds, setJoinedIds] =
    useState<Set<string>>(new Set())

  // Join form: which event it is open for, and the answers
  const [formEventId, setFormEventId] =
    useState<string | null>(null)
  const [rideType, setRideType] = useState<RideType>('passenger')
  const [seatsAvailable, setSeatsAvailable] = useState(3)
  const [backupDriver, setBackupDriver] = useState(false)

  // Public counts per hike (registered, cars offered / missing)
  const [stats, setStats] = useState<Record<string, EventStats>>({})
  const [friendEmail, setFriendEmail] = useState('')
  const [rideLinks, setRideLinks] = useState<Record<string, MyRideLinks>>({})
  const [linkBusy, setLinkBusy] = useState<string | null>(null)
  const [friendOpenId, setFriendOpenId] = useState<string | null>(null)
  const [cardFriendEmail, setCardFriendEmail] = useState('')
  const [friendNotes, setFriendNotes] = useState<Record<string, { ok: boolean; text: string }>>({})
  const [pickupAddress, setPickupAddress] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  // Address lookup: candidates returned by "Find address" and the chosen one
  const [candidates, setCandidates] =
    useState<AddressCandidate[] | null>(null)
  const [selectedCandidateId, setSelectedCandidateId] =
    useState<string | null>(null)
  const [searching, setSearching] = useState(false)

  const needsAddress = rideType !== 'own_way'

  // Carpool matching results
  const [matchingId, setMatchingId] =
    useState<string | null>(null)
  const [summaries, setSummaries] =
    useState<Record<string, CarpoolSummary>>({})
  const [matchErrors, setMatchErrors] =
    useState<Record<string, string>>({})
  const [myCarpools, setMyCarpools] =
    useState<Record<string, MyCarpool>>({})
  // The user's own saved pickup address per joined event (own registration only).
  const [myPickupAddresses, setMyPickupAddresses] = useState<Record<string, string | null>>({})

  // Payments
  const [myPayments, setMyPayments] =
    useState<Record<string, MyPaymentInfo | null>>({})
  const [paymentBusyId, setPaymentBusyId] = useState<string | null>(null)
  const [paymentRefresh, setPaymentRefresh] = useState<Record<string, number>>({})

  // Organizer view
  const [organizerOpen, setOrganizerOpen] =
    useState<Record<string, boolean>>({})
  const [organizerData, setOrganizerData] =
    useState<Record<string, EventCarpools>>({})
  const [organizerErrors, setOrganizerErrors] =
    useState<Record<string, string>>({})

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
        const list = (data ?? []) as HikingEvent[]
        setEvents(list)
        setForecastsLoading(true)
        Promise.all(
          list.map(async (ev) => [
            ev.id,
            await fetchHikeForecast(ev.trailhead_lat, ev.trailhead_lng, ev.event_date),
          ] as const),
        )
          .then((entries) => {
            const map: Record<string, HikeForecast | null> = {}
            for (const [id, fc] of entries) map[id] = fc
            setForecasts(map)
          })
          .finally(() => setForecastsLoading(false))
      }

      await loadStats()

      try {
        const mine = await getMyRegistrations()
        setJoinedIds(new Set(mine))
        await Promise.all([loadMyCarpools(mine), loadMyPayments(mine), loadRideLinks()])
      } catch {
        // Not signed in yet or lookup failed: show Join buttons.
      }

      setLoading(false)
    }

    loadEvents()
  }, [])

  async function loadStats() {
    try {
      setStats(await getEventStats())
    } catch {
      // Counts are extra information; the page works without them.
    }
  }

  async function loadRideLinks() {
    try {
      setRideLinks(await getMyRideLinks())
    } catch {
      // Not signed in or lookup failed.
    }
  }

  async function loadMyCarpools(eventIds: string[]) {
    const entries = await Promise.all(
      eventIds.map(async (id) => {
        try {
          return [id, await getMyCarpool(id)] as const
        } catch {
          return null
        }
      })
    )
    const next: Record<string, MyCarpool> = {}
    for (const entry of entries) {
      if (entry) next[entry[0]] = entry[1]
    }
    setMyCarpools((prev) => ({ ...prev, ...next }))
    const addrEntries = await Promise.all(
      eventIds.map(async (id) => {
        try {
          const reg = await getMyRegistration(id)
          return [id, reg?.pickup_address ?? null] as const
        } catch {
          return null
        }
      }),
    )
    const addrs: Record<string, string | null> = {}
    for (const entry of addrEntries) {
      if (entry) addrs[entry[0]] = entry[1]
    }
    setMyPickupAddresses((prev) => ({ ...prev, ...addrs }))
  }

  async function loadMyPayments(eventIds: string[]) {
    const entries = await Promise.all(
      eventIds.map(async (id) => {
        try {
          return [id, await getMyPaymentInfo(id)] as const
        } catch {
          return null
        }
      })
    )
    const next: Record<string, MyPaymentInfo | null> = {}
    for (const entry of entries) {
      if (entry) next[entry[0]] = entry[1]
    }
    setMyPayments((prev) => ({ ...prev, ...next }))
  }

  async function handleMarkMyPayment(eventId: string, paid: boolean) {
    setPaymentBusyId(eventId)
    setMessage(null)
    try {
      const updated = await markMyPayment(eventId, paid)
      setMyPayments((prev) => ({ ...prev, [eventId]: updated }))
      setPaymentRefresh((prev) => ({ ...prev, [eventId]: (prev[eventId] ?? 0) + 1 }))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update payment status.')
    } finally {
      setPaymentBusyId(null)
    }
  }

  async function handleMatch(eventId: string) {
    setMatchingId(eventId)
    setMatchErrors((prev) => ({ ...prev, [eventId]: '' }))

    try {
      const summary = await matchCarpools(eventId)
      setSummaries((prev) => ({ ...prev, [eventId]: summary }))
      if (organizerOpen[eventId]) {
        await loadOrganizerView(eventId)
      }
      // Refresh every joined hike: results only change for this one,
      // but this keeps the view in sync.
      await loadMyCarpools(Array.from(joinedIds))
      await loadStats()
    } catch (error) {
      // Supabase errors are plain objects (not Error instances), so read their message.
      setSummaries((prev) => {
        const next = { ...prev }
        delete next[eventId]
        return next
      })
      setMatchErrors((prev) => ({
        ...prev,
        [eventId]: describeMatchError(error),
      }))
    } finally {
      setMatchingId(null)
    }
  }

  async function loadOrganizerView(eventId: string) {
    try {
      const data = await getEventCarpools(eventId)
      setOrganizerData((prev) => ({ ...prev, [eventId]: data }))
      setOrganizerErrors((prev) => ({ ...prev, [eventId]: '' }))
    } catch (error) {
      setOrganizerErrors((prev) => ({
        ...prev,
        [eventId]:
          error instanceof Error
            ? error.message
            : 'Could not load the organizer view',
      }))
    }
  }

  async function toggleOrganizerView(eventId: string) {
    const willOpen = !organizerOpen[eventId]
    setOrganizerOpen((prev) => ({ ...prev, [eventId]: willOpen }))
    if (willOpen) await loadOrganizerView(eventId)
  }

  // After a change or cancellation: re-run matching only if this hike already had
  // results (so nobody keeps a stale ride), then refresh counts and ride results.
  async function afterRegistrationChange(eventId: string, wasMatched: boolean) {
    if (wasMatched) {
      try {
        const summary = await matchCarpools(eventId)
        setSummaries((prev) => ({ ...prev, [eventId]: summary }))
        setMatchErrors((prev) => ({ ...prev, [eventId]: '' }))
      } catch (error) {
        setMatchErrors((prev) => ({ ...prev, [eventId]: describeMatchError(error) }))
      }
      if (organizerOpen[eventId]) await loadOrganizerView(eventId)
    }
    await Promise.all([loadMyCarpools([eventId]), loadMyPayments([eventId]), loadStats(), loadRideLinks()])
    setPaymentRefresh((prev) => ({ ...prev, [eventId]: (prev[eventId] ?? 0) + 1 }))
  }

  async function handleTestParticipantsChanged(eventId: string) {
    const wasMatched = !!stats[eventId]?.matching_done
    await afterRegistrationChange(eventId, wasMatched)
    if (!wasMatched && organizerOpen[eventId]) {
      await loadOrganizerView(eventId)
    }
  }

  async function openEditForm(eventId: string) {
    setMessage(null)
    setFormError(null)
    try {
      const mine = await getMyRegistration(eventId)
      if (!mine) {
        setMessage('Your registration was not found. Please join again.')
        return
      }
      setFormEventId(eventId)
      setEditingId(eventId)
      setRideType(mine.ride_type)
      setSeatsAvailable(mine.seats_available > 0 ? mine.seats_available : 3)
      setBackupDriver(mine.backup_driver)
      setFriendEmail('')
      setPickupAddress(mine.pickup_address ?? '')
      // Keep the already confirmed place, so no new search is needed unless the address changes.
      if (mine.pickup_lat !== null && mine.pickup_lng !== null) {
        setCandidates([
          {
            id: 'saved',
            lat: mine.pickup_lat,
            lng: mine.pickup_lng,
            label: (mine.pickup_address ?? 'Saved address') + ' (saved location)',
            displayName: mine.pickup_address ?? '',
          },
        ])
        setSelectedCandidateId('saved')
      } else {
        clearCandidates()
      }
    } catch (error) {
      setMessage(describeMatchError(error).replace('Matching failed: ', ''))
    }
  }

  async function handleCancelSpot(event: HikingEvent) {
    if (!window.confirm('Cancel your spot on ' + event.title + '?')) return
    const wasMatched = stats[event.id]?.matching_done === true
    setCancellingId(event.id)
    setMessage(null)
    try {
      await cancelMyRegistration(event.id)
      setJoinedIds((prev) => {
        const next = new Set(prev)
        next.delete(event.id)
        return next
      })
      setMyCarpools((prev) => {
        const next = { ...prev }
        delete next[event.id]
        return next
      })
      setMyPayments((prev) => {
        const next = { ...prev }
        delete next[event.id]
        return next
      })
      if (formEventId === event.id) setFormEventId(null)
      await afterRegistrationChange(event.id, wasMatched)
      setMessage('Your spot on ' + event.title + ' was cancelled.' +
        (wasMatched ? ' Rides were re-matched.' : ''))
    } catch (error) {
      setMessage('Could not cancel: ' + (error instanceof Error ? error.message :
        (error as { message?: string })?.message ?? 'unknown error'))
    } finally {
      setCancellingId(null)
    }
  }

  function openJoinForm(eventId: string) {
    setEditingId(null)
    setFormEventId(eventId)
    setRideType(profile.has_car ? 'driver' : 'passenger')
    setSeatsAvailable(
      profile.has_car ? Math.min(MAX_PASSENGERS, Math.max(1, profile.default_seats || 3)) : 3
    )
    setBackupDriver(false)
    setFriendEmail('')
    setFormError(null)
    setMessage(null)
    if (profile.home_address && profile.home_lat !== null && profile.home_lng !== null) {
      setPickupAddress(profile.home_address)
      setCandidates([
        {
          id: 'profile',
          lat: profile.home_lat,
          lng: profile.home_lng,
          label: profile.home_address + ' (from your profile)',
          displayName: profile.home_address,
        },
      ])
      setSelectedCandidateId('profile')
    } else {
      setPickupAddress('')
      clearCandidates()
    }
  }

  function clearCandidates() {
    setCandidates(null)
    setSelectedCandidateId(null)
  }

  // Look up the address only when the user asks (button or Enter), never per keystroke.
  async function handleFindAddress() {
    const trimmedAddress = pickupAddress.trim()
    setFormError(null)
    clearCandidates()

    if (!trimmedAddress) {
      setFormError('Please enter an address first.')
      return
    }

    setSearching(true)
    try {
      const found = await searchAddresses(trimmedAddress)
      setCandidates(found)
      if (found.length === 0) {
        setFormError(
          'We couldn\'t find "' + trimmedAddress + '" on the map. ' +
            'Try street and number, then town, e.g. "Tsimiski 45, Thessaloniki". Adding the postal code helps.'
        )
      } else if (found.length === 1) {
        setSelectedCandidateId(found[0].id)
      }
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Address lookup failed'
      )
    } finally {
      setSearching(false)
    }
  }

  // Handle participant registration
  async function handleRegistration(eventId: string) {
    setFormError(null)
    setMessage(null)

    const trimmedAddress = pickupAddress.trim()

    const trimmedFriend = friendEmail.trim().toLowerCase()
    if (editingId !== eventId && trimmedFriend) {
      if (!EMAIL_PATTERN.test(trimmedFriend)) {
        setFormError('Please enter a valid friend email address.')
        return
      }
      if (trimmedFriend === userEmail.trim().toLowerCase()) {
        setFormError('You cannot send a ride request to your own email.')
        return
      }
    }

    if (needsAddress && !trimmedAddress) {
      setFormError(
        rideType === 'driver'
          ? 'Please enter where your ride will start.'
          : 'Please enter where you can be picked up.'
      )
      return
    }

    const picked = needsAddress
      ? (candidates ?? []).find((c) => c.id === selectedCandidateId) ?? null
      : null

    if (needsAddress && !picked) {
      setFormError('Please press "Find address" and pick where it was found before confirming.')
      return
    }

    setRegisteringId(eventId)

    try {
      const matchedPlace: string | null = picked ? picked.label : null
      const lat: number | null = picked ? picked.lat : null
      const lng: number | null = picked ? picked.lng : null

      const isEdit = editingId === eventId
      const wasMatched = stats[eventId]?.matching_done === true
      const options = {
        rideType,
        seatsAvailable,
        pickupAddress: needsAddress ? trimmedAddress : null,
        pickupLat: lat,
        pickupLng: lng,
        backupDriver: rideType === 'passenger' && backupDriver,
      }

      let rideRequestNote = ''
      if (isEdit) {
        await updateMyRegistration(eventId, options)
      } else {
        await registerForHike(eventId, options)
        if (trimmedFriend) {
          try {
            const res = await requestRideWithEmail(eventId, trimmedFriend)
            rideRequestNote = ' ' + res.message
          } catch (reqErr) {
            const msg = (reqErr as { message?: string })?.message
            rideRequestNote = ' (Ride request not sent: ' + (msg || 'unknown error') + ')'
          }
        }
      }

      setJoinedIds((prev) => new Set(prev).add(eventId))
      setFormEventId(null)
      setEditingId(null)
      await afterRegistrationChange(eventId, wasMatched)

      if (isEdit) {
        setMessage('Your details were saved.' + (wasMatched ? ' Rides were re-matched.' : ''))
        return
      }

      let success: string
      if (rideType === 'driver') {
        success =
          'Registered as a driver with ' + seatsAvailable + ' free seat' +
          (seatsAvailable === 1 ? '' : 's') + '!'
      } else if (rideType === 'passenger') {
        success = 'Successfully registered for the event! You need a ride.'
        if (backupDriver) {
          success +=
            ' Thanks for offering to drive (' + seatsAvailable + ' seat' +
            (seatsAvailable === 1 ? '' : 's') + ') if cars are still missing.'
        }
      } else {
        success = 'Successfully registered for the event! You are driving yourself, with no free seats.'
      }

      if (matchedPlace) {
        success += ' Address located as: ' + matchedPlace
      }
      if (rideRequestNote) {
        success += rideRequestNote
      }

      setMessage(success)
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Registration failed'
      )
    } finally {
      setRegisteringId(null)
    }
  }


  async function handleRequestRideWithEmail(eventId: string) {
    const trimmed = cardFriendEmail.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(trimmed)) {
      setFriendNotes((prev) => ({
        ...prev,
        [eventId]: { ok: false, text: 'Please enter a valid email address.' },
      }))
      return
    }
    setLinkBusy('friend-' + eventId)
    setFriendNotes((prev) => {
      const next = { ...prev }
      delete next[eventId]
      return next
    })
    try {
      const res = await requestRideWithEmail(eventId, trimmed)
      await loadRideLinks()
      setCardFriendEmail('')
      setFriendOpenId(null)
      setFriendNotes((prev) => ({ ...prev, [eventId]: { ok: true, text: res.message } }))
    } catch (error) {
      const msg = (error as { message?: string })?.message
      setFriendNotes((prev) => ({
        ...prev,
        [eventId]: { ok: false, text: msg || 'Could not send request.' },
      }))
    } finally {
      setLinkBusy(null)
    }
  }

  async function handleRespondRideRequest(eventId: string, linkId: string, accept: boolean) {
    const wasMatched = stats[eventId]?.matching_done === true
    setLinkBusy(linkId)
    setMessage(null)
    try {
      await respondRideRequest(linkId, accept)
      if (accept) {
        await afterRegistrationChange(eventId, wasMatched)
        setMessage('Ride request accepted.' + (wasMatched ? ' Rides were re-matched.' : ''))
      } else {
        await loadRideLinks()
        setMessage('Ride request declined.')
      }
    } catch (error) {
      const msg = (error as { message?: string })?.message
      setMessage('Could not respond: ' + (msg || 'unknown error'))
    } finally {
      setLinkBusy(null)
    }
  }

  async function handleCancelRideLink(eventId: string, linkId: string) {
    const wasMatched = stats[eventId]?.matching_done === true
    setLinkBusy(linkId)
    setMessage(null)
    try {
      await cancelRideLink(linkId)
      await afterRegistrationChange(eventId, wasMatched)
      setMessage('Ride request cancelled.')
    } catch (error) {
      const msg = (error as { message?: string })?.message
      setMessage('Could not cancel request: ' + (msg || 'unknown error'))
    } finally {
      setLinkBusy(null)
    }
  }

  async function handleLeaveRideGroup(eventId: string) {
    const wasMatched = stats[eventId]?.matching_done === true
    setLinkBusy('leave-' + eventId)
    setMessage(null)
    try {
      await leaveRideGroup(eventId)
      await afterRegistrationChange(eventId, wasMatched)
      setMessage('You left the ride group.' + (wasMatched ? ' Rides were re-matched.' : ''))
    } catch (error) {
      const msg = (error as { message?: string })?.message
      setMessage('Could not leave group: ' + (msg || 'unknown error'))
    } finally {
      setLinkBusy(null)
    }
  }

  // Join form / joined buttons / Join Hike button for one card.
  const actionArea = (event: HikingEvent) => (
    <div className="hf-actions">
      {/* Joined confirmation, join form, or Join Hike button */}
      {formEventId === event.id ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleRegistration(event.id)
          }}
          onKeyDown={(e) => {
            // Enter in the address field looks up the address instead of submitting.
            const target = e.target as HTMLInputElement
            if (
              e.key === 'Enter' &&
              target.tagName === 'INPUT' &&
              target.type === 'text'
            ) {
              e.preventDefault()
              if (!searching) handleFindAddress()
            }
          }}
          style={{
            marginTop: '10px',
            padding: '16px',
            borderRadius: '8px',
            backgroundColor: '#f0fdf4',
          }}
        >
          <p style={{ fontWeight: 600, marginTop: 0 }}>
            How will you get there?
          </p>

          {rideOptions.map((option) => (
            <div key={option.value} style={{ marginBottom: '4px' }}>
              <label style={{ display: 'block' }}>
                <input
                  type="radio"
                  name={'ride-' + event.id}
                  checked={rideType === option.value}
                  onChange={() => {
                    setRideType(option.value)
                    if (option.value !== 'passenger') setBackupDriver(false)
                    setFormError(null)
                  }}
                />{' '}
                {option.label}
              </label>
              {option.value === 'passenger' &&
                rideType === 'passenger' &&
                carsWanted(stats[event.id]) && (
                  <div
                    style={{
                      margin: '4px 0 6px 22px',
                      fontSize: '0.9em',
                      color: '#92400e',
                    }}
                  >
                    Cars are still missing for this event. If you have a car,
                    consider offering it.
                    <label style={{ display: 'block', marginTop: '4px', color: '#111827' }}>
                      <input
                        type="checkbox"
                        checked={backupDriver}
                        onChange={(e) => setBackupDriver(e.target.checked)}
                      />{' '}
                      I have a car and can drive if cars are still missing
                    </label>
                    {backupDriver && (
                      <label style={{ display: 'block', marginTop: '4px', color: '#111827' }}>
                        Seats I could offer:{' '}
                        <input
                          type="number"
                          min={1}
                          max={MAX_PASSENGERS}
                          value={seatsAvailable}
                          onChange={(e) =>
                            setSeatsAvailable(
                              Math.min(
                                MAX_PASSENGERS,
                                Math.max(1, Number(e.target.value) || 1)
                              )
                            )
                          }
                          style={{ width: '60px', padding: '4px' }}
                        />
                      </label>
                    )}
                  </div>
                )}
            </div>
          ))}

          {rideType === 'driver' && (
            <p>
              <label>
                How many passengers can you take?{' '}
                <input
                  type="number"
                  min={1}
                  max={MAX_PASSENGERS}
                  value={seatsAvailable}
                  onChange={(e) =>
                    setSeatsAvailable(
                      Math.min(
                        MAX_PASSENGERS,
                        Math.max(1, Number(e.target.value) || 1)
                      )
                    )
                  }
                  style={{ width: '60px', padding: '4px' }}
                />
              </label>
            </p>
          )}

          {editingId !== event.id && (
            <p>
              <label>
                Ride with a friend (their email, optional){' '}
                <input
                  type="email"
                  value={friendEmail}
                  onChange={(e) => setFriendEmail(e.target.value)}
                  placeholder="friend@example.com"
                  style={fieldInput}
                />
              </label>
            </p>
          )}

          {needsAddress && (
            <p>
              <label>
                {rideType === 'driver'
                  ? 'Where should the ride start?'
                  : 'Where can you be picked up?'}{' '}
                <input
                  type="text"
                  required
                  value={pickupAddress}
                  onChange={(e) => {
                    setPickupAddress(e.target.value)
                    clearCandidates()
                    setFormError(null)
                  }}
                  placeholder="Street and number, town"
                  style={fieldInput}
                />
              </label>
              <span
                style={{
                  display: 'block',
                  fontSize: '0.85em',
                  color: '#4b5563',
                  marginTop: '4px',
                }}
              >
                Street and number, then town. Adding the postal code helps, e.g. Tsimiski 45, Thessaloniki.
              </span>
              <button
                type="button"
                disabled={searching || registeringId !== null}
                onClick={() => handleFindAddress()}
                style={{ ...outlineButton, marginLeft: 0, padding: '6px 14px' }}
              >
                {searching ? 'Searching...' : 'Find address'}
              </button>
            </p>
          )}

          {needsAddress && candidates !== null && candidates.length > 0 && (
            <fieldset
              style={{
                border: '1px solid #bbf7d0',
                borderRadius: '8px',
                padding: '10px 14px',
                margin: '8px 0',
              }}
            >
              <legend style={{ fontWeight: 600, padding: '0 4px' }}>
                {candidates.length === 1
                  ? 'Found this place. Is it correct?'
                  : 'Which of these is the right place?'}
              </legend>
              {candidates.map((c) => (
                <label
                  key={c.id}
                  title={c.displayName}
                  style={{ display: 'block', marginBottom: '4px' }}
                >
                  <input
                    type="radio"
                    name={'candidate-' + event.id}
                    checked={selectedCandidateId === c.id}
                    onChange={() => {
                      setSelectedCandidateId(c.id)
                      setFormError(null)
                    }}
                  />{' '}
                  {c.label}
                </label>
              ))}
            </fieldset>
          )}

          {formError && (
            <p role="alert" style={{ color: '#b91c1c', fontWeight: 600 }}>
              {formError}
            </p>
          )}

          <div>
            <button
              type="submit"
              disabled={
                registeringId !== null ||
                searching ||
                (needsAddress && selectedCandidateId === null)
              }
              style={greenButton}
            >
              {registeringId === event.id
                ? editingId === event.id ? 'Saving...' : 'Registering...'
                : editingId === event.id ? 'Save changes' : 'Confirm'}
            </button>

            <button
              type="button"
              disabled={registeringId !== null}
              onClick={() => {
                setFormEventId(null)
                setEditingId(null)
              }}
              style={plainButton}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : joinedIds.has(event.id) ? (
        <div style={{ marginTop: '10px' }}>
          <p style={{ color: '#166534', fontWeight: 600, margin: 0 }}>
            {'\u2713'} You're going!
          </p>
          <button
            type="button"
            disabled={registeringId !== null || cancellingId !== null}
            onClick={() => openEditForm(event.id)}
            style={{ ...outlineButton, marginLeft: 0 }}
          >
            Change my details
          </button>
          <button
            type="button"
            disabled={registeringId !== null || cancellingId !== null}
            onClick={() => {
              if (friendOpenId === event.id) {
                setFriendOpenId(null)
              } else {
                setFriendOpenId(event.id)
                setCardFriendEmail('')
              }
            }}
            style={outlineButton}
          >
            Ride with a friend
          </button>
          <button
            type="button"
            disabled={registeringId !== null || cancellingId !== null}
            onClick={() => handleCancelSpot(event)}
            style={plainButton}
          >
            {cancellingId === event.id ? 'Cancelling...' : "I can't make it"}
          </button>

          {friendOpenId === event.id && (
            <div className="hf-friend-form">
              <label htmlFor={'friend-' + event.id}>Ride with a friend (their email)</label>
              <div className="hf-friend-row">
                <input
                  id={'friend-' + event.id}
                  type="email"
                  value={cardFriendEmail}
                  onChange={(e) => setCardFriendEmail(e.target.value)}
                  placeholder="friend@example.com"
                />
                <button
                  type="button"
                  className="hf-rlink-btn hf-rlink-accept"
                  disabled={linkBusy !== null}
                  onClick={() => handleRequestRideWithEmail(event.id)}
                >
                  {linkBusy === 'friend-' + event.id ? 'Sending...' : 'Send'}
                </button>
                <button
                  type="button"
                  className="hf-rlink-btn"
                  onClick={() => setFriendOpenId(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {friendNotes[event.id] && (
            <p
              role="status"
              className={friendNotes[event.id].ok ? 'hf-min-ok' : 'hf-min-err'}
              style={{ margin: '6px 0 0', fontSize: '0.9em' }}
            >
              {friendNotes[event.id].text}
            </p>
          )}
        </div>
      ) : isRegistrationClosed(event.join_by) ? (
        <p className="hf-reg-closed">Registration closed</p>
      ) : (
        <>
          {carsWanted(stats[event.id]) && (
            <p style={{ margin: '10px 0 0', color: '#92400e', fontWeight: 600 }}>
              Have a car? Offering seats helps this event happen.
            </p>
          )}
          <button
            type="button"
            disabled={registeringId !== null}
            onClick={() => openJoinForm(event.id)}
            style={greenButton}
          >
            Join
          </button>
        </>
      )}
    </div>
  )

  // Match rides button, summary and the organizer map for one hike.
  const organizerTools = (event: HikingEvent) => (
    <div style={{ marginTop: '10px' }}>
      <button
        type="button"
        className="hf-btn-sm hf-org-match"
        disabled={matchingId !== null}
        onClick={() => handleMatch(event.id)}
      >
        {matchingId === event.id ? 'Matching...' : 'Match rides'}
      </button>
      <p className="hf-org-match-hint">Best after Join by closes. Run again if people join, cancel or change rides.</p>

      {matchErrors[event.id] && (
        <p role="alert" style={{ color: '#b91c1c', fontWeight: 600 }}>
          {matchErrors[event.id]}
        </p>
      )}

      {summaries[event.id]?.message &&
        (summaries[event.id].group_notes?.length ?? 0) === 0 && (
        <p role="status" style={{ fontWeight: 600, color: '#4b5563' }}>
          {summaries[event.id].message}
        </p>
      )}

      {summaries[event.id] &&
        (!summaries[event.id].message || (summaries[event.id].group_notes?.length ?? 0) > 0) && (
        <p role="status" style={{ fontWeight: 600 }}>
          {summaries[event.id].cars_used} car
          {summaries[event.id].cars_used === 1 ? '' : 's'},{' '}
          {summaries[event.id].passengers_matched} passenger
          {summaries[event.id].passengers_matched === 1 ? '' : 's'} matched,{' '}
          {summaries[event.id].unmatched_count > 0
            ? summaries[event.id].unmatched_count + ' still need' +
              (summaries[event.id].unmatched_count === 1 ? 's' : '') + ' a ride'
            : 'everyone has a ride'}
          {' '}({summaries[event.id].spare_seats} spare seat
          {summaries[event.id].spare_seats === 1 ? '' : 's'} of{' '}
          {summaries[event.id].total_seats})
        </p>
      )}

      {(summaries[event.id]?.group_notes?.length ?? 0) > 0 && (
        <p role="status" style={{ fontWeight: 600, color: '#92400e', marginTop: '4px' }}>
          {summaries[event.id].group_notes!.join(' ')}
        </p>
      )}

      <button
        type="button"
        onClick={() => toggleOrganizerView(event.id)}
        style={plainButton}
      >
        {organizerOpen[event.id] ? 'Hide organizer view' : 'Organizer view'}
      </button>

      {organizerOpen[event.id] && organizerErrors[event.id] && (
        <p role="alert" style={{ color: '#b91c1c', fontWeight: 600 }}>
          {organizerErrors[event.id]}
        </p>
      )}

      {organizerOpen[event.id] && organizerData[event.id] && (
        <Suspense fallback={<p>Loading map...</p>}>
          <OrganizerView data={organizerData[event.id]} />
        </Suspense>
      )}
    </div>
  )

  // The participant's own ride result (read-only).
  const rideResult = (event: HikingEvent) => (
    <>
      {joinedIds.has(event.id) && myCarpools[event.id]?.registered && (() => {
        const mine = myCarpools[event.id]
        const box = {
          marginTop: '10px',
          padding: '12px 16px',
          borderRadius: '8px',
          backgroundColor: '#f0fdf4',
        }

        if (!mine.matching_done) {
          return (
            <div style={box}>
              <p style={{ margin: 0 }}>
                Rides have not been matched for this event yet.
              </p>
            </div>
          )
        }

        if (mine.ride_type === 'driver') {
          const pickups = mine.pickups ?? []
          return (
            <div style={box}>
              <p style={{ fontWeight: 600, marginTop: 0 }}>
                {pickups.length === 0
                  ? 'No passengers assigned to your car yet.'
                  : 'Your pickups, in order:'}
                {pickups.some((p) => p.detour_km !== null && p.detour_km !== undefined) && <DetourInfo />}
              </p>
              {pickups.length > 0 && (
                <ol style={{ margin: 0, paddingLeft: '20px' }}>
                  {pickups.map((p) => {
                    const who = p.passenger_name || p.passenger_email || 'this passenger'
                    const min = p.detour_min ?? 0
                    const note = p.opposite_direction
                      ? 'About ' + min + ' min out of your way (opposite direction), please confirm with '
                      : 'About ' + min + ' min out of your way, please confirm with '
                    return (
                      <li key={p.pickup_order}>
                        {p.pickup_address ?? 'Address not given'}
                        {p.detour_km !== null && p.detour_km !== undefined
                          ? ' (adds ' + formatKm(p.detour_km) + ')'
                          : ''}
                        {p.far_pickup_warning && (
                          <div className="hf-pickup-warning-inline">
                            {note}
                            {p.passenger_email && who === p.passenger_email ? (
                              <a href={'mailto:' + p.passenger_email}>{p.passenger_email}</a>
                            ) : (
                              <>
                                <strong>{who}</strong>
                                {p.passenger_email && (
                                  <>
                                    {' ('}
                                    <a href={'mailto:' + p.passenger_email}>{p.passenger_email}</a>
                                    {')'}
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          )
        }

        if (mine.ride_type === 'passenger') {
          if (!mine.has_result) {
            return (
              <div style={box}>
                <p style={{ margin: 0 }}>
                  You joined after the last matching. Rides will be re-matched by the organizer.
                </p>
              </div>
            )
          }
          if (!mine.matched) {
            const isFar = mine.unmatched_reason === 'no_car_on_way'
            return (
              <div style={box}>
                <p style={{ margin: 0, color: '#b91c1c', fontWeight: 600 }}>
                  {isFar
                    ? "No car on your way yet. Drivers' routes are too far from your pickup — the organizer can help, or ask someone driving from your area."
                    : 'No seat available for you yet. More drivers are needed.'}
                </p>
              </div>
            )
          }
          const min = mine.detour_min ?? 0
          const warningText = mine.opposite_direction
            ? "This pickup is about " + min + " min out of the driver's way and in the opposite direction. Please contact the driver to confirm."
            : "This pickup is about " + min + " min out of the driver's way. Please contact the driver to confirm."
          return (
            <div style={box}>
              <p style={{ margin: 0 }}>
                Your driver starts from:{' '}
                <strong>{mine.driver_start_address ?? 'Address not given'}</strong>
              </p>
              {(mine.driver_name || mine.driver_email) && (
                <p style={{ margin: '4px 0 0' }}>
                  Driver:{' '}
                  {mine.driver_name && <strong>{mine.driver_name}</strong>}
                  {mine.driver_name && mine.driver_email && ' · '}
                  {mine.driver_email && (
                    <a href={'mailto:' + mine.driver_email}>{mine.driver_email}</a>
                  )}
                </p>
              )}
              {(() => {
                const addr = (myPickupAddresses[event.id] ?? '').trim()
                return (
                  <>
                    <p style={{ margin: '4px 0 0' }}>
                      {addr
                        ? 'Pickup #' + mine.pickup_order + ' · ' + addr + ' (your address)'
                        : 'You are pickup #' + mine.pickup_order + ' in this car.'}
                    </p>
                    <p className="hf-ride-hint">
                      {addr
                        ? 'Confirm the exact spot and time with your driver.'
                        : 'Confirm your pickup spot and time with your driver.'}
                    </p>
                  </>
                )
              })()}
              {mine.far_pickup_warning && (
                <div className="hf-pickup-warning" role="alert">
                  {warningText}
                </div>
              )}
            </div>
          )
        }

        return (
          <div style={box}>
            <p style={{ margin: 0 }}>
              You are driving yourself and not offering seats.
            </p>
          </div>
        )
      })()}
    </>
  )

  const toggleCard = (eventId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(eventId)) next.delete(eventId)
      else next.add(eventId)
      sessionExpanded.set(view, new Set(next))
      return next
    })
  }

  useEffect(() => {
    if (loading || events.length === 0) return
    const nowMs = Date.now()
    const sortedEvs = [...events].sort(
      (a, b) => new Date(a.event_date).getTime() - new Date(b.event_date).getTime(),
    )
    const upEvs = sortedEvs.filter((e) => new Date(e.event_date).getTime() >= nowMs - 12 * 3600 * 1000)
    const list = view === 'my' ? upEvs.filter((e) => joinedIds.has(e.id)) : upEvs
    const hashId = hashTargetHikeId()
    const matchedHash = hashId && events.some((e) => e.id === hashId) ? hashId : null

    if (!expandedInit) {
      const initial = new Set<string>()
      if (list[0]) initial.add(list[0].id)
      if (matchedHash) initial.add(matchedHash)
      if (justCreatedId) initial.add(justCreatedId)
      setExpandedIds(initial)
      setExpandedInit(true)
    } else if (matchedHash) {
      setExpandedIds((prev) => {
        if (prev.has(matchedHash)) return prev
        const next = new Set(prev)
        next.add(matchedHash)
        sessionExpanded.set(view, new Set(next))
        return next
      })
    }

    if (matchedHash) {
      setTimeout(() => {
        document.getElementById('hike-' + matchedHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 100)
    }
  }, [loading, events, view, expandedInit, justCreatedId, joinedIds])

  const toggleDetails = (eventId: string) => {
    setDetailsOpen((prev) => {
      const next = new Set(prev)
      if (next.has(eventId)) next.delete(eventId)
      else next.add(eventId)
      return next
    })
  }

  const collapsedRow = (event: HikingEvent) => {
    const keyInfo = formatKeyInfoLine(event)
    const joinByOpen = isJoinByUpcoming(event.join_by)
    const s = stats[event.id]
    const min = s?.min_participants ?? event.min_participants ?? 20
    const countText = s
      ? s.registered > 0
        ? s.registered + ' joined · min ' + min
        : 'No one yet · min ' + min
      : null
    const subLine = [keyInfo, countText].filter(Boolean).join(' · ')

    return (
      <article key={event.id} id={'hike-' + event.id} className={'hf-card hf-card-collapsed' + (event.is_cancelled ? ' hf-card-cancelled' : '')} style={activityAccentStyle(event.activity_type)}>
        <button
          type="button"
          className="hf-card-toggle"
          aria-expanded={false}
          onClick={() => toggleCard(event.id)}
        >
          <DateBlock iso={event.event_date} compact />
          <div className="hf-card-toggle-main">
            <div className="hf-card-toggle-top">
              <h3 className="hf-card-title">{(() => { const a = getActivity(event.activity_type); return <span className="hf-activity-icon" title={a.label} aria-label={a.label} role="img">{a.icon}</span> })()} {event.title}</h3>
              {event.is_cancelled ? (
                <span className="hf-pill hf-pill-danger">Cancelled</span>
              ) : joinedIds.has(event.id) ? (
                <span className="hf-pill hf-pill-joined">You're in</span>
              ) : joinByOpen ? (
                <span className="hf-join-by">Join by {formatShortDate(event.join_by!)}</span>
              ) : null}
            </div>
            {subLine && <p className="hf-card-toggle-sub">{subLine}</p>}
          </div>
          <span className="hf-card-chev" aria-hidden="true">▸</span>
        </button>
      </article>
    )
  }

  const hikeCard = (event: HikingEvent) => {
    if (!expandedIds.has(event.id)) return collapsedRow(event)

    const keyInfo = formatKeyInfoLine(event)
    const joinByOpen = isJoinByUpcoming(event.join_by)
    const canExpand = hasExpandableDetails(event)
    const isDetailsOpen = detailsOpen.has(event.id)
    const rainExpected = Boolean(forecasts[event.id]?.rainExpected)

    return (
      <article key={event.id} id={'hike-' + event.id} className={'hf-card hf-card-open' + (event.is_cancelled ? ' hf-card-cancelled' : '')} style={activityAccentStyle(event.activity_type)}>
        <button
          type="button"
          className="hf-card-head hf-card-head-btn"
          aria-expanded={true}
          onClick={() => toggleCard(event.id)}
        >
          <DateBlock iso={event.event_date} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="hf-card-toggle-top">
              <h3 className="hf-card-title">{(() => { const a = getActivity(event.activity_type); return <span className="hf-activity-icon" title={a.label} aria-label={a.label} role="img">{a.icon}</span> })()} {event.title}</h3>
              {!event.is_cancelled && joinedIds.has(event.id) && (
                <span className="hf-pill hf-pill-joined">You're in</span>
              )}
            </div>
            <p className="hf-card-meta">
              <span>{'\u{1F4CD}'} {event.location}</span>
              {getActivity(event.activity_type).isHiking && <DifficultyBadge level={event.difficulty} />}
            </p>
          </div>
          <span className="hf-card-chev is-open" aria-hidden="true">▾</span>
        </button>

        <div className="hf-card-body">
          {event.is_cancelled && (
            <p className="hf-cancelled">
              <strong>Cancelled</strong>
              {event.cancel_reason ? ' · ' + event.cancel_reason : ''}
            </p>
          )}
          {(keyInfo || joinByOpen) && (
            <p className="hf-key-line">
              {keyInfo && <span>{keyInfo}</span>}
              {joinByOpen && (
                <span className="hf-join-by">Join by {formatShortDate(event.join_by!)}</span>
              )}
            </p>
          )}

          <div className="hf-card-links">
            {canExpand && (
              <button
                type="button"
                className="hf-inline-link"
                aria-expanded={isDetailsOpen}
                onClick={() => toggleDetails(event.id)}
              >
                {isDetailsOpen ? 'Hide details' : 'Details'}
              </button>
            )}
            <button
              type="button"
              className="hf-inline-link"
              onClick={() => setPackingEventId(event.id)}
            >
              What to bring
              {rainExpected && <span className="hf-rain-hint"> · rain expected</span>}
            </button>
          </div>

          {isDetailsOpen && <HikeDetailsPanel event={event} />}

          {!event.is_cancelled && stats[event.id] && <StatusBlock s={stats[event.id]} />}
          {!event.is_cancelled && joinedIds.has(event.id) && myPayments[event.id] && (
            <PaymentBanner
              info={myPayments[event.id]!}
              busy={paymentBusyId === event.id}
              onMarkPaid={(paid) => handleMarkMyPayment(event.id, paid)}
            />
          )}
          {joinedIds.has(event.id) && rideLinks[event.id] && (
            <RideLinksBlock
              links={rideLinks[event.id]}
              busyId={linkBusy}
              onRespond={(linkId, accept) => handleRespondRideRequest(event.id, linkId, accept)}
              onCancel={(linkId) => handleCancelRideLink(event.id, linkId)}
              onLeave={() => handleLeaveRideGroup(event.id)}
            />
          )}

          {!event.is_cancelled && actionArea(event)}
          {rideResult(event)}

          <div className="hf-card-foot">
            <AddToCalendar hike={event} />
          </div>
        </div>
      </article>
    )
  }

  const organizerCard = (event: HikingEvent) => {
    if (!expandedIds.has(event.id)) return collapsedRow(event)

    return (
      <article key={event.id} id={'hike-' + event.id} className={'hf-card hf-card-open' + (event.is_cancelled ? ' hf-card-cancelled' : '')} style={activityAccentStyle(event.activity_type)}>
        <div className="hf-card-head hf-card-head-org">
          <button
            type="button"
            className="hf-card-head-btn hf-card-head-org-btn"
            aria-expanded={true}
            onClick={() => toggleCard(event.id)}
          >
            <DateBlock iso={event.event_date} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 className="hf-card-title">{(() => { const a = getActivity(event.activity_type); return <span className="hf-activity-icon" title={a.label} aria-label={a.label} role="img">{a.icon}</span> })()} {event.title}</h3>
              <p className="hf-card-meta">
                <span>{'\u{1F4CD}'} {event.location}</span>
                {getActivity(event.activity_type).isHiking && <DifficultyBadge level={event.difficulty} />}
              </p>
            </div>
            <span className="hf-card-chev is-open" aria-hidden="true">▾</span>
          </button>
          <HikeAdminActions
            event={event}
            realJoined={Math.max(0, (stats[event.id]?.registered ?? 0) - (stats[event.id]?.test_participants ?? 0))}
            onChanged={(updated) =>
              setEvents((prev) => prev.map((e) => (e.id === updated.id ? { ...e, ...updated } : e)))
            }
            onDeleted={(id) => setEvents((prev) => prev.filter((e) => e.id !== id))}
          />
        </div>

        <div className="hf-card-body">
          {event.is_cancelled && (
            <p className="hf-cancelled">
              <strong>Cancelled</strong>
              {event.cancel_reason ? ' · ' + event.cancel_reason : ''}
            </p>
          )}
          {stats[event.id] && <StatusBlock s={stats[event.id]} />}
          <MinParticipantsField
            eventId={event.id}
            current={stats[event.id]?.min_participants ?? event.min_participants ?? 20}
            onSaved={loadStats}
          />
          {organizerTools(event)}
          <OrganizerDetailsBox
            event={event}
            autoOpen={justCreatedId === event.id}
            onSaved={(updated) =>
              setEvents((prev) => prev.map((e) => (e.id === updated.id ? { ...e, ...updated } : e)))
            }
          />
          <OrganizerPaymentBox
            eventId={event.id}
            defaultAmount={event.cost_per_person ?? null}
            refreshKey={paymentRefresh[event.id] ?? 0}
            onPaymentChanged={() => {
              if (joinedIds.has(event.id)) {
                void loadMyPayments([event.id])
              }
            }}
          />
          <TestParticipantsBox
            eventId={event.id}
            currentMin={stats[event.id]?.min_participants ?? event.min_participants ?? 20}
            testCount={stats[event.id]?.test_participants ?? 0}
            onChanged={() => handleTestParticipantsChanged(event.id)}
          />
        </div>
      </article>
    )
  }

  // Loading state

  if (loading) {
    return <p>Loading events...</p>
  }

  if (error) {
    return <p>Error loading events: {error}</p>
  }

  const now = Date.now()
  const sorted = [...events].sort(
    (a, b) => new Date(a.event_date).getTime() - new Date(b.event_date).getTime()
  )
  const upcoming = sorted.filter((e) => new Date(e.event_date).getTime() >= now - 12 * 3600 * 1000)
  const past = sorted.filter((e) => !upcoming.includes(e)).reverse()
  const mine = upcoming.filter((e) => joinedIds.has(e.id))
  // Past events the user joined, most recent first (past is already newest first).
  const myPast = past.filter((e) => joinedIds.has(e.id))

  // Activity chips: only the types actually present in this view's list, and only when there are 2+.
  const viewEvents = view === 'my' ? [...mine, ...myPast] : view === 'organizer' ? upcoming : [...upcoming, ...past]
  const chips = activityChips(viewEvents.map((e) => e.activity_type))
  const activeFilter = chips.length >= 2 && chips.some((c) => c.key === activityFilter) ? activityFilter : 'all'
  const matchesFilter = (e: HikingEvent) => activeFilter === 'all' || getActivity(e.activity_type).key === activeFilter
  const myPastShown = myPast.filter(matchesFilter)
  const chooseFilter = (key: string) => {
    setActivityFilter(key)
    // Keep the rule: the next upcoming event in the (filtered) list is expanded.
    const base = view === 'my' ? mine : upcoming
    const first = base.find((e) => key === 'all' || getActivity(e.activity_type).key === key)
    const next = new Set<string>(first ? [first.id] : [])
    setExpandedIds(next)
    sessionExpanded.set(view, new Set(next))
  }
  const chipRow = chips.length >= 2 && (
    <div className="hf-activity-chips" role="group" aria-label="Filter by activity">
      <button
        type="button"
        className={'hf-activity-chip' + (activeFilter === 'all' ? ' is-active' : '')}
        aria-pressed={activeFilter === 'all'}
        onClick={() => chooseFilter('all')}
      >
        All
      </button>
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          className={'hf-activity-chip' + (activeFilter === c.key ? ' is-active' : '')}
          aria-pressed={activeFilter === c.key}
          onClick={() => chooseFilter(c.key)}
        >
          <span aria-hidden="true">{c.icon}</span> {c.label}
        </button>
      ))}
    </div>
  )

  return (
    <div>
      {message && (
        <p role="status" className="hf-status">{message}</p>
      )}

      {view === 'hikes' && (
        <>
          <h2 className="hf-page-title">Upcoming events</h2>
          {chipRow}
          {upcoming.length === 0 && <p className="hf-empty">No upcoming events right now.</p>}
          {upcoming.filter(matchesFilter).map(hikeCard)}
          {past.filter(matchesFilter).length > 0 && (
            <details className="hf-past">
              <summary>Past events ({past.filter(matchesFilter).length})</summary>
              {past.filter(matchesFilter).map(hikeCard)}
            </details>
          )}
        </>
      )}

      {view === 'my' && (
        <>
          <h2 className="hf-page-title">My events</h2>
          {(mine.length > 0 || myPast.length > 0) && chipRow}
          {mine.length === 0 && myPast.length === 0 ? (
            <div className="hf-empty">
              <p>You haven't joined any events yet.</p>
              <a href="#/hikes">Browse events</a>
            </div>
          ) : (
            <>
              {mine.length === 0 ? (
                <div className="hf-empty">
                  <p>No upcoming events.</p>
                  <a href="#/hikes">Browse events</a>
                </div>
              ) : (
                mine.filter(matchesFilter).map(hikeCard)
              )}
              {myPastShown.length > 0 && (
                <details className="hf-past">
                  <summary>Past events ({myPastShown.length})</summary>
                  {myPastShown.map(hikeCard)}
                </details>
              )}
            </>
          )}
        </>
      )}

      {view === 'organizer' && (
        <>
          <h2 className="hf-page-title">Organizer</h2>
          <p className="hf-banner">Organizer tools - will be restricted to organizers before real use.</p>
          {newHikeOpen ? (
            <NewHikeForm<HikingEvent>
              onCancel={() => setNewHikeOpen(false)}
              onCreated={(hike) => {
                setEvents((prev) => [...prev, hike])
                setNewHikeOpen(false)
                setJustCreatedId(hike.id)
                setExpandedIds((prev) => {
                  const next = new Set(prev)
                  next.add(hike.id)
                  sessionExpanded.set(view, new Set(next))
                  return next
                })
                setMessage('Event created. Add the details below.')
                setActivityFilter('all')
                void loadStats()
                setTimeout(() => {
                  document.getElementById('hike-' + hike.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }, 100)
              }}
            />
          ) : (
            <div className="hf-new-hike-bar">
              <button type="button" className="hf-btn-sm hf-btn-primary" onClick={() => setNewHikeOpen(true)}>
                + New event
              </button>
            </div>
          )}
          {chipRow}
          {upcoming.length === 0 && <p className="hf-empty">No upcoming events.</p>}
          {upcoming.filter(matchesFilter).map(organizerCard)}
        </>
      )}

      {packingEventId && (() => {
        const ev = events.find((e) => e.id === packingEventId)
        if (!ev) return null
        return (
          <WhatToBringModal
            eventId={ev.id}
            title={ev.title}
            eventDateIso={ev.event_date}
            seasonPreset={ev.season_preset}
            bringExtra={ev.bring_extra}
            forecast={forecasts[ev.id] ?? null}
            forecastLoading={forecastsLoading && !(ev.id in forecasts)}
            hiking={getActivity(ev.activity_type).isHiking}
            onClose={() => setPackingEventId(null)}
          />
        )
      })()}
    </div>
  )
}


/** Inline CSS variables carrying the activity accent colour to the card and its date badge. */
function activityAccentStyle(type: string | null | undefined): CSSProperties {
  const a = getActivity(type)
  return { '--hf-act': a.color, '--hf-act-ink': a.ink } as CSSProperties
}

const ATHENS_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Athens',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function DateBlock({ iso, compact = false }: { iso: string; compact?: boolean }) {
  const d = new Date(iso)
  const parts: Record<string, string> = {}
  for (const p of ATHENS_PARTS.formatToParts(d)) parts[p.type] = p.value
  const time = parts.hour + ':' + parts.minute
  const hasTime = !compact && time !== '00:00'
  return (
    <div className={'hf-date' + (compact ? ' hf-date-compact' : '')} aria-label={d.toLocaleString('en-GB', { timeZone: 'Europe/Athens' })}>
      {!compact && <div className="hf-date-wd">{parts.weekday}</div>}
      <div className="hf-date-day">{parts.day}</div>
      <div className="hf-date-mon">{parts.month}</div>
      {hasTime && <div className="hf-date-time">{time}</div>}
    </div>
  )
}

function DifficultyBadge({ level }: { level: string }) {
  const l = (level ?? '').toLowerCase()
  const kind = /easy|beginner|low/.test(l)
    ? 'easy'
    : /moderate|medium|intermediate/.test(l)
      ? 'moderate'
      : /hard|difficult|challenging|expert|strenuous/.test(l)
        ? 'hard'
        : 'other'
  return <span className={'hf-badge hf-badge-' + kind}>{level || 'n/a'}</span>
}


// Public dashboard for one hike: registrations vs minimum, and cars.
function StatusBlock({ s }: { s: EventStats }) {
  const reached = s.registered >= s.min_participants
  // Bar fills up to the minimum and stays full beyond it (the minimum is not a cap).
  const pct = Math.min(100, Math.round((s.registered / Math.max(1, s.min_participants)) * 100))
  const green = '#166534'
  const amber = '#b45309'
  const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
  const cars = carsStillNeeded(s)
  const people = Math.max(0, s.min_participants - s.registered)

  const line1 =
    s.registered === 0
      ? 'No one has joined yet'
      : s.registered + ' joined \u00b7 ' + plural(s.cars_registered, 'car') + ' offered'
  const line2 = reached
    ? 'Minimum of ' + s.min_participants + ' reached, more are welcome' +
      (cars > 0 ? ' \u00b7 ' + plural(cars, 'more car') + ' needed' : '')
    : 'Still needed for the minimum of ' + s.min_participants + ': ' +
      plural(people, people === 1 ? 'person' : 'people').replace(/persons$|peoples$/, 'people') +
      (cars > 0 ? ' and ' + plural(cars, 'car') : ' (enough cars already)')

  return (
    <div className="hf-stats">
      <p className="hf-stats-now">{line1}</p>
      <div className="hf-stats-bar">
        <div style={{ width: pct + '%', backgroundColor: reached ? green : amber }} />
      </div>
      <p className="hf-stats-need" style={{ color: reached && cars === 0 ? green : '#111827' }}>
        {line2}
        {cars > 0 && s.backup_drivers > 0 && (
          <span className="hf-stats-muted">
            {' (' + plural(s.backup_drivers, 'backup car') + ' available)'}
          </span>
        )}
      </p>
    </div>
  )
}

// Organizer: per-hike minimum participants (more people are always welcome).
function MinParticipantsField({
  eventId,
  current,
  onSaved,
}: {
  eventId: string
  current: number
  onSaved: () => Promise<void> | void
}) {
  const [value, setValue] = useState(String(current))
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => setValue(String(current)), [current])

  async function save() {
    const n = Number(value)
    if (!Number.isInteger(n) || n < 1) {
      setNote({ ok: false, text: 'Enter a whole number of 1 or more.' })
      return
    }
    setBusy(true)
    setNote(null)
    try {
      await setEventMinParticipants(eventId, n)
      await onSaved()
      setNote({ ok: true, text: 'Saved. Minimum is now ' + n + ' (more are welcome).' })
    } catch (e) {
      const msg = (e as { message?: string })?.message
      setNote({ ok: false, text: 'Could not save: ' + (msg || 'unknown error') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hf-min-field">
      <label htmlFor={'min-' + eventId}>Minimum participants</label>
      <div className="hf-min-controls">
      <div className="hf-stepper hf-min-stepper">
        <button
          type="button"
          className="hf-stepper-btn"
          aria-label="Decrease minimum participants"
          disabled={!(Number(value) > 1)}
          onClick={() => setValue(String(Math.max(1, (Number.parseInt(value, 10) || 1) - 1)))}
        >
          −
        </button>
        <input
          id={'min-' + eventId}
          type="text"
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button
          type="button"
          className="hf-stepper-btn"
          aria-label="Increase minimum participants"
          onClick={() => setValue(String(Math.max(1, (Number.parseInt(value, 10) || 0) + 1)))}
        >
          +
        </button>
      </div>
      <button
        type="button"
        className="hf-btn-sm hf-min-save"
        onClick={save}
        disabled={busy || value.trim() === String(current)}
      >
        {busy ? 'Saving...' : 'Save'}
      </button>
      </div>
      {note && (
        <p className={note.ok ? 'hf-min-ok' : 'hf-min-err'} role="status">
          {note.text}
        </p>
      )}
    </div>
  )
}

// Organizer: generate or remove fake test participants around Thessaloniki.
function TestParticipantsBox({
  eventId,
  currentMin,
  testCount,
  onChanged,
}: {
  eventId: string
  currentMin: number
  testCount: number
  onChanged: () => Promise<void> | void
}) {
  const [count, setCount] = useState('10')
  const [minReq, setMinReq] = useState(String(currentMin))
  const [cars, setCars] = useState('3')
  const [busy, setBusy] = useState<null | "add" | "remove">(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => setMinReq(String(currentMin)), [currentMin])

  async function handleAdd() {
    const n = Number(count)
    const m = Number(minReq)
    const c = Number(cars)
    if (!Number.isInteger(n) || n < 1 || n > 60) {
      setNote({ ok: false, text: 'Participants must be a whole number between 1 and 60.' })
      return
    }
    if (!Number.isInteger(m) || m < 1 || m > 1000) {
      setNote({ ok: false, text: 'Minimum required must be a whole number of 1 or more.' })
      return
    }
    if (!Number.isInteger(c) || c < 0 || c > n) {
      setNote({ ok: false, text: 'Cars offered must be between 0 and the number of participants.' })
      return
    }
    setBusy('add')
    setNote(null)
    try {
      const res = await addTestParticipants(eventId, n, c, m)
      await onChanged()
      setNote({
        ok: true,
        text: 'Added ' + res.added + ' test participant' + (res.added === 1 ? '' : 's') +
          ' (' + res.drivers + ' car' + (res.drivers === 1 ? '' : 's') + ') around Thessaloniki.' +
          ' Minimum is ' + res.min_participants + ' (more are welcome).',
      })
    } catch (e) {
      const msg = (e as { message?: string })?.message
      setNote({ ok: false, text: 'Could not add test participants: ' + (msg || 'unknown error') })
    } finally {
      setBusy(null)
    }
  }

  async function handleRemove() {
    setBusy('remove')
    setNote(null)
    try {
      const res = await removeTestParticipants(eventId)
      await onChanged()
      setNote({
        ok: true,
        text: 'Removed ' + res.removed + ' test participant' + (res.removed === 1 ? '' : 's') + '.',
      })
    } catch (e) {
      const msg = (e as { message?: string })?.message
      setNote({ ok: false, text: 'Could not remove test participants: ' + (msg || 'unknown error') })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="hf-test-box" aria-label="Test participants">
      <div className="hf-test-head">
        <h4 className="hf-test-title">Test participants</h4>
        {testCount > 0 && (
          <span className="hf-test-count">
            {testCount} test participant{testCount === 1 ? '' : 's'} on this event
          </span>
        )}
      </div>
      <div className="hf-test-grid">
        <div className="hf-test-field">
          <label htmlFor={'tp-count-' + eventId}>Participants</label>
          <input
            id={'tp-count-' + eventId}
            type="number"
            min={1}
            max={60}
            step={1}
            inputMode="numeric"
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </div>
        <div className="hf-test-field">
          <label htmlFor={'tp-min-' + eventId}>Minimum required</label>
          <input
            id={'tp-min-' + eventId}
            type="number"
            min={1}
            max={1000}
            step={1}
            inputMode="numeric"
            value={minReq}
            onChange={(e) => setMinReq(e.target.value)}
          />
        </div>
        <div className="hf-test-field">
          <label htmlFor={'tp-cars-' + eventId}>Cars offered</label>
          <input
            id={'tp-cars-' + eventId}
            type="number"
            min={0}
            max={60}
            step={1}
            inputMode="numeric"
            value={cars}
            onChange={(e) => setCars(e.target.value)}
          />
        </div>
      </div>
      <div className="hf-test-actions">
        <button
          type="button"
          className="hf-btn hf-btn-primary"
          onClick={handleAdd}
          disabled={busy !== null}
        >
          {busy === 'add' ? 'Adding...' : 'Add test participants'}
        </button>
        {testCount > 0 && (
          <button
            type="button"
            className="hf-btn hf-btn-danger"
            onClick={handleRemove}
            disabled={busy !== null}
          >
            {busy === 'remove' ? 'Removing...' : 'Remove test participants'}
          </button>
        )}
      </div>
      {note && (
        <p className={'hf-test-note ' + (note.ok ? 'hf-min-ok' : 'hf-min-err')} role="status">
          {note.text}
        </p>
      )}
    </section>
  )
}

// Incoming/outgoing email ride-with requests and accepted ride group for a joined hike.
function RideLinksBlock({
  links,
  busyId,
  onRespond,
  onCancel,
  onLeave,
}: {
  links: MyRideLinks
  busyId: string | null
  onRespond: (linkId: string, accept: boolean) => void
  onCancel: (linkId: string) => void
  onLeave: () => void
}) {
  const hasAny =
    links.incoming.length > 0 || links.outgoing.length > 0 || links.group.length > 0
  if (!hasAny) return null

  return (
    <div className="hf-links-box">
      {links.group.length > 0 && (
        <div className="hf-link-row hf-link-accepted">
          <span>
            Riding with {links.group.map((m) => m.email).join(', ')}
          </span>
          <button
            type="button"
            className="hf-rlink-btn"
            disabled={busyId !== null}
            onClick={onLeave}
          >
            Leave group
          </button>
        </div>
      )}

      {links.incoming.map((req) => (
        <div key={req.id} className="hf-link-row">
          <span>{req.email} wants to ride with you</span>
          <span className="hf-link-actions">
            <button
              type="button"
              className="hf-rlink-btn hf-rlink-accept"
              disabled={busyId !== null}
              onClick={() => onRespond(req.id, true)}
            >
              Accept
            </button>
            <button
              type="button"
              className="hf-rlink-btn"
              disabled={busyId !== null}
              onClick={() => onRespond(req.id, false)}
            >
              Decline
            </button>
          </span>
        </div>
      ))}

      {links.outgoing.map((req) => (
        <div key={req.id} className="hf-link-row">
          <span>Request sent to {req.email} – waiting</span>
          <button
            type="button"
            className="hf-rlink-btn"
            disabled={busyId !== null}
            onClick={() => onCancel(req.id)}
          >
            Cancel
          </button>
        </div>
      ))}
    </div>
  )
}


function PaymentBanner({
  info,
  busy,
  onMarkPaid,
}: {
  info: MyPaymentInfo
  busy: boolean
  onMarkPaid: (paid: boolean) => void
}) {
  const [copiedField, setCopiedField] = useState<string | null>(null)

  async function copyText(field: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedField(field)
      window.setTimeout(() => {
        setCopiedField((cur) => (cur === field ? null : cur))
      }, 1500)
    } catch {
      // Clipboard API unavailable
    }
  }

  if (info.payment_status === 'confirmed') {
    return (
      <div className="hf-pay-banner hf-pay-banner-confirmed" role="status">
        <span className="hf-pay-status-ok">Payment confirmed</span>
        <span className="hf-pay-amount-muted">{formatEuro(info.amount)}</span>
      </div>
    )
  }

  if (info.payment_status === 'marked_paid') {
    return (
      <div className="hf-pay-banner hf-pay-banner-marked" role="status">
        <div className="hf-pay-marked-row">
          <span className="hf-pay-status-marked">
            Marked as paid, the organizer will confirm
          </span>
          <button
            type="button"
            className="hf-rlink-btn"
            disabled={busy}
            onClick={() => onMarkPaid(false)}
          >
            Undo
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="hf-pay-banner">
      <p className="hf-pay-headline">
        Please pay the {formatEuro(info.amount)} event fee by {formatPayBy(info.pay_by)}
      </p>
      <p className="hf-new-hike-hint">Transport is settled separately with your driver.</p>
      <div className="hf-pay-rows">
        <div className="hf-pay-row">
          <span className="hf-pay-label">IBAN</span>
          <code className="hf-pay-val">{formatIban(info.iban)}</code>
          <button
            type="button"
            className="hf-copy-btn"
            onClick={() => copyText('iban', info.iban)}
          >
            {copiedField === 'iban' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <div className="hf-pay-row">
          <span className="hf-pay-label">IRIS phone</span>
          <code className="hf-pay-val">{info.iris_phone}</code>
          <button
            type="button"
            className="hf-copy-btn"
            onClick={() => copyText('phone', info.iris_phone)}
          >
            {copiedField === 'phone' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <div className="hf-pay-row">
          <span className="hf-pay-label">Reference</span>
          <code className="hf-pay-val">{info.reference}</code>
          <button
            type="button"
            className="hf-copy-btn"
            onClick={() => copyText('ref', info.reference)}
          >
            {copiedField === 'ref' ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <div className="hf-pay-foot">
        <button
          type="button"
          className="hf-btn hf-btn-primary hf-pay-cta"
          disabled={busy}
          onClick={() => onMarkPaid(true)}
        >
          {busy ? 'Saving...' : "I've paid"}
        </button>
      </div>
    </div>
  )
}

function OrganizerPaymentBox({
  eventId,
  defaultAmount,
  refreshKey,
  onPaymentChanged,
}: {
  eventId: string
  defaultAmount?: number | null
  refreshKey: number
  onPaymentChanged: () => void
}) {
  const [overview, setOverview] = useState<PaymentOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [amount, setAmount] = useState(
    defaultAmount != null && defaultAmount > 0 ? String(defaultAmount) : '',
  )
  const [iban, setIban] = useState('')
  const [irisPhone, setIrisPhone] = useState('')
  const [payBy, setPayBy] = useState('')
  const [referencePrefix, setReferencePrefix] = useState('T Digital')
  const [saving, setSaving] = useState(false)
  const [busyRegId, setBusyRegId] = useState<string | null>(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const data = await getPaymentOverview(eventId)
        if (!active) return
        setOverview(data)
        if (data.request) {
          setAmount(String(data.request.amount))
          setIban(data.request.iban)
          setIrisPhone(data.request.iris_phone)
          setPayBy(data.request.pay_by)
          setReferencePrefix(data.request.reference_prefix)
        } else if (defaultAmount != null && defaultAmount > 0) {
          setAmount((prev) => (prev ? prev : String(defaultAmount)))
        }
      } catch (err) {
        if (!active) return
        const msg = (err as { message?: string })?.message
        setNote({ ok: false, text: msg || 'Could not load payment details.' })
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [eventId, refreshKey])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setNote(null)

    const parsedAmount = Number(amount.replace(',', '.'))
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setNote({ ok: false, text: 'Enter an amount greater than 0.' })
      return
    }
    const cleanedIban = iban.replace(/\s+/g, '').toUpperCase()
    if (!/^[A-Z0-9]{15,34}$/.test(cleanedIban)) {
      setNote({ ok: false, text: 'Enter a valid IBAN (15 to 34 letters and numbers).' })
      return
    }
    const phoneDigits = irisPhone.replace(/[^0-9]/g, '')
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      setNote({ ok: false, text: 'Enter a valid IRIS phone number.' })
      return
    }
    if (!payBy) {
      setNote({ ok: false, text: 'Choose a pay-by date.' })
      return
    }

    const wasRequested = Boolean(overview?.request)
    setSaving(true)
    try {
      await setPaymentRequest({
        eventId,
        amount: parsedAmount,
        iban: cleanedIban,
        irisPhone: irisPhone.trim(),
        payBy,
        referencePrefix: referencePrefix.trim() || 'T Digital',
      })
      const refreshed = await getPaymentOverview(eventId)
      setOverview(refreshed)
      if (refreshed.request) {
        setAmount(String(refreshed.request.amount))
        setIban(refreshed.request.iban)
        setIrisPhone(refreshed.request.iris_phone)
        setPayBy(refreshed.request.pay_by)
        setReferencePrefix(refreshed.request.reference_prefix)
      }
      setNote({
        ok: true,
        text: wasRequested ? 'Payment details updated.' : 'Payment request is now live.',
      })
      onPaymentChanged()
    } catch (err) {
      const msg = (err as { message?: string })?.message
      setNote({ ok: false, text: msg || 'Could not save payment details.' })
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmToggle(regId: string, confirmed: boolean) {
    setBusyRegId(regId)
    setNote(null)
    try {
      const refreshed = await setPaymentConfirmed(regId, confirmed)
      setOverview(refreshed)
      onPaymentChanged()
    } catch (err) {
      const msg = (err as { message?: string })?.message
      setNote({ ok: false, text: msg || 'Could not update payment confirmation.' })
    } finally {
      setBusyRegId(null)
    }
  }

  const hasRequest = Boolean(overview?.request)
  const summary = overview?.summary
  const [payOpen, setPayOpen] = useState(false)

  return (
    <div className="hf-pay-box hf-coll-solo">
      <Collapsible
        title="Payment"
        summary={
          hasRequest
            ? summary && summary.total > 0
              ? summary.paid_count + ' of ' + summary.total + ' paid · ' + summary.confirmed_count + ' confirmed'
              : 'Requested'
            : 'Not requested yet'
        }
        open={payOpen}
        onToggle={() => setPayOpen((v) => !v)}
      >
      {hasRequest && summary && summary.total > 0 && (
        <p className="hf-pay-summary">
          {summary.paid_count} of {summary.total} paid ({summary.confirmed_count} confirmed)
        </p>
      )}

      <form onSubmit={handleSave} className="hf-pay-form">
        <div className="hf-pay-grid">
          <div className="hf-pay-field hf-pay-field-sm">
            <label htmlFor={'hf-pay-amount-' + eventId}>Event fee (€)</label>
            <input
              id={'hf-pay-amount-' + eventId}
              type="number"
              step="0.01"
              min="0.01"
              placeholder="15"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="hf-pay-field hf-pay-field-md">
            <label htmlFor={'hf-pay-date-' + eventId}>Pay by</label>
            <EuDateInput
              id={'hf-pay-date-' + eventId}
              value={payBy}
              onChange={setPayBy}
              disabled={saving}
            />
          </div>
          <div className="hf-pay-field hf-pay-field-lg">
            <label htmlFor={'hf-pay-iban-' + eventId}>IBAN</label>
            <input
              id={'hf-pay-iban-' + eventId}
              type="text"
              placeholder="GR16 0110 1250 0000 0000 1230 0695"
              value={iban}
              onChange={(e) => setIban(e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="hf-pay-field hf-pay-field-md">
            <label htmlFor={'hf-pay-phone-' + eventId}>IRIS phone number</label>
            <input
              id={'hf-pay-phone-' + eventId}
              type="tel"
              placeholder="697-123-1234"
              value={irisPhone}
              onChange={(e) => setIrisPhone(e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="hf-pay-field hf-pay-field-md">
            <label htmlFor={'hf-pay-prefix-' + eventId}>Reference prefix</label>
            <input
              id={'hf-pay-prefix-' + eventId}
              type="text"
              placeholder="T Digital"
              value={referencePrefix}
              onChange={(e) => setReferencePrefix(e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <div className="hf-pay-actions">
          <button
            type="submit"
            className="hf-btn hf-btn-primary"
            disabled={saving}
          >
            {saving
              ? 'Saving...'
              : hasRequest
                ? 'Update payment details'
                : 'Request payment'}
          </button>
        </div>
      </form>

      {note && (
        <p className={'hf-test-note ' + (note.ok ? 'hf-min-ok' : 'hf-min-err')}>
          {note.text}
        </p>
      )}

      {!loading && hasRequest && overview && (
        <div className="hf-pay-list-wrap">
          {overview.participants.length === 0 ? (
            <p className="hf-pay-empty">No participants yet.</p>
          ) : (
            <ul className="hf-pay-list">
              {overview.participants.map((p) => {
                const statusLabel =
                  p.payment_status === 'confirmed'
                    ? 'Confirmed'
                    : p.payment_status === 'marked_paid'
                      ? 'Says paid'
                      : 'Not paid'
                const pillClass =
                  p.payment_status === 'confirmed'
                    ? 'hf-pay-pill-confirmed'
                    : p.payment_status === 'marked_paid'
                      ? 'hf-pay-pill-marked'
                      : 'hf-pay-pill-unpaid'
                const isConfirmed = p.payment_status === 'confirmed'
                return (
                  <li key={p.registration_id} className="hf-pay-list-row">
                    <span className="hf-pay-person">{p.name}</span>
                    <span className="hf-pay-list-right">
                      <span className={'hf-pay-pill ' + pillClass}>{statusLabel}</span>
                      <button
                        type="button"
                        className={'hf-rlink-btn' + (isConfirmed ? '' : ' hf-rlink-accept')}
                        disabled={busyRegId !== null}
                        onClick={() => handleConfirmToggle(p.registration_id, !isConfirmed)}
                      >
                        {isConfirmed ? 'Undo' : 'Confirm'}
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
      </Collapsible>
    </div>
  )
}


/** Google Maps driving directions to the trailhead; no origin, so Maps uses the person's location. */
function trailheadDirectionsUrl(event: HikingEvent): string | null {
  const base = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='
  if (event.trailhead_lat != null && event.trailhead_lng != null) {
    return base + event.trailhead_lat + ',' + event.trailhead_lng
  }
  const place = (event.location || '').trim()
  return place ? base + encodeURIComponent(place) : null
}

function HikeDetailsPanel({ event }: { event: HikingEvent }) {
  const hiking = getActivity(event.activity_type).isHiking
  const schedule = Array.isArray(event.schedule) ? event.schedule : []
  const routeLabel =
    event.is_loop === true
      ? 'Circular route'
      : event.is_loop === false
        ? 'One-way / out-and-back'
        : null
  const costLabel =
    event.cost_per_person != null && Number.isFinite(Number(event.cost_per_person))
      ? Number(event.cost_per_person) === 0
        ? 'Free'
        : formatEuro(Number(event.cost_per_person)) + ' per person'
      : null

  const directionsUrl = trailheadDirectionsUrl(event)

  return (
    <div className="hf-details-panel">
      {event.description && <p className="hf-details-desc">{event.description}</p>}

      <dl className="hf-details-meta">
        {(event.meeting_point_label || event.meeting_point_url) && (
          <div className="hf-details-row">
            <dt>Group meets at</dt>
            <dd>
              {event.meeting_point_url ? (
                <a href={event.meeting_point_url} target="_blank" rel="noopener noreferrer">
                  {event.meeting_point_label || 'Open on map'}
                </a>
              ) : (
                event.meeting_point_label
              )}
              <span className="hf-details-hint">Where everyone gathers. Rides are arranged with your driver.</span>
            </dd>
          </div>
        )}
        {hiking && routeLabel && (
          <div className="hf-details-row">
            <dt>Route</dt>
            <dd>{routeLabel}</dd>
          </div>
        )}
        {hiking && event.hiking_time && (
          <div className="hf-details-row">
            <dt>Hiking time</dt>
            <dd>{formatHikingTime(event.hiking_time, event.hiking_time_includes_breaks)}</dd>
          </div>
        )}
        {(event.drive_time || directionsUrl) && (
          <div className="hf-details-row">
            <dt>Drive</dt>
            <dd>
              {formatDriveTimeFrom(event)}
              {event.drive_time && directionsUrl && ' · '}
              {directionsUrl && (
                <a href={directionsUrl} target="_blank" rel="noopener">
                  Directions from you
                </a>
              )}
            </dd>
          </div>
        )}
        {costLabel && (
          <div className="hf-details-row">
            <dt>Event fee</dt>
            <dd><strong>{costLabel}</strong></dd>
          </div>
        )}
        {(costLabel || event.cost_note) && (
          <div className="hf-details-row">
            <dt>Transport</dt>
            <dd>Extra{event.cost_note?.trim() ? ' · ' + event.cost_note.trim() : ''}</dd>
          </div>
        )}
      </dl>

      {schedule.length > 0 && (
        <div className="hf-schedule">
          <h4 className="hf-details-heading">Indicative schedule</h4>
          <ul className="hf-schedule-list">
            {schedule.map((row, idx) => (
              <li key={idx} className="hf-schedule-item">
                {row.time && <span className="hf-schedule-time">{row.time}</span>}
                <span>{row.text}</span>
              </li>
            ))}
          </ul>
          <p className="hf-schedule-note">
            The schedule is indicative and may adjust with weather or pace.
          </p>
        </div>
      )}

      {event.important_note && (
        <div className="hf-callout-important" role="note">
          <strong>Important:</strong> {event.important_note}
        </div>
      )}

      {event.plan_b && (
        <div className="hf-callout-planb" role="note">
          <strong>Plan B:</strong> {event.plan_b}
        </div>
      )}
    </div>
  )
}
