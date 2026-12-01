const addressLocations = new Map();
let lastRouteRequest = 0;

async function locateVenue(venue) {
  if (Number.isFinite(venue.latitude) && Number.isFinite(venue.longitude)) {
    return {latitude: venue.latitude, longitude: venue.longitude};
  }
  if (addressLocations.has(venue.address)) return addressLocations.get(venue.address);
  const url = new URL('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress');
  url.search = new URLSearchParams({address: venue.address, benchmark: 'Public_AR_Current', format: 'json'});
  const response = await fetch(url, {signal: AbortSignal.timeout(5000)});
  if (!response.ok) return null;
  const data = await response.json();
  const match = data.result?.addressMatches?.find(item => item.addressComponents?.state === 'CA');
  if (!match) return null;
  const {x, y} = match.coordinates;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const location = {latitude: y, longitude: x};
  if (addressLocations.size >= 100) addressLocations.delete(addressLocations.keys().next().value);
  addressLocations.set(venue.address, location);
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
      headers: {'User-Agent': 'REQUESTLINE venue directions (+https://requestline-ylof.onrender.com/venues)'}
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
