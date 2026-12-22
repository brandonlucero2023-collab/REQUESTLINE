const element = id => document.getElementById(id);
const pageParams = new URLSearchParams(location.search);
const djCatalog = location.pathname === '/djs';
const pageVenue = pageParams.get('venue');
const mapPlace = pageParams.get('place');
const mapPlaceToRegister = pageParams.get('linkPlace');
const preselectedVenue = pageParams.get('select');
const guestActions = {
  book: ['Book the DJ', 'guestBooking'],
  request: ['Request a Song', 'songPanel'],
  birthday: ['Send a birthday shout-out', 'birthdayPanel'],
  tip: ['Tip the DJ', 'guestTip']
};
const guestAction = Object.hasOwn(guestActions, pageParams.get('action')) ? pageParams.get('action') : null;
const isRequestAction = guestAction === 'request' || guestAction === 'birthday';
const session = localStorage.getItem('rl_token') || sessionStorage.getItem('rl_token');
const status = element('venueStatus');
const search = element('venueFilter');
const timeFormat = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
const showTimes = set => timeFormat.format(set.start) + ' – ' + timeFormat.format(set.end);
let venues = [];
let selected;
let linkedGooglePlaceId;
let activeBrowse = 'nearby';
let abcResults = [];
let abcSearching = false;
let californiaTotal = 0;
let californiaOffset = null;
let californiaError = '';
let historyVenues = [];
const venueTimeZone = 'America/Los_Angeles';
const lineupDay = new Intl.DateTimeFormat('en-US', {weekday: 'long', month: 'long', day: 'numeric', timeZone: venueTimeZone});
const lineupTime = new Intl.DateTimeFormat('en-US', {hour: 'numeric', minute: '2-digit', timeZone: venueTimeZone});
let favorites = loadVenueHistory('rl_venue_favorites');
let recentVenues = loadVenueHistory('rl_venue_recent');

function loadVenueHistory(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveVenueHistory(key, ids) {
  try { localStorage.setItem(key, JSON.stringify(ids)); } catch {}
}

function listDistance(venue) {
  if (!searchOrigin || !Number.isFinite(venue.latitude) || !Number.isFinite(venue.longitude)) return Infinity;
  const rad = degrees => degrees * Math.PI / 180;
  const dLat = rad(venue.latitude - searchOrigin.latitude);
  const dLon = rad(venue.longitude - searchOrigin.longitude);
  const sum = Math.sin(dLat / 2) ** 2 + Math.cos(rad(searchOrigin.latitude)) * Math.cos(rad(venue.latitude)) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(sum)));
}

function setFavoriteLabel(button, venue) {
  const saved = favorites.includes(venue.id);
  button.textContent = saved ? '♥' : '☆';
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', (saved ? 'Remove from favorites: ' : 'Save to favorites: ') + venue.name);
}

function toggleFavorite(venue) {
  favorites = favorites.includes(venue.id) ? favorites.filter(id => id !== venue.id) : [venue.id, ...favorites].slice(0, 200);
  saveVenueHistory('rl_venue_favorites', favorites);
}

