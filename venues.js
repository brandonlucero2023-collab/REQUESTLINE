const listVenues = state => state.venues || [];
const listSets = state => state.venueSets || [];

function venueForRequest(state, dj, setId, now) {
  const set = listSets(state).find(item => item.id === setId && item.djId === dj.id && item.start <= now && now < item.end);
  return set && listVenues(state).find(venue => venue.id === set.venueId);
}

function venueSnapshot(state, venue, now) {
  const sets = listSets(state).filter(set => set.venueId === venue.id && set.end > now)
    .sort((a, b) => a.start - b.start).flatMap(set => {
      const dj = state.djs.find(profile => profile.id === set.djId);
      return dj ? [{id: set.id, start: set.start, end: set.end, dj: {name: dj.name, slug: dj.slug}}] : [];
    });
  return {venue, active: sets.find(set => set.start <= now) || null, upcoming: sets.filter(set => set.start > now).slice(0, 12)};
}

async function handleVenues(req, res, path, state, {auth, body, send, saveState, token}) {
  const method = req.method;
  const venueId = /^\/api\/venues\/([a-f0-9]{48})$/.exec(path)?.[1];
  const setId = /^\/api\/venue-sets\/([a-f0-9]{48})$/.exec(path)?.[1];
  const venues = listVenues(state);
  const sets = listSets(state);
  const now = Date.now();

  if (method === 'GET' && path === '/api/venues') {
    return send(res, 200, {venues: [...venues].sort((a, b) => a.name.localeCompare(b.name))});
  }
  if (method === 'GET' && venueId) {
    const venue = venues.find(item => item.id === venueId);
    if (!venue) return send(res, 404, {error: 'Venue not found'});
    return send(res, 200, venueSnapshot(state, venue, now));
  }

  const dj = auth(req);
  if (!dj) return send(res, 401, {error: 'Sign in as a DJ to manage venue sets'});
  if (method === 'POST' && path === '/api/venues') {
    const input = await body(req);
    const name = String(input.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const address = String(input.address || '').trim().replace(/\s+/g, ' ').slice(0, 160);
    if (!name || !address) return send(res, 400, {error: 'Enter the venue name and street address'});
    const california = /(?:[ ,]CA|,\s*California)(?:\s+\d{5}(?:-\d{4})?)?(?:,?\s+(?:US|USA|United States(?: of America)?))?$/i;
    if (!california.test(address)) return send(res, 400, {error: 'Enter a California street address and include CA as the state'});
    const googlePlaceId = input.googlePlaceId;
    if (googlePlaceId !== undefined && (typeof googlePlaceId !== 'string' || !/^[A-Za-z0-9_-]{1,250}$/.test(googlePlaceId))) {
      return send(res, 400, {error: 'Choose the Google Maps listing again'});
    }
    const existing = venues.find(item => (googlePlaceId && item.googlePlaceId === googlePlaceId) ||
      (item.name.toLowerCase() === name.toLowerCase() && item.address.toLowerCase() === address.toLowerCase()));
    if (existing) return send(res, 200, {venue: existing});
    const venue = {id: token(), name, address, ...(googlePlaceId ? {googlePlaceId} : {})};
    await saveState({...state, venues: [...venues, venue]});
    return send(res, 201, {venue});
  }

  if (method === 'GET' && path === '/api/venue-sets') {
    const ownSets = sets.filter(set => set.djId === dj.id && set.end > now).sort((a, b) => a.start - b.start);
    return send(res, 200, {sets: ownSets.map(set => ({...set, venue: venues.find(venue => venue.id === set.venueId)}))});
  }
  if (method === 'POST' && path === '/api/venue-sets') {
    const input = await body(req);
    if (!venues.some(venue => venue.id === input.venueId)) return send(res, 404, {error: 'Choose a venue from the directory'});
    const {start, end} = input;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= now || end <= start ||
        end - start > 86400000 || start > now + 366 * 86400000) {
      return send(res, 400, {error: 'Enter a set ending in the future, lasting up to 24 hours, and starting within a year'});
    }
    const existing = sets.find(set => set.djId === dj.id && set.venueId === input.venueId && set.start === start && set.end === end);
    if (existing) return send(res, 200, {set: existing});
    const overlap = sets.find(set => set.start < end && start < set.end && (set.venueId === input.venueId || set.djId === dj.id));
    if (overlap) return send(res, 409, {error: overlap.djId === dj.id ? 'You already have a set during that time' : 'Another DJ is registered at this venue during that time'});
    const set = {id: token(), venueId: input.venueId, djId: dj.id, start, end};
    await saveState({...state, venueSets: [...sets, set]});
    return send(res, 201, {set});
  }
  if (method === 'DELETE' && setId) {
    if (!sets.some(set => set.id === setId && set.djId === dj.id)) return send(res, 404, {error: 'Set not found'});
    await saveState({...state, venueSets: sets.filter(set => set.id !== setId)});
    return send(res, 200, {ok: true});
  }
  return send(res, 404, {error: 'Venue action not found'});
}

module.exports = {handleVenues, venueForRequest};
