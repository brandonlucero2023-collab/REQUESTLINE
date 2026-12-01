const element = id => document.getElementById(id);
const pageParams = new URLSearchParams(location.search);
const pageVenue = pageParams.get('venue');
const mapPlace = pageParams.get('place');
const mapPlaceToRegister = pageParams.get('linkPlace');
const preselectedVenue = pageParams.get('select');
const guestActions = {
  book: ['Book the DJ', 'guestBooking'],
  request: ['Request a Song', 'songPanel'],
  tip: ['Tip the DJ', 'guestTip']
};
const guestAction = Object.hasOwn(guestActions, pageParams.get('action')) ? pageParams.get('action') : null;
const session = localStorage.getItem('rl_token') || sessionStorage.getItem('rl_token');
const status = element('venueStatus');
const selector = element('venueChooser');
const search = element('venueFilter');
const timeFormat = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
const showTimes = set => timeFormat.format(set.start) + ' – ' + timeFormat.format(set.end);
let venues = [];
let selected;
let linkedGooglePlaceId;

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
  return venue ? venueUrl(venue.id).href : fromGoogle ? mapProfileUrl(place.id) : '/venues';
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

function drawSuggestions(term, places = [], provider) {
  const fromGoogle = provider === 'google';
  const local = registeredMatches(term).slice(0, 5);
  const googleIds = new Set(fromGoogle ? places.map(place => place.id) : []);
  const available = local.filter(place => !googleIds.has(place.googlePlaceId)).map(registered => ({
    name: registered.name, address: registered.address, registered
  }));
  const seen = new Set(available.map(place => listingIdentity(place)));
  const matches = places.filter(place => !seen.has(listingIdentity(place)))
    .map(place => ({...place, fromGoogle}));
  const items = [...matches, ...available].slice(0, 8);
  suggestionRows.replaceChildren();
  element('suggestionCredit').hidden = !items.some(place => place.fromGoogle);
  for (const item of items) {
    const link = addText(suggestionRows, 'a', '');
    link.className = 'place-suggestion';
    link.href = item.registered ? venueUrl(item.registered.id) : listingProfileUrl(item, item.fromGoogle);
    addText(link, 'strong', item.name);
    addText(link, 'span', item.address);
    if (Number.isFinite(item.distance)) {
      addText(link, 'span', (item.distance / 1609.344).toFixed(1) + ' mi away');
    }
  }
  const directLink = provider && !fromGoogle;
  if (directLink) {
    const links = document.createElement('div');
    links.className = 'venue-actions';
    googleMapsLink(links, term + ', California, USA');
    suggestionRows.append(links);
  }
  suggestionBox.hidden = !items.length && !directLink;
}

function scheduleSuggestions() {
  hideSuggestions();
  const term = search.value.trim();
  if (term.length < 3) return;
  const version = suggestionVersion;
  drawSuggestions(term);
  suggestionTimer = setTimeout(async () => {
    try {
      const result = await venueApi('/api/place-suggestions', 'POST', {query: term, origin: searchOrigin});
      if (version === suggestionVersion) drawSuggestions(term, result.places, result.provider);
    } catch {
      // Registered venue matches and the full search are still available.
    }
  }, 500);
}

nearbyButton.onclick = () => {
  if (searchOrigin) {
    searchOrigin = undefined;
    nearbyButton.setAttribute('aria-pressed', 'false');
    nearbyButton.textContent = 'Use my location';
    locationStatus.textContent = 'Location turned off.';
    scheduleSuggestions();
    return;
  }
  if (!navigator.geolocation) {
    locationStatus.textContent = 'Location is unavailable. Add a city to your search.';
    return;
  }
  nearbyButton.disabled = true;
  locationStatus.textContent = 'Getting your location…';
  navigator.geolocation.getCurrentPosition(({coords}) => {
    searchOrigin = {
      latitude: Math.round(coords.latitude * 1000) / 1000,
      longitude: Math.round(coords.longitude * 1000) / 1000
    };
    nearbyButton.disabled = false;
    nearbyButton.setAttribute('aria-pressed', 'true');
    nearbyButton.textContent = 'Turn off location';
    locationStatus.textContent = 'Location enabled for Google Maps suggestions.';
    scheduleSuggestions();
  }, () => {
    nearbyButton.disabled = false;
    locationStatus.textContent = 'Location could not be accessed. Add a city to your search.';
  }, {enableHighAccuracy: false, maximumAge: 60000, timeout: 7000});
};

