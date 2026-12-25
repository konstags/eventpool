import { useEffect } from 'react'
import DetourInfo from './DetourInfo'
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Polyline,
  Popup,
  Tooltip,
  useMap,
} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type { LatLngBoundsExpression, LatLngExpression } from 'leaflet'

export interface OrgPoint {
  pickup_address: string | null
  lat: number | null
  lng: number | null
  group_num?: number | null
  unmatched_reason?: 'no_seats' | 'no_car_on_way' | null
}

export interface OrgPassenger extends OrgPoint {
  pickup_order: number
  detour_km: number | string | null
  detour_min?: number | null
  opposite_direction?: boolean
  far_pickup_warning?: boolean
}

export interface OrgCar {
  driver_registration_id: string
  start_address: string | null
  lat: number | null
  lng: number | null
  seats: number
  group_num?: number | null
  passengers: OrgPassenger[]
}

export interface EventCarpools {
  event_id: string
  title: string
  matching_done: boolean
  trailhead: { location: string; lat: number | null; lng: number | null }
  cars: OrgCar[]
  unmatched: OrgPoint[]
  summary: {
    drivers: number
    passengers: number
    cars_used: number
    passengers_matched: number
    unmatched_count: number
    seats_missing: number
    total_seats: number
    spare_seats: number
  }
}

const CAR_COLORS = [
  '#166534',
  '#1d4ed8',
  '#b91c1c',
  '#7e22ce',
  '#c2410c',
  '#0f766e',
  '#be185d',
  '#4d7c0f',
]

function carColor(index: number): string {
  return CAR_COLORS[index % CAR_COLORS.length]
}

function hasCoords(p: { lat: number | null; lng: number | null }): p is { lat: number; lng: number } {
  return typeof p.lat === 'number' && typeof p.lng === 'number'
}

// Short label: the address as entered, trimmed to its first two comma parts.
function shortLabel(address: string | null | undefined): string {
  if (!address) return 'Address not given'
  return address
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(', ')
}

function km(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return ''
  const n = Number(value)
  return Number.isFinite(n) ? 'adds ' + n.toFixed(1) + ' km' : ''
}

function FitBounds({ points }: { points: LatLngExpression[] }) {
  const map = useMap()
  const key = JSON.stringify(points)

  useEffect(() => {
    const pts = JSON.parse(key) as LatLngExpression[]
    if (pts.length === 0) return
    if (pts.length === 1) {
      map.setView(pts[0], 13)
      return
    }
    map.fitBounds(pts as LatLngBoundsExpression, { padding: [30, 30] })
  }, [map, key])

  return null
}

