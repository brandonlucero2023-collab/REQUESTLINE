const element = id => document.getElementById(id);
const pageParams = new URLSearchParams(location.search);
const pageVenue = pageParams.get('venue');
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

function selectMapResult(place, fromGoogle) {
  const registered = fromGoogle && venues.find(venue => venue.googlePlaceId === place.id);
  if (registered) {
    search.value = '';
    selectVenue(registered.id);
    showVenueResults();
    element('selectedVenue').scrollIntoView({block: 'start'});
    return;
  }
  const details = element('addVenueDetails');
  details.open = true;
  linkedGooglePlaceId = fromGoogle ? place.id : undefined;
  const linked = element('linkedGooglePlace');
  linked.hidden = !fromGoogle;
  linked.textContent = fromGoogle ? 'Google Maps listing linked.' : '';
  element('venueName').value = fromGoogle ? '' : place.name;
  element('venueStreet').value = fromGoogle ? '' : place.address;
  element('venueName').focus();
  details.scrollIntoView({block: 'start'});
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
    const text = (venue.name + ' ' + venue.address).toLowerCase();
    return words.every(word => text.includes(word));
  });
}

function showChosenSuggestion(place, fromGoogle) {
  const registered = place.registered || (fromGoogle && venues.find(venue => venue.googlePlaceId === place.id));
  search.value = place.name;
  hideSuggestions();
  showVenueResults();
  if (registered) {
    selectVenue(registered.id);
    showVenueResults();
    element('selectedVenue').scrollIntoView({block: 'nearest'});
    return;
  }
  element('mapSearchResults').hidden = false;
  element('mapSearchStatus').textContent = 'Selected venue';
  const googleGroup = element('googleResultGroup');
  const googleMatches = element('googleMatches');
  const localMatches = element('mapMatches');
  googleGroup.hidden = !fromGoogle;
  googleMatches.replaceChildren();
  localMatches.replaceChildren();
  const card = fromGoogle ? googleMatches : localMatches;
  addText(card, 'strong', place.name);
  addText(card, 'p', place.address);
  googleMapsLink(element('mapAppLinks'), place.name + ' ' + place.address, fromGoogle ? place.id : undefined);
  if (!element('venueManage').hidden) {
    const choose = addText(card, 'button', fromGoogle ? 'Link this venue' : 'Use this venue');
    choose.className = 'venue-action secondary';
    choose.onclick = () => selectMapResult(place, fromGoogle);
  }
  element('mapSearchResults').scrollIntoView({block: 'nearest'});
}

function drawSuggestions(term, places = [], provider) {
  const fromGoogle = provider === 'google';
  const local = registeredMatches(term).slice(0, 5);
  const googleIds = new Set(fromGoogle ? places.map(place => place.id) : []);
  const available = local.filter(place => !googleIds.has(place.googlePlaceId)).map(registered => ({
    name: registered.name, address: registered.address, registered
  }));
  const seen = new Set(available.map(place => place.name.toLowerCase() + '|' + place.address.toLowerCase()));
  const matches = places.filter(place => !seen.has(place.name.toLowerCase() + '|' + place.address.toLowerCase()))
    .map(place => ({...place, fromGoogle}));
  const items = [...matches, ...available].slice(0, 8);
  suggestionRows.replaceChildren();
  element('suggestionCredit').hidden = !items.some(place => place.fromGoogle);
  for (const item of items) {
    const button = addText(suggestionRows, 'button', '');
    button.type = 'button';
    button.className = 'place-suggestion';
    addText(button, 'strong', item.name);
    addText(button, 'span', item.address);
    if (Number.isFinite(item.distance)) {
      addText(button, 'span', (item.distance / 1609.344).toFixed(1) + ' mi away');
    }
    button.onclick = () => showChosenSuggestion(item, item.fromGoogle);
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
        for (const credit of place.attributions || []) {
          if (!credit.provider) continue;
          const attribution = addText(row, 'small', credit.provider);
          if (/^https?:\/\//i.test(credit.providerUri || '')) {
            const link = addText(attribution, 'a', ' · Source');
            link.href = credit.providerUri;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
          }
        }
      }
      if (!element('venueManage').hidden) {
        const choose = addText(row, 'button', fromGoogle ? 'Link this venue' : 'Use this venue');
        choose.type = 'button';
        choose.className = 'venue-action secondary';
        choose.onclick = () => selectMapResult(place, fromGoogle);
      }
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
  const matches = venues.filter(venue => (venue.name + ' ' + venue.address).toLowerCase().includes(query));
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
  if (session) {
    try {
      await loadMySets();
      element('localZone').textContent = 'Times use your device’s time zone (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ').';
      setStartToNow();
      element('venueManage').hidden = false;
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
} else {
  openDirectory().catch(error => { status.textContent = error.message; });
}
