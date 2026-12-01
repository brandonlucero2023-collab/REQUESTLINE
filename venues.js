const {createHash} = require('node:crypto');

// Venue-published public business information. These profiles are independent of venue ownership.
const featuredVenues = [
  {name: 'Broken Shaker', address: '416 W. 8th St., Los Angeles, CA 90014', category: 'Rooftop bar', source: 'https://freehandhotels.com/los-angeles/broken-shaker/'},
  {name: 'Stag Bar + Kitchen', address: '121 McFadden Place, Newport Beach, CA 92663', category: 'Bar and restaurant', source: 'https://www.stagbar.com/'},
  {name: 'Coco Palm Restaurant', address: '1600 Fairplex Dr., Pomona, CA 91768', category: 'Restaurant and event venue', source: 'https://www.cocopalmrestaurant.com/location/pomona-ca'},
  {name: 'Fox Theater Pomona', address: '301 South Garey Avenue, Pomona, CA 91766', category: 'Concert venue', source: 'https://www.foxpomona.com/directions-parking'},
  {name: 'The Glass House', address: '200 W. Second St., Pomona, CA 91766', category: 'Concert venue', source: 'https://theglasshouse.us/'},
  {name: 'Whisky a Go Go', address: '8901 W. Sunset Blvd., West Hollywood, CA 90069', category: 'Live music venue', source: 'https://www.whiskyagogo.com/contact/'},
  {name: 'Rude Dog Bar & Grill', address: '114 N Citrus Ave, Covina, CA 91723', category: 'Sports bar', source: 'https://go2rudedogs.com/contact/', aliases: 'Rude Dogs'},
  {name: 'Bodega Bar & Grill', address: '201 N Citrus Ave, Covina, CA 91723', category: 'Bar and restaurant', source: 'https://www.bodegabarandgrill.com/'},
  {name: 'Buffalo Wild Wings', address: '2548 E Workman Ave, West Covina, CA 91791', category: 'Sports bar', source: 'https://www.buffalowildwings.com/locations/us/ca/west-covina/2548-east-workman-avenue/sports-bar-687/', aliases: 'B Dubs BDubs BWW'}
].map(venue => ({
  ...venue,
  id: createHash('sha256').update('requestline-venue:' + venue.name + '|' + venue.address).digest('hex').slice(0, 48)
}));
const venueIdentity = venue => (venue.name + ' ' + venue.address).toLowerCase().replace(/[^a-z0-9]/g, '');

function listVenues(state) {
  const saved = state.venues || [];
  const savedIdentities = new Set(saved.map(venueIdentity));
  return [...saved, ...featuredVenues.filter(venue => !savedIdentities.has(venueIdentity(venue)))];
}

const listRoster = state => state.venueRoster || [];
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
  const roster = listRoster(state).filter(entry => entry.venueId === venue.id).flatMap(entry => {
    const dj = state.djs.find(profile => profile.id === entry.djId);
    return dj ? [{name: dj.name, slug: dj.slug, headline: dj.profile?.headline || ''}] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
  return {venue, roster, active: sets.find(set => set.start <= now) || null, upcoming: sets.filter(set => set.start > now).slice(0, 12)};
}

async function handleVenues(req, res, path, state, {auth, body, send, saveState, token}) {
  const method = req.method;
  const venueId = /^\/api\/venues\/([a-f0-9]{48})$/.exec(path)?.[1];
  const rosterVenueId = /^\/api\/venues\/([a-f0-9]{48})\/roster$/.exec(path)?.[1];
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
    const viewer = auth(req);
    return send(res, 200, {
      ...venueSnapshot(state, venue, now),
      signedIn: Boolean(viewer),
      joined: Boolean(viewer && listRoster(state).some(entry => entry.venueId === venue.id && entry.djId === viewer.id))
    });
  }

  const dj = auth(req);
  if (!dj) return send(res, 401, {error: 'Sign in as a DJ to join a venue roster or manage sets'});
  if (rosterVenueId && (method === 'POST' || method === 'DELETE')) {
    if (!venues.some(venue => venue.id === rosterVenueId)) return send(res, 404, {error: 'Venue not found'});
    const roster = listRoster(state);
    const isMember = entry => entry.venueId === rosterVenueId && entry.djId === dj.id;
    const joined = method === 'POST';
    if (roster.some(isMember) !== joined) {
      const next = joined ? [...roster, {venueId: rosterVenueId, djId: dj.id}] : roster.filter(entry => !isMember(entry));
      await saveState({...state, venueRoster: next});
    }
    return send(res, 200, {joined});
  }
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
      venueIdentity(item) === venueIdentity({name, address}));
    if (existing) return send(res, 200, {venue: existing});
    const venue = {id: token(), name, address, ...(googlePlaceId ? {googlePlaceId} : {})};
    await saveState({...state, venues: [...(state.venues || []), venue]});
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

module.exports = {handleVenues, venueForRequest, listVenues, featuredVenues};
