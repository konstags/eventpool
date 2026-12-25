// Address lookup via OpenStreetMap Nominatim.
// Note: browsers do not allow scripts to set the User-Agent header, so the
// browser's default User-Agent and Referer identify the request.

export interface AddressCandidate {
  id: string
  lat: number
  lng: number
  label: string
  displayName: string
}

interface NominatimResult {
  place_id?: number
  lat: string
  lon: string
  display_name: string
  name?: string
  address?: Record<string, string>
}

// Short readable label: road + house number, suburb/town, postcode.
function buildLabel(result: NominatimResult): string {
  const a = result.address ?? {}
  const road = a.road ?? a.pedestrian ?? a.footway ?? a.path
  const street = road
    ? road + (a.house_number ? ' ' + a.house_number : '')
    : result.name || ''
  const area =
    a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district ??
    a.village ?? a.town ?? a.municipality
  const town = a.city ?? a.town ?? a.municipality ?? a.county
  const country = a.country

  const parts: string[] = []
  const add = (value: string | undefined) => {
    if (value && !parts.includes(value)) parts.push(value)
  }
  add(street)
  add(area)
  add(town)
  add(a.postcode)
  add(country)

  return parts.length > 0 ? parts.join(', ') : result.display_name
}

// Returns up to 5 candidate places for an address (worldwide search).
export async function searchAddresses(
  address: string
): Promise<AddressCandidate[]> {
  const url =
    'https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=' +
    encodeURIComponent(address)

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw new Error(
      'The address lookup service is unavailable right now. Please try again in a moment.'
    )
  }

  const results = (await response.json()) as NominatimResult[]
  if (!Array.isArray(results)) return []

  const candidates: AddressCandidate[] = []
  results.forEach((result, index) => {
    const lat = Number(result.lat)
    const lng = Number(result.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
    candidates.push({
      id: String(result.place_id ?? index) + '-' + index,
      lat,
      lng,
      label: buildLabel(result),
      displayName: result.display_name,
    })
  })
  return candidates
}
