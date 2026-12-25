import { useState } from 'react'
import Collapsible from './Collapsible'

type Section = { title: string; items: string[] }

const SECTIONS: Section[] = [
  {
    title: 'Joining an event',
    items: [
      'Open Events, expand an event and press Join.',
      'Choose your ride: "I\'m driving" (and how many passengers you can take), "I need a ride", or "I\'m driving, but no free seats".',
      'If you need a ride and have a car, you can offer to drive if cars are still missing.',
      'Drivers enter where the ride starts, passengers where they can be picked up. Press "Find address", pick the place, then Confirm.',
      'To ride together, enter the other person\'s email under "Ride with a friend". They can Accept or Decline the request.',
      'After joining you can use "Change my details", "Ride with a friend" or "I can\'t make it".',
      'If the event has a Join by date, registration closes after that date.',
      'The minimum number of participants is a minimum. More people are welcome.',
    ],
  },
  {
    title: 'Rides & meeting point',
    items: [
      'When a meeting point is set, the group meets there. Rides are arranged with your driver.',
      'The organizer matches rides. If you joined after the last matching, the organizer will match again.',
      'Passengers see their driver and pickup order. Confirm the exact pickup spot and time with your driver.',
      'Drivers see their pickups in order.',
      '"adds X km" next to a pickup is the extra driving it adds to the driver\'s route (straight-line estimate), not the distance between places.',
      'Transport costs are settled with your driver.',
    ],
  },
  {
    title: 'Payments',
    items: [
      'The event fee is paid to the organizer. Transport is settled separately with your driver.',
      'When the organizer requests payment, you see the amount, Pay by date, IBAN or IRIS phone, and your Reference.',
      'Use the Reference shown when you pay, then press "I\'ve paid".',
      'The organizer confirms your payment. The status goes from Not paid to Says paid to Confirmed.',
    ],
  },
  {
    title: 'For organizers',
    items: [
      'In the Organizer tab, press "+ New event". Pick the activity, date, place and minimum participants, then "Create event".',
      'Fill in the details sections (Route or About, Group meeting point & drive, Costs, Schedule, Notes & what to bring) and press "Save details".',
      '"Join by" is at the top of the details. Registration closes after that date. Leave it empty to keep registration open.',
      'Set the Minimum participants and press Save.',
      'Press "Match rides" after Join by closes, and again if people join, cancel or change rides. Ideally do it before you request payment.',
      'In Payments, enter the fee, Pay by date and your IBAN or IRIS phone, then press "Request payment". Press "Confirm" when someone has paid.',
      '"Cancel event" and "Delete" are at the top right of the event card. Delete only works while no one has joined.',
    ],
  },
]

/** Help page (#/help): short collapsed sections. */
export default function HelpPage() {
  return (
    <div className="hf-help">
      <h2 className="hf-help-title">Help</h2>
      <div className="hf-coll-stack hf-help-list">
        {SECTIONS.map((s) => (
          <HelpSection key={s.title} section={s} />
        ))}
      </div>
    </div>
  )
}

function HelpSection({ section }: { section: Section }) {
  const [open, setOpen] = useState(false)
  return (
    <Collapsible title={section.title} open={open} onToggle={() => setOpen((v) => !v)} closedLabel="Show">
      <ul className="hf-help-bullets">
        {section.items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </Collapsible>
  )
}
