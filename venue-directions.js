const addressLocations = new Map();
let lastRouteRequest = 0;

let lastFallbackGeocode = 0;

async function censusLocation(address) {
  const url = new URL('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress');
  url.search = new URLSearchParams({address, benchmark: 'Public_AR_Current', format: 'json'});
  const response = await fetch(url, {signal: AbortSignal.timeout(4200)});
  if (!response.ok) return null;
  const data = await response.json();
  const match = data.result?.addressMatches?.find(item => item.addressComponents?.state === 'CA');
  const {x, y} = match?.coordinates || {};
  return Number.isFinite(x) && Number.isFinite(y) ? {latitude: y, longitude: x} : null;
}

function comparableName(value) {
  return String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/\bthe\b/g, '').replace(/[^a-z0-9]/g, '');
}

async function mapLocation(venue) {
  const now = Date.now();
  if (now - lastFallbackGeocode < 1000) return null;
  lastFallbackGeocode = now;
  const city = venue.address.split(',').at(-2)?.trim();
  const streetNumber = /^\s*(\d+)/.exec(venue.address)?.[1];
  if (!city || !streetNumber) return null;
  const url = new URL(process.env.PHOTON_SEARCH_URL || 'https://photon.komoot.io/api');
  url.search = new URLSearchParams({q: venue.name + ', ' + city + ', California', limit: '8'});
  const response = await fetch(url, {signal: AbortSignal.timeout(5000)});
  if (!response.ok) return null;
  const data = await response.json();
  const match = data.features?.find(({properties: place, geometry}) =>
    place && geometry?.type === 'Point' && ['CA', 'California'].includes(place.state) &&
    place.countrycode === 'US' && String(place.housenumber) === streetNumber &&
    comparableName(place.city || place.town || place.village) === comparableName(city) &&
    comparableName(place.name) === comparableName(venue.name));
  const [longitude, latitude] = match?.geometry?.coordinates || [];
  return Number.isFinite(longitude) && Number.isFinite(latitude) ? {latitude, longitude} : null;
}

async function locateVenue(venue) {
  if (Number.isFinite(venue.latitude) && Number.isFinite(venue.longitude)) {
    return {latitude: venue.latitude, longitude: venue.longitude};
  }
  const key = venue.id || venue.address;
  if (addressLocations.has(key)) return addressLocations.get(key);
  const location = await censusLocation(venue.address).catch(() => null) ||
    await mapLocation(venue).catch(() => null);
  if (!location) return null;
  if (addressLocations.size >= 100) addressLocations.delete(addressLocations.keys().next().value);
  addressLocations.set(key, location);
  return location;
}

async function handleDirections(req, res, venue, {send, body}) {
  try {
    const destination = await locateVenue(venue);
    if (!destination) return send(res, 404, {error: 'A map pin for this address is unavailable.'});
    if (req.method === 'GET') return send(res, 200, {destination});

    const {latitude, longitude} = (await body(req, 1000)) || {};
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      return send(res, 400, {error: 'A valid starting location is required.'});
    }
    const now = Date.now();
    if (now - lastRouteRequest < 1000) return send(res, 429, {error: 'Please wait a moment and try again.'});
    lastRouteRequest = now;

    const start = longitude.toFixed(3) + ',' + latitude.toFixed(3);
    const end = destination.longitude + ',' + destination.latitude;
    const url = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/' + start + ';' + end + '?steps=true&overview=false';
    const response = await fetch(url, {
      signal: AbortSignal.timeout(7000),
      headers: {'User-Agent': 'REQUESTDROP venue directions (+https://requestline-ylof.onrender.com/venues)'}
    });
    if (!response.ok) return send(res, 503, {error: 'Driving directions are temporarily unavailable.'});
    const data = await response.json();
    const route = data.routes?.[0];
    if (!route) return send(res, 404, {error: 'No driving route was found from your location.'});
    return send(res, 200, {
      distance: route.distance,
      duration: route.duration,
      steps: route.legs.flatMap(leg => leg.steps).map(step => ({
        type: step.maneuver.type,
        modifier: step.maneuver.modifier,
        exit: step.maneuver.exit,
        street: step.name,
        distance: step.distance
      }))
    });
  } catch {
    return send(res, 503, {error: 'Directions are temporarily unavailable. The venue address is shown above.'});
  }
}

module.exports = {handleDirections};