export default function OrganizerView({ data }: { data: EventCarpools }) {
  const points: LatLngExpression[] = []
  const addPoint = (p: { lat: number | null; lng: number | null }) => {
    if (hasCoords(p)) points.push([p.lat, p.lng])
  }

  addPoint(data.trailhead)
  data.cars.forEach((car) => {
    addPoint(car)
    car.passengers.forEach(addPoint)
  })
  data.unmatched.forEach(addPoint)

  const s = data.summary
  const center: LatLngExpression =
    points.length > 0 ? points[0] : [40.6401, 22.9444]

  return (
    <div style={{ marginTop: '10px' }}>
      <p style={{ fontWeight: 600 }}>
        {!data.matching_done
          ? 'Rides have not been matched for this event yet.'
          : s.cars_used + ' car' + (s.cars_used === 1 ? '' : 's') + ', ' +
            s.passengers_matched + ' of ' + s.passengers + ' passengers matched' +
            (s.unmatched_count > 0
              ? ', ' + s.unmatched_count + ' without a ride (' + s.seats_missing + ' seat' +
                (s.seats_missing === 1 ? '' : 's') + ' missing)'
              : ', everyone has a ride') +
            ' (' + s.spare_seats + ' spare seat' + (s.spare_seats === 1 ? '' : 's') +
            ' of ' + s.total_seats + ')'}
      </p>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '16px',
          alignItems: 'flex-start',
        }}
      >
        <div
          style={{
            flex: '1 1 380px',
            height: '400px',
            borderRadius: '8px',
            overflow: 'hidden',
            border: '1px solid #ddd',
          }}
        >
          <MapContainer
            center={center}
            zoom={12}
            scrollWheelZoom={false}
            style={{ height: '100%', width: '100%' }}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <FitBounds points={points} />

            {/* Trailhead */}
            {hasCoords(data.trailhead) && (
              <CircleMarker
                center={[data.trailhead.lat, data.trailhead.lng]}
                radius={11}
                pathOptions={{ color: '#111827', fillColor: '#facc15', fillOpacity: 1, weight: 3 }}
              >
                <Popup>Trailhead: {data.trailhead.location}</Popup>
                <Tooltip permanent direction="top">Trailhead</Tooltip>
              </CircleMarker>
            )}

            {/* Cars */}
            {data.cars.map((car, index) => {
              const color = carColor(index)
              const route: LatLngExpression[] = []
              if (hasCoords(car)) route.push([car.lat, car.lng])
              car.passengers.forEach((p) => {
                if (hasCoords(p)) route.push([p.lat, p.lng])
              })
              if (hasCoords(data.trailhead)) {
                route.push([data.trailhead.lat, data.trailhead.lng])
              }

              return (
                <span key={car.driver_registration_id}>
                  {car.passengers.length > 0 && route.length > 1 && (
                    <Polyline positions={route} pathOptions={{ color, weight: 4, opacity: 0.8 }} />
                  )}

                  {hasCoords(car) && (
                    <CircleMarker
                      center={[car.lat, car.lng]}
                      radius={10}
                      pathOptions={{ color, fillColor: color, fillOpacity: 0.9, weight: 2 }}
                    >
                      <Popup>
                        Car {index + 1} driver starts from {shortLabel(car.start_address)} ({car.seats} seat
                        {car.seats === 1 ? '' : 's'})
                      </Popup>
                      <Tooltip permanent direction="center" className="car-driver-label">
                        <span style={{ color: '#fff', fontWeight: 700 }}>D{index + 1}</span>
                      </Tooltip>
                    </CircleMarker>
                  )}

                  {car.passengers.map((p) =>
                    hasCoords(p) ? (
                      <CircleMarker
                        key={p.pickup_order}
                        center={[p.lat, p.lng]}
                        radius={9}
                        pathOptions={{ color, fillColor: '#fff', fillOpacity: 1, weight: 3 }}
                      >
                        <Popup>
                          Car {index + 1}, pickup {p.pickup_order}: {shortLabel(p.pickup_address)}
                          {km(p.detour_km) ? ' (' + km(p.detour_km) + ')' : ''}
                        </Popup>
                        <Tooltip permanent direction="center">
                          <span style={{ fontWeight: 700 }}>{p.pickup_order}</span>
                        </Tooltip>
                      </CircleMarker>
                    ) : null
                  )}
                </span>
              )
            })}

            {/* Unmatched passengers */}
            {data.unmatched.map((p, i) =>
              hasCoords(p) ? (
                <CircleMarker
                  key={'unmatched-' + i}
                  center={[p.lat, p.lng]}
                  radius={9}
                  pathOptions={{ color: '#4b5563', fillColor: '#9ca3af', fillOpacity: 0.9, weight: 2 }}
                >
                  <Popup>No ride yet: {shortLabel(p.pickup_address)}</Popup>
                  <Tooltip permanent direction="top">No ride</Tooltip>
                </CircleMarker>
              ) : null
            )}
          </MapContainer>
        </div>

        {/* List per car */}
        <div style={{ flex: '1 1 260px' }}>
          {data.cars.some((car) => car.passengers.some((p) => km(p.detour_km))) && (
            <p className="hf-detour-legend">
              "adds X km" = extra driving for a pickup <DetourInfo />
            </p>
          )}
          {data.cars.map((car, index) => (
            <div key={car.driver_registration_id} style={{ marginBottom: '10px' }}>
              <p style={{ margin: 0, fontWeight: 600, color: carColor(index) }}>
                Car {index + 1}: driver from {shortLabel(car.start_address)}, {car.seats} seat
                {car.seats === 1 ? '' : 's'}
                {car.passengers.length === 0 ? ' (no passengers)' : ''}
                {car.group_num != null && (
                  <span className="hf-group-tag">Group {car.group_num}</span>
                )}
              </p>
              {car.passengers.length > 0 && (
                <ol style={{ margin: '4px 0 0', paddingLeft: '22px' }}>
                  {car.passengers.map((p) => (
                    <li key={p.pickup_order}>
                      {shortLabel(p.pickup_address)}
                      {km(p.detour_km) ? ' (' + km(p.detour_km) + ')' : ''}
                      {p.far_pickup_warning && (
                        <span className="hf-detour-tag">
                          {'+' + p.detour_min + ' min detour' + (p.opposite_direction ? ' · opposite' : '')}
                        </span>
                      )}
                      {p.group_num != null && (
                        <span className="hf-group-tag">Group {p.group_num}</span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}

          {data.unmatched.length > 0 && (
            <div>
              <p style={{ margin: 0, fontWeight: 600, color: '#4b5563' }}>
                Without a ride ({data.unmatched.length}):
              </p>
              <ul style={{ margin: '4px 0 0', paddingLeft: '22px' }}>
                {data.unmatched.map((p, i) => (
                  <li key={i}>
                    {shortLabel(p.pickup_address)}
                    {p.unmatched_reason === 'no_car_on_way'
                      ? ': no car on the way'
                      : p.unmatched_reason === 'no_seats'
                        ? ': no free seats'
                        : ''}
                    {p.group_num != null && (
                      <span className="hf-group-tag">Group {p.group_num}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