async function venueApi(path, method = 'GET', body) {
  const response = await fetch(path, {
    method,
    headers: {
      ...(session ? {Authorization: 'Bearer ' + session} : {}),
      ...(body ? {'Content-Type': 'application/json'} : {})
    },
    ...(body ? {body: JSON.stringify(body)} : {})
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed');
  return result;
}

function venueUrl(id) {
  const url = new URL('/venues', location.origin);
  url.searchParams.set('venue', id);
  if (guestAction) url.searchParams.set('action', guestAction);
  return url;
}

function guestDJUrl(slug, setId, action = guestAction) {
  const params = new URLSearchParams({dj: slug});
  if (setId) params.set('set', setId);
  return '/?' + params + (action ? '#' + guestActions[action][1] : '');
}

function addText(container, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  container.append(node);
  return node;
}

function googleMapsLink(container, query, placeId) {
  if (!container) return;
  container.replaceChildren();
  const params = new URLSearchParams({api: '1', query});
  if (placeId) params.set('query_place_id', placeId);
  const link = addText(container, 'a', 'Open in Google Maps');
  link.className = 'venue-action secondary';
  link.href = 'https://www.google.com/maps/search/?' + params;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
}

function mapProfileUrl(placeId) {
  return '/venues?' + new URLSearchParams({place: placeId, ...(guestAction ? {action: guestAction} : {})});
}

function listingIdentity(place) {
  return (place.name + ' ' + place.address).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function listingProfileUrl(place, fromGoogle) {
  const venue = fromGoogle
    ? venues.find(item => item.googlePlaceId === place.id)
    : venues.find(item => item.id === place.id || listingIdentity(item) === listingIdentity(place));
  return venue || place.abcTypes ? venueUrl((venue || place).id).href : fromGoogle ? mapProfileUrl(place.id) : '/venues';
}

function googleCredits(container, credits) {
  for (const credit of credits || []) {
    if (!credit.provider) continue;
    const attribution = addText(container, 'small', credit.provider);
    if (/^https?:\/\//i.test(credit.providerUri || '')) {
      const link = addText(attribution, 'a', ' · Source');
      link.href = credit.providerUri;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  }
}

const suggestionBox = element('placeSuggestions');
const suggestionRows = element('suggestionRows');
const nearbyButton = element('nearbyPlaces');
const locationStatus = element('locationStatus');
let suggestionTimer;
let suggestionVersion = 0;
let searchOrigin;

function hideSuggestions() {
  clearTimeout(suggestionTimer);
  suggestionVersion++;
  suggestionBox.hidden = true;
}

function registeredMatches(term) {
  const words = term.toLowerCase().split(/\s+/);
  return venues.filter(venue => {
    const text = [venue.name, venue.address, venue.category, venue.aliases].filter(Boolean).join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
}

function drawSuggestions(places, provider) {
  const known = new Set(venues.map(place => listingIdentity(place)));
  const remote = provider === 'google'
    ? places.filter(place => !known.has(listingIdentity(place)) && !venues.some(venue => venue.googlePlaceId === place.id))
    : [];
  suggestionRows.replaceChildren();
  element('suggestionCredit').hidden = !remote.length;
  for (const item of remote) {
    const link = addText(suggestionRows, 'a', '');
    link.className = 'place-suggestion';
    link.href = listingProfileUrl(item, true);
    addText(link, 'strong', item.name);
    addText(link, 'span', item.address);
    if (Number.isFinite(item.distance)) addText(link, 'span', (item.distance / 1609.344).toFixed(1) + ' mi away');
  }
  suggestionBox.hidden = !remote.length;
}

async function loadCaliforniaVenues(offset = 0) {
  if (activeBrowse !== 'california') return;
  const version = suggestionVersion;
  abcSearching = true;
  californiaError = '';
  showVenueResults();
  try {
    const query = new URLSearchParams({
      q: search.value.trim(), category: element('californiaCategory').value, offset
    });
    const result = await venueApi('/api/california-venues?' + query);
    if (version !== suggestionVersion) return;
    abcResults = offset ? [...abcResults, ...result.venues] : result.venues;
    californiaTotal = result.total;
    californiaOffset = result.nextOffset;
  } catch (error) {
    if (version === suggestionVersion) californiaError = error.message;
  } finally {
    if (version === suggestionVersion) {
      abcSearching = false;
      showVenueResults();
    }
  }
}

element('californiaCategory').onchange = scheduleSuggestions;
element('moreCaliforniaVenues').onclick = () => loadCaliforniaVenues(californiaOffset);

function scheduleSuggestions() {
  hideSuggestions();
  abcResults = [];
  const term = search.value.trim();
  if (activeBrowse === 'california') {
    californiaTotal = 0;
    californiaOffset = null;
    californiaError = '';
    abcSearching = true;
    showVenueResults();
    suggestionTimer = setTimeout(() => loadCaliforniaVenues(), 260);
    return;
  }
  abcSearching = activeBrowse === 'nearby' && term.length >= 3;
  showVenueResults();
  if (!abcSearching) return;
  const version = suggestionVersion;
  suggestionTimer = setTimeout(async () => {
    try {
      const result = await venueApi('/api/place-suggestions', 'POST', {
        query: term,
        origin: searchOrigin
      });
      if (version !== suggestionVersion) return;
      abcResults = result.localPlaces || [];
      drawSuggestions(result.places, result.provider);
    } catch {
      // Registered venue matches and the full search are still available.
    } finally {
      if (version === suggestionVersion) {
        abcSearching = false;
        showVenueResults();
      }
    }
  }, 420);
}

nearbyButton.onclick = () => {
  if (!navigator.geolocation) {
    locationStatus.textContent = 'Location is unavailable. Add a city to your search.';
    return;
  }
  nearbyButton.disabled = true;
  nearbyButton.hidden = true;
  locationStatus.textContent = 'Getting your location…';
  navigator.geolocation.getCurrentPosition(({coords}) => {
    searchOrigin = {
      latitude: Math.round(coords.latitude * 1000) / 1000,
      longitude: Math.round(coords.longitude * 1000) / 1000
    };
    locationStatus.textContent = 'Sorting mapped venues by distance.';
    changeBrowse('nearby');
  }, () => {
    nearbyButton.disabled = false;
    nearbyButton.hidden = false;
    locationStatus.textContent = 'Location could not be accessed. Add a city to your search.';
  }, {enableHighAccuracy: false, maximumAge: 60000, timeout: 7000});
};

search.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideSuggestions();
  if (event.key === 'ArrowDown') {
    const first = !suggestionBox.hidden ? suggestionRows.querySelector('a') : element('venueBrowseRows').querySelector('a');
    if (first) {
      event.preventDefault();
      first.focus();
    }
  }
});

const mapSearchForm = element('mapSearchForm');
if (mapSearchForm) mapSearchForm.onsubmit = async event => {
  event.preventDefault();
  if (activeBrowse === 'california') {
    scheduleSuggestions();
    return;
  }
  if (activeBrowse !== 'nearby') changeBrowse('nearby');
  hideSuggestions();
  const version = suggestionVersion;
  const term = search.value.trim();
  const searchButton = event.currentTarget.querySelector('button[type="submit"]');
  const region = element('mapSearchResults');
  const message = element('mapSearchStatus');
  const fallback = element('mapMatches');
  const googleGroup = element('googleResultGroup');
  const googleMatches = element('googleMatches');
  region.hidden = false;
  googleGroup.hidden = true;
  fallback.replaceChildren();
  googleMatches.replaceChildren();
  googleMapsLink(element('mapAppLinks'), term + ', California, USA');
  message.textContent = 'Searching California venues…';
  searchButton.disabled = true;
  try {
    const {places, provider, localPlaces} = await venueApi('/api/place-search?' + new URLSearchParams({q: term}));
    if (version !== suggestionVersion) return;
    abcSearching = false;
    abcResults = localPlaces || [];
    showVenueResults();
    const fromGoogle = provider === 'google';
    message.textContent = fromGoogle
      ? (places.length ? 'California matches' : 'No California match found. Try the full venue name and city.')
      : (provider === 'busy' ? 'Try again in a moment or open Google Maps.' : 'Open Google Maps for live listings.');
    googleGroup.hidden = !fromGoogle || !places.length;
    if (!fromGoogle && places.length) addText(fallback, 'h2', 'Verified local listings');
    for (const place of places) {
      const row = document.createElement('div');
      row.className = 'venue-set-row';
      addText(row, 'strong', place.name);
      addText(row, 'p', place.address);
      if (place.category) addText(row, 'p', place.category);
      if (fromGoogle) {
        const map = document.createElement('div');
        googleMapsLink(map, place.name + ' ' + place.address, place.id);
        row.append(map);
        googleCredits(row, place.attributions);
      }
      const profile = addText(row, 'a', 'Open venue profile');
      profile.href = listingProfileUrl(place, fromGoogle);
      profile.className = 'venue-action secondary';
      (fromGoogle ? googleMatches : fallback).append(row);
    }
  } catch (error) {
    message.textContent = error.message;
  } finally {
    searchButton.disabled = false;
    if (version === suggestionVersion && abcSearching) {
      abcSearching = false;
      showVenueResults();
    }
  }
};

function showVenueResults() {
  const query = search.value.trim();
  const registered = registeredMatches(query);
  const order = activeBrowse === 'favorites' ? favorites : recentVenues;
  const byId = new Map([...historyVenues, ...abcResults, ...venues].map(venue => [venue.id, venue]));
  const history = order.map(id => byId.get(id)).filter(venue => venue && (!query ||
    [venue.name, venue.address, venue.category, venue.aliases].filter(Boolean).join(' ').toLowerCase().includes(query.toLowerCase())));
  const found = [...registered, ...abcResults];
  const unique = [...new Map(found.map(venue => [venue.id, venue])).values()];
  const matches = activeBrowse === 'california'
    ? abcResults.map(venue => ({venue, distance: listDistance(venue)}))
    : activeBrowse === 'nearby'
    ? unique.map(venue => ({venue, distance: listDistance(venue)}))
      .sort((a, b) => searchOrigin ? a.distance - b.distance || 0 : 0)
    : history.map(venue => ({venue, distance: listDistance(venue)}));

  const container = element('venueBrowseRows');
  container.replaceChildren();
  for (const {venue, distance} of matches) {
    const row = document.createElement('article');
    row.className = 'venue-browse-row';
    const link = addText(row, 'a', '');
    link.className = 'venue-row-profile';
    link.href = venueUrl(venue.id);
    addText(link, 'strong', venue.name);
    addText(link, 'span', venue.address);
    if (venue.abcTypes?.length || venue.sfPermits?.length) addText(link, 'span', venue.category);
    const controls = document.createElement('div');
    controls.className = 'venue-row-actions';
    if (Number.isFinite(distance)) addText(controls, 'span', distance < 0.1 ? '<0.1 mi' : distance.toFixed(1) + ' mi');
    const favorite = addText(controls, 'button', '');
    favorite.type = 'button';
    favorite.className = 'venue-favorite';
    setFavoriteLabel(favorite, venue);
    favorite.onclick = () => {
      toggleFavorite(venue);
      if (!historyVenues.some(item => item.id === venue.id)) historyVenues.push(venue);
      if (activeBrowse === 'favorites') showVenueResults();
      else setFavoriteLabel(favorite, venue);
    };
    row.append(controls);
    container.append(row);
  }
  const empty = {
    nearby: 'No REQUESTDROP venues match that search.',
    favorites: search.value.trim() ? 'No saved venues match that search.' : 'Tap the star beside a venue to save it here.',
    recent: search.value.trim() ? 'No recent venues match that search.' : 'Venue profiles you open will appear here.'
  };
  element('venueResults').textContent = matches.length ? '' : abcSearching ? 'Searching California venues…' : empty[activeBrowse];
  if (activeBrowse === 'california') {
    element('venueResults').textContent = californiaError || (abcSearching ? 'Searching California venues…' :
      californiaTotal ? matches.length.toLocaleString() + ' of ' + californiaTotal.toLocaleString() + ' locations' : 'No California locations match those filters.');
  }
  element('abcCredit').hidden = !matches.some(({venue}) => venue.abcTypes?.length);
  element('sfCredit').hidden = !matches.some(({venue}) => venue.sfPermits?.length);
  element('moreCaliforniaVenues').hidden = activeBrowse !== 'california' || californiaOffset === null;
  element('moreCaliforniaVenues').disabled = abcSearching;
}

function changeBrowse(view) {
  activeBrowse = view;
  element('californiaFilters').hidden = view !== 'california';
  element('mapSearchForm').querySelector('button[type=submit]').hidden = view === 'california';
  for (const button of element('venueBrowseTabs').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  }
  element('mapSearchResults').hidden = true;
  scheduleSuggestions();
}

for (const button of element('venueBrowseTabs').querySelectorAll('button')) {
  button.onclick = () => changeBrowse(button.dataset.view);
}

function selectVenue(id) {
  selected = [...venues, ...historyVenues, ...abcResults].find(venue => venue.id === id);
  element('selectedVenue').hidden = !selected;
  element('registerSet').disabled = !selected;
  element('chosenVenue').textContent = selected ? selected.name + ' · ' + selected.address : 'Choose a venue above.';
  if (!selected) return;
  const url = venueUrl(selected.id);
  element('selectedName').textContent = selected.name;
  element('selectedAddress').textContent = selected.address;
  googleMapsLink(element('selectedVenueMaps'), selected.name + ' ' + selected.address, selected.googlePlaceId);
  element('publicVenueLink').href = url;
  element('printVenue').href = '/print/venue/' + selected.id;
  element('venueQr').src = '/venue-qr/' + selected.id + '.png';
}

async function loadDirectory() {
  ({venues} = await venueApi('/api/venues'));
  const missing = [...new Set([...recentVenues, ...favorites, preselectedVenue].filter(Boolean))]
    .filter(id => !venues.some(venue => venue.id === id)).slice(0, 230);
  if (missing.length) {
    try {
      ({venues: historyVenues} = await venueApi('/api/venue-history', 'POST', {ids: missing}));
    } catch {}
  }
  showVenueResults();
}

async function loadMySets() {
  const {sets} = await venueApi('/api/venue-sets');
  const list = element('myVenueSets');
  list.replaceChildren();
  if (!sets.length) addText(list, 'p', 'You have no active or upcoming sets.');
  for (const set of sets) {
    const row = document.createElement('div');
    row.className = 'venue-set-row';
    addText(row, 'strong', set.venue.name);
    addText(row, 'p', showTimes(set));
    const cancel = addText(row, 'button', set.start <= Date.now() ? 'End set' : 'Cancel set');
    cancel.className = 'venue-action secondary';
    cancel.onclick = () => runAction(cancel, async () => {
      await venueApi('/api/venue-sets/' + set.id, 'DELETE');
      await loadMySets();
      status.textContent = 'Set removed from the venue schedule.';
    });
    list.append(row);
  }
}

async function runAction(button, action) {
  button.disabled = true;
  status.textContent = '';
  try {
    await action();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = button.id === 'registerSet' && !selected;
  }
}

function dateInput(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function setStartToNow() {
  const now = new Date();
  element('setStart').value = dateInput(now);
  element('setEnd').value = dateInput(new Date(now.getTime() + 2 * 60 * 60000));
}

search.oninput = () => {
  element('mapSearchResults').hidden = true;
  scheduleSuggestions();
};
element('startNow').onclick = setStartToNow;

element('addVenueForm').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  await runAction(event.submitter, async () => {
    const {venue} = await venueApi('/api/venues', 'POST', {
      name: element('venueName').value,
      address: element('venueStreet').value,
      ...(linkedGooglePlaceId ? {googlePlaceId: linkedGooglePlaceId} : {})
    });
    search.value = '';
    await loadDirectory();
    selectVenue(venue.id);
    showVenueResults();
    form.reset();
    linkedGooglePlaceId = undefined;
    element('linkedGooglePlace').hidden = true;
    if (mapPlaceToRegister) {
      location.assign(venueUrl(venue.id));
      return;
    }
    status.textContent = 'Venue selected. You can now register a set and print its QR code.';
  });
};

element('setForm').onsubmit = async event => {
  event.preventDefault();
  if (!selected) return;
  await runAction(event.submitter, async () => {
    await venueApi('/api/venue-sets', 'POST', {
      venueId: selected.id,
      start: new Date(element('setStart').value).getTime(),
      end: new Date(element('setEnd').value).getTime()
    });
    await loadMySets();
    status.textContent = 'Set registered. The venue QR will show you during that time.';
  });
};

function setTimeRange(set) {
  const sameDay = lineupDay.format(set.start) === lineupDay.format(set.end);
  return lineupTime.format(set.start) + ' – ' + (sameDay ? '' : lineupDay.format(set.end) + ', ') + lineupTime.format(set.end) + ' PT';
}

const lineupClock = new Intl.DateTimeFormat('en-US', {
  timeZone: venueTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
function pacificClock(time) {
  const parts = Object.fromEntries(lineupClock.formatToParts(time).map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute;
}
function tonightWindow(now) {
  const [day, clock] = pacificClock(now).split('T');
  const serviceDay = new Date(day + 'T12:00:00Z');
  if (clock < '06:00') serviceDay.setUTCDate(serviceDay.getUTCDate() - 1);
  const evening = serviceDay.toISOString().slice(0, 10);
  serviceDay.setUTCDate(serviceDay.getUTCDate() + 1);
  return [evening + 'T18:00', serviceDay.toISOString().slice(0, 10) + 'T06:00'];
}

function venueDJCard(container, set, active = false) {
  const card = document.createElement('div');
  card.className = 'venue-dj-card';
  if (set.dj.photoUrl) {
    const image = document.createElement('img');
    image.src = set.dj.photoUrl;
    image.alt = '';
    image.width = 64;
    image.height = 64;
    image.loading = 'lazy';
    image.className = 'venue-dj-photo';
    card.append(image);
  }
  const details = document.createElement('div');
  details.className = 'venue-dj-details';
  const name = addText(details, active ? 'strong' : 'a', set.dj.name);
  if (!active) name.href = guestDJUrl(set.dj.slug, null, isRequestAction ? guestAction : null);
  if (set.dj.headline) addText(details, 'p', set.dj.headline);
  addText(details, 'p', setTimeRange(set)).className = 'small';
  if (set.dj.bio) addText(details, 'p', set.dj.bio);
  card.append(details);
  container.append(card);
}

function showLineup(upcoming) {
  const next = element('venueUpcoming');
  next.replaceChildren();
  addText(next, 'h2', 'Upcoming DJ sets');
  if (!upcoming.length) {
    addText(next, 'p', 'No upcoming sets have been posted.');
    return;
  }
  let activeDay;
  let group;
  for (const set of upcoming) {
    const day = lineupDay.format(set.start);
    if (day !== activeDay) {
      activeDay = day;
      group = document.createElement('section');
      group.className = 'lineup-day';
      addText(group, 'h3', day);
      next.append(group);
    }
    const row = document.createElement('div');
    row.className = 'venue-set-row';
    const dj = addText(row, 'a', set.dj.name);
    dj.href = '/?' + new URLSearchParams({dj: set.dj.slug});
    addText(row, 'p', setTimeRange(set));
    group.append(row);
  }
}

let currentVenueProfile;
let recentRecorded = false;
let directionMapLoaded = false;

async function openDirections() {
  if (!currentVenueProfile || directionMapLoaded) return;
  const feedback = element('directionsStatus');
  feedback.textContent = 'Loading map…';
  try {
    const {destination} = await venueApi('/api/venue-directions/' + currentVenueProfile.id);
    const {latitude: lat, longitude: lon} = destination;
    const params = new URLSearchParams({
      bbox: [lon - .009, lat - .006, lon + .009, lat + .006].join(','),
      layer: 'mapnik',
      marker: lat + ',' + lon
    });
    const map = element('venueMap');
    map.src = 'https://www.openstreetmap.org/export/embed.html?' + params;
    map.hidden = false;
    element('getDrivingRoute').hidden = false;
    element('directionsPrivacy').hidden = false;
    feedback.textContent = '';
    directionMapLoaded = true;
  } catch (error) {
    feedback.textContent = error.message;
  }
}

for (const button of element('profileSwitch').querySelectorAll('button')) {
  button.onclick = () => {
    const directions = button.dataset.section === 'directions';
    element('venueLineup').hidden = directions;
    element('venueDirections').hidden = !directions;
    for (const tab of element('profileSwitch').querySelectorAll('button')) {
      tab.setAttribute('aria-pressed', String(tab === button));
    }
    if (directions) openDirections();
  };
}

element('copyVenueAddress').onclick = async () => {
  try {
    await navigator.clipboard.writeText(currentVenueProfile.address);
    element('directionsStatus').textContent = 'Address copied.';
  } catch {
    element('directionsStatus').textContent = 'Touch and hold the address to copy it.';
  }
};

function routeInstruction(step) {
  const onto = step.street ? ' onto ' + step.street : '';
  const on = step.street ? ' on ' + step.street : '';
  const modifier = step.modifier || '';
  switch (step.type) {
    case 'depart': return 'Start' + on;
    case 'arrive': return 'Arrive at the venue';
    case 'turn': return 'Turn ' + modifier + onto;
    case 'roundabout':
    case 'rotary': return 'Enter the roundabout' + (step.exit ? ' and take exit ' + step.exit : '') + onto;
    case 'merge': return 'Merge' + onto;
    case 'on ramp':
    case 'off ramp': return 'Take the ramp' + (modifier ? ' ' + modifier : '') + onto;
    case 'fork': return 'Keep ' + modifier + onto;
    default: return 'Continue' + (modifier && modifier !== 'straight' ? ' ' + modifier : '') + (on || ' along the route');
  }
}

function showDrivingRoute(route) {
  const card = element('drivingRoute');
  card.replaceChildren();
  addText(card, 'h3', 'Driving route');
  addText(card, 'p', (route.distance / 1609.344).toFixed(1) + ' mi · About ' + Math.max(1, Math.round(route.duration / 60)) + ' min');
  const steps = document.createElement('ol');
  for (const step of route.steps) {
    const distance = step.distance > 0 ? ' · ' + (step.distance / 1609.344).toFixed(1) + ' mi' : '';
    addText(steps, 'li', routeInstruction(step) + distance);
  }
  card.append(steps);
  const credits = addText(card, 'p', 'Routing by FOSSGIS with OpenStreetMap data. ');
  const help = addText(credits, 'a', 'Fix the map');
  help.href = 'https://www.openstreetmap.org/fixthemap';
}

element('getDrivingRoute').onclick = async event => {
  const feedback = element('directionsStatus');
  if (!navigator.geolocation) {
    feedback.textContent = 'This browser cannot access your location.';
    return;
  }
  const button = event.currentTarget;
  button.disabled = true;
  feedback.textContent = 'Getting your starting location…';
  try {
    const {coords} = await new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {timeout: 7000, maximumAge: 60000}));
    feedback.textContent = 'Finding a driving route…';
    const route = await venueApi('/api/venue-directions/' + currentVenueProfile.id, 'POST', {
      latitude: Math.round(coords.latitude * 1000) / 1000,
      longitude: Math.round(coords.longitude * 1000) / 1000
    });
    showDrivingRoute(route);
    feedback.textContent = '';
  } catch (error) {
    feedback.textContent = error.code ? 'Location could not be accessed. You can copy the venue address instead.' : error.message;
  } finally {
    button.disabled = false;
  }
};

let lastVenueState;
async function loadGuestVenue() {
  try {
    const schedule = await venueApi('/api/venues/' + encodeURIComponent(pageVenue));
    status.textContent = '';
    const [evening, morning] = tonightWindow(Date.now());
    const fingerprint = JSON.stringify([schedule, evening]);
    if (fingerprint === lastVenueState) return;
    lastVenueState = fingerprint;
    const {venue, active, upcoming} = schedule;
    const playsTonight = set => pacificClock(set.start) < morning && pacificClock(set.end) > evening;
    renderVenueRoster(schedule);
    element('guestVenue').hidden = false;
    element('venueTitle').textContent = venue.name;
    element('venueAddress').textContent = venue.address;
    const license = element('venueLicense');
    const licenseTypes = venue.abcTypes || [];
    const permits = venue.sfPermits || [];
    license.hidden = !licenseTypes.length && !permits.length;
    license.textContent = [
      licenseTypes.length ? 'California ABC alcohol license · Type ' + licenseTypes.join(', ') : '',
      permits.length ? 'San Francisco entertainment permit · ' + permits.join(', ') : ''
    ].filter(Boolean).join(' | ');
    element('directionsAddress').textContent = venue.address;
    currentVenueProfile = venue;
    const favorite = element('profileFavorite');
    setFavoriteLabel(favorite, venue);
    favorite.onclick = () => { toggleFavorite(venue); setFavoriteLabel(favorite, venue); };
    if (!recentRecorded) {
      recentRecorded = true;
      recentVenues = [venue.id, ...recentVenues.filter(id => id !== venue.id)].slice(0, 30);
      saveVenueHistory('rl_venue_recent', recentVenues);
    }
    const live = element('venueActive');
    live.replaceChildren();
    if (active) {
      addText(live, 'h2', 'Playing now');
      if (playsTonight(active)) addText(live, 'p', 'This DJ is playing tonight').className = 'eyebrow';
      venueDJCard(live, active, true);
      const request = addText(live, 'a', guestAction ? guestActions[guestAction][0] : 'Open DJ requests');
      request.className = 'venue-action';
      request.href = guestDJUrl(active.dj.slug, active.id);
    } else {
      addText(live, 'h2', 'Playing now');
      addText(live, 'p', 'No DJ is checked in right now.');
    }
    const tonight = element('venueTonight');
    const tonightSets = upcoming.filter(playsTonight);
    tonight.replaceChildren();
    tonight.hidden = !tonightSets.length;
    if (tonightSets.length) {
      addText(tonight, 'h2', tonightSets.length === 1 ? 'This DJ is playing tonight' : 'DJs playing tonight');
      for (const set of tonightSets) venueDJCard(tonight, set);
    }
    const laterSets = upcoming.filter(set => !playsTonight(set));
    element('venueUpcoming').hidden = tonightSets.length > 0 && !laterSets.length;
    showLineup(laterSets);
  } catch (error) {
    status.textContent = error.message;
  }
}

function renderVenueRoster({venue, roster, signedIn, joined, active, upcoming = []}) {
  const members = element('venueRosterMembers');
  members.replaceChildren();
  const now = Date.now();
  const activeSlug = active?.dj?.slug;
  const scheduled = new Set(upcoming.filter(set => set.end > now).map(set => set.dj?.slug));
  const ordered = [...roster].sort((a, b) => {
    const rank = dj => dj.slug === activeSlug ? 0 : scheduled.has(dj.slug) ? 1 : 2;
    return rank(a) - rank(b) || a.name.localeCompare(b.name);
  });
  if (!ordered.length) addText(members, 'p', 'No DJs have joined this venue roster yet.');
  for (const dj of ordered) {
    const row = document.createElement('div');
    row.className = 'venue-set-row';
    const isLive = dj.slug === activeSlug;
    const state = isLive ? 'Live now' : scheduled.has(dj.slug) ? 'Scheduled' : 'On the roster';
    addText(row, 'p', state).className = 'eyebrow';
    const profile = addText(row, 'a', dj.name + ' · View DJ / Send request');
    profile.href = guestDJUrl(dj.slug, isLive ? active.id : null, isRequestAction ? guestAction : null);
    if (dj.headline) addText(row, 'p', dj.headline);
    members.append(row);
  }

  const signIn = element('venueRosterSignIn');
  signIn.href = '/?' + new URLSearchParams({returnVenue: venue.id});
  signIn.hidden = signedIn;
  const addSet = element('venueSetLink');
  addSet.href = '/venues?' + new URLSearchParams({select: venue.id}) + '#registerSetTitle';
  addSet.hidden = !signedIn;
  element('venueProfilePrint').href = '/print/venue/' + venue.id;

  const button = element('venueRosterButton');
  button.hidden = !signedIn;
  button.textContent = joined ? 'Leave the DJ roster' : 'Join the DJ roster';
  button.onclick = async () => {
    button.disabled = true;
    const feedback = element('rosterStatus');
    try {
      await venueApi('/api/venues/' + venue.id + '/roster', joined ? 'DELETE' : 'POST');
      await loadGuestVenue();
      feedback.textContent = joined ? 'You left the roster.' : 'You joined the roster. Register a set when you have a time confirmed.';
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

async function openMapVenue() {
  const {venueId, place} = await venueApi('/api/map-venue/' + encodeURIComponent(mapPlace));
  if (venueId) {
    location.replace(venueUrl(venueId));
    return;
  }
  element('mapVenueName').textContent = place.name;
  element('mapVenueAddress').textContent = place.address;
  googleCredits(element('mapVenueCredits'), place.attributions);
  googleMapsLink(element('mapVenueLinks'), place.name + ' ' + place.address, place.id);
  const link = element('registerMapVenue');
  link.href = session
    ? '/venues?' + new URLSearchParams({linkPlace: place.id}) + '#addVenueDetails'
    : '/?' + new URLSearchParams({returnPlace: place.id});
  link.textContent = session ? 'Register this venue' : 'DJ sign in to register this venue';
  element('mapVenueProfile').hidden = false;
}

async function loadGuestDJs() {
  const feedback = element('guestDJStatus');
  const list = element('guestDJList');
  element('guestDJDirectory').hidden = false;
  if (djCatalog) {
    document.title = 'Find a DJ | REQUESTDROP';
    element('guestDJTitle').textContent = 'Find a DJ';
  } else {
    const roster = element('guestDJDirectory');
    roster.classList.add('rd-request-roster');
    const heading = document.createElement('h2');
    heading.id = 'guestDJTitle';
    heading.textContent = 'DJ roster';
    element('guestDJTitle').replaceWith(heading);
    element('venueSearchGuide').before(roster);
  }
  feedback.textContent = 'Loading DJs…';
  try {
    const {djs} = await venueApi('/api/djs');
    const filter = element('djCatalogFilter');
    const fold = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    function render() {
      const terms = fold(filter.value).trim().replace(/^@/, '').split(/\s+/).filter(Boolean);
      const matches = djs.filter(dj => terms.every(term => fold(dj.name + ' ' + dj.slug).includes(term)));
      list.replaceChildren();
      for (const dj of matches) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = guestDJUrl(dj.slug);
        if (djCatalog) {
          addText(link, 'strong', dj.name);
          addText(link, 'span', '@' + dj.slug);
          if (!dj.requestsOpen) addText(link, 'span', 'Requests closed');
        } else {
          const identity = addText(link, 'div', '');
          identity.className = 'rd-dj-identity';
          addText(identity, 'strong', dj.name);
          addText(identity, 'span', '@' + dj.slug);
          const state = addText(link, 'span', dj.requestsOpen ? 'Taking requests' : 'Requests closed');
          state.className = 'rd-dj-state';
          state.dataset.open = String(Boolean(dj.requestsOpen));
          const arrow = addText(link, 'span', '›');
          arrow.className = 'rd-dj-arrow';
          arrow.setAttribute('aria-hidden', 'true');
        }
        row.append(link);
        list.append(row);
      }
      list.hidden = !matches.length;
      feedback.textContent = matches.length ? '' : djs.length ? 'No DJs match your search.' : 'No DJs have signed up yet.';
    }
    element('djCatalogSearch').hidden = false;
    filter.addEventListener('input', render);
    render();
  } catch {
    feedback.textContent = 'Could not load DJs. Refresh to try again.';
  }
}

async function openDirectory() {
  element('directory').hidden = false;
  if (isRequestAction) {
    element('venueDirectoryTitle').textContent = guestAction === 'request'
      ? 'Request a Song / Birthday Shout-Out'
      : guestActions[guestAction][0];
    element('venueQrPrompt').hidden = false;
    void loadGuestDJs();
  }
  await loadDirectory();
  if (preselectedVenue) selectVenue(preselectedVenue);
  if (session) {
    try {
      await loadMySets();
      element('localZone').textContent = 'Times use your device’s time zone (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ').';
      setStartToNow();
      // Dates from a DJ's private booking are carried in the URL fragment, not sent to the server.
      if (preselectedVenue && selected && location.hash.startsWith('#registerSetTitle?')) {
        const bookingTimes = new URLSearchParams(location.hash.slice('#registerSetTitle?'.length));
        const start = Number(bookingTimes.get('start')), end = Number(bookingTimes.get('end'));
        if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && end > Date.now() && end > start && end-start <= 86400000 && start <= Date.now()+366*86400000) {
          element('setStart').value = dateInput(new Date(start));
          element('setEnd').value = dateInput(new Date(end));
          status.textContent = 'Booking times filled in. Review the venue and dates before registering this public set.';
        } else {
          status.textContent = 'Review the dates: public venue sets must end in the future and last no more than 24 hours.';
        }
        history.replaceState(null, '', location.pathname + location.search + '#registerSetTitle');
      }
      element('venueManage').hidden = false;
      if (/^[A-Za-z0-9_-]{1,250}$/.test(mapPlaceToRegister || '')) {
        linkedGooglePlaceId = mapPlaceToRegister;
        element('addVenueDetails').open = true;
        element('linkedGooglePlace').textContent = 'Google Maps listing linked.';
        element('linkedGooglePlace').hidden = false;
        element('addVenueDetails').scrollIntoView({block: 'start'});
      } else if (preselectedVenue) {
        element('registerSetTitle').scrollIntoView();
      }
      return;
    } catch (error) {
      status.textContent = error.message;
    }
  }
  element('venueSignIn').hidden = false;
}

if (guestAction) {
  const backUrl = '/venues?' + new URLSearchParams({action: guestAction});
  element('venueBack').href = backUrl;
  element('mapVenueBack').href = backUrl;
}

if (djCatalog) {
  loadGuestDJs();
} else if (pageVenue) {
  loadGuestVenue();
  setInterval(loadGuestVenue, 15000);
} else if (mapPlace) {
  openMapVenue().catch(error => {
    status.textContent = error.message;
    openDirectory().catch(() => {});
  });
} else {
  openDirectory().catch(error => { status.textContent = error.message; });
}
