const element = id => document.getElementById(id);
const pageVenue = new URLSearchParams(location.search).get('venue');
const session = localStorage.getItem('rl_token') || sessionStorage.getItem('rl_token');
const status = element('venueStatus');
const selector = element('venueChooser');
const search = element('venueFilter');
const timeFormat = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
const showTimes = set => timeFormat.format(set.start) + ' – ' + timeFormat.format(set.end);
let venues = [];
let selected;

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
  return url;
}

function addText(container, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  container.append(node);
  return node;
}

function showMapLinks(container, query) {
  if (!container) return;
  container.replaceChildren();
  const links = [
    ['Apple Maps', 'https://maps.apple.com/search?', {query}],
    ['Google Maps', 'https://www.google.com/maps/search/?', {api: '1', query}]
  ];
  for (const [label, base, params] of links) {
    const link = addText(container, 'a', label);
    link.className = 'venue-action secondary';
    link.href = base + new URLSearchParams(params);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}

const mapSearchForm = element('mapSearchForm');
if (mapSearchForm) mapSearchForm.onsubmit = async event => {
  event.preventDefault();
  const term = search.value.trim();
  const searchButton = event.currentTarget.querySelector('button');
  const region = element('mapSearchResults');
  const message = element('mapSearchStatus');
  const matches = element('mapMatches');
  const credit = element('mapCredit');
  region.hidden = false;
  credit.hidden = true;
  matches.replaceChildren();
  showMapLinks(element('mapAppLinks'), term);
  message.textContent = 'Searching maps…';
  searchButton.disabled = true;
  try {
    const {places, limited} = await venueApi('/api/place-search?' + new URLSearchParams({q: term}));
    message.textContent = limited
      ? 'Live results are limited. You can also check Apple Maps or Google Maps below.'
      : places.length ? 'Matching places' : 'No match found. Try the full business name and city.';
    credit.hidden = !places.some(place => place.source === 'openstreetmap');
    for (const place of places) {
      const row = document.createElement('div');
      row.className = 'venue-set-row';
      addText(row, 'strong', place.name);
      addText(row, 'p', place.address);
      if (place.category) addText(row, 'p', place.category);
      if (place.source?.startsWith('https://')) {
        const source = addText(row, 'a', 'Venue website');
        source.href = place.source;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
      }
      if (!element('venueManage').hidden) {
        const choose = addText(row, 'button', 'Use this venue');
        choose.type = 'button';
        choose.className = 'venue-action secondary';
        choose.onclick = () => {
          const details = element('addVenueDetails');
          details.open = true;
          element('venueName').value = place.name;
          element('venueStreet').value = place.address;
          element('venueStreet').focus();
          details.scrollIntoView({block: 'start'});
        };
      }
      matches.append(row);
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
  showMapLinks(element('selectedVenueMaps'), selected.name + ' ' + selected.address);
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
};
element('startNow').onclick = setStartToNow;

element('addVenueForm').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  await runAction(event.submitter, async () => {
    const {venue} = await venueApi('/api/venues', 'POST', {
      name: element('venueName').value,
      address: element('venueStreet').value
    });
    search.value = '';
    await loadDirectory();
    selectVenue(venue.id);
    showVenueResults();
    form.reset();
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
    showMapLinks(element('guestVenueMaps'), venue.name + ' ' + venue.address);
    const live = element('venueActive');
    live.replaceChildren();
    if (active) {
      addText(live, 'h2', 'Playing now · ' + active.dj.name);
      addText(live, 'p', showTimes(active));
      const request = addText(live, 'a', 'Open DJ requests');
      request.className = 'venue-action';
      request.href = '/?' + new URLSearchParams({dj: active.dj.slug, set: active.id});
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