search.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideSuggestions();
  if (event.key === 'ArrowDown' && !suggestionBox.hidden) {
    event.preventDefault();
    suggestionRows.querySelector('button, a')?.focus();
  }
});

const mapSearchForm = element('mapSearchForm');
if (mapSearchForm) mapSearchForm.onsubmit = async event => {
  event.preventDefault();
  hideSuggestions();
  const term = search.value.trim();
  const searchButton = event.currentTarget.querySelector('button');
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
    const {places, provider} = await venueApi('/api/place-search?' + new URLSearchParams({q: term}));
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
  }
};

function showVenueResults() {
  const query = search.value.trim().toLowerCase();
  const matches = registeredMatches(query);
  selector.replaceChildren(...matches.map(venue => new Option(venue.name + ' • ' + venue.address, venue.id)));
  selector.selectedIndex = -1;
  if (selected && matches.some(venue => venue.id === selected.id)) selector.value = selected.id;
  element('venueResults').textContent = matches.length ? '' : 'No matching venues.';
}

function selectVenue(id) {
  selected = venues.find(venue => venue.id === id);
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

selector.onchange = () => selectVenue(selector.value);
search.oninput = () => {
  showVenueResults();
  if (!selector.value) selectVenue(null);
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

let lastVenueState;
async function loadGuestVenue() {
  try {
    const schedule = await venueApi('/api/venues/' + encodeURIComponent(pageVenue));
    status.textContent = '';
    const fingerprint = JSON.stringify(schedule);
    if (fingerprint === lastVenueState) return;
    lastVenueState = fingerprint;
    const {venue, active, upcoming} = schedule;
    renderVenueRoster(schedule);
    element('guestVenue').hidden = false;
    element('venueTitle').textContent = venue.name;
    element('venueAddress').textContent = venue.address;
    googleMapsLink(element('guestVenueMaps'), venue.name + ' ' + venue.address, venue.googlePlaceId);
    const live = element('venueActive');
    live.replaceChildren();
    if (active) {
      addText(live, 'h2', 'Playing now · ' + active.dj.name);
      addText(live, 'p', showTimes(active));
      const request = addText(live, 'a', guestAction ? guestActions[guestAction][0] : 'Open DJ requests');
      request.className = 'venue-action';
      request.href = '/?' + new URLSearchParams({dj: active.dj.slug, set: active.id}) + (guestAction ? '#' + guestActions[guestAction][1] : '');
    } else {
      addText(live, 'p', 'No DJ is checked in right now.');
    }
    const next = element('venueUpcoming');
    next.replaceChildren();
    if (upcoming.length) addText(next, 'h2', 'Upcoming sets');
    for (const set of upcoming) {
      const row = document.createElement('div');
      row.className = 'venue-set-row';
      addText(row, 'strong', set.dj.name);
      addText(row, 'p', showTimes(set));
      next.append(row);
    }
  } catch (error) {
    status.textContent = error.message;
  }
}

function renderVenueRoster({venue, roster, signedIn, joined}) {
  const members = element('venueRosterMembers');
  members.replaceChildren();
  if (!roster.length) addText(members, 'p', 'No DJs have joined this roster yet.');
  for (const dj of roster) {
    const row = document.createElement('div');
    row.className = 'venue-set-row';
    const profile = addText(row, 'a', dj.name);
    profile.href = '/?' + new URLSearchParams({dj: dj.slug});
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

const djLookup = element('djLookupForm');
if (guestAction) {
  djLookup.hidden = false;
  element('djLookupAction').textContent = guestActions[guestAction][0];
  djLookup.onsubmit = async event => {
    event.preventDefault();
    const slug = element('djLookup').value.trim().toLowerCase();
    const message = element('djLookupStatus');
    message.textContent = '';
    try {
      await venueApi('/api/dj/' + encodeURIComponent(slug));
      location.href = '/?' + new URLSearchParams({dj: slug}) + '#' + guestActions[guestAction][1];
    } catch (error) {
      message.textContent = error.message;
    }
  };
}

async function openDirectory() {
  element('directory').hidden = false;
  await loadDirectory();
  if (preselectedVenue) selectVenue(preselectedVenue);
  if (session) {
    try {
      await loadMySets();
      element('localZone').textContent = 'Times use your device’s time zone (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ').';
      setStartToNow();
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

if (pageVenue) {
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
