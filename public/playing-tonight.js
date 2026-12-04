(() => {
  const search = $('tonightSearchForm');
  const form = $('tonightSetForm');
  const chooser = $('tonightVenue');
  const status = $('tonightStatus');
  const list = $('tonightSets');
  const localTimes = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
  let options = [];
  let directory;

  function note(message) {
    status.textContent = message;
    status.hidden = !message;
  }

  function localInput(date) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  $('tonightStartNow').onclick = () => {
    const now = new Date();
    $('tonightStart').value = localInput(now);
    if (new Date($('tonightEnd').value) <= now || !$('tonightEnd').value) {
      $('tonightEnd').value = localInput(new Date(now.getTime() + 2 * 60 * 60000));
    }
  };

  search.onsubmit = async event => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    form.hidden = true;
    note('Finding venues…');
    try {
      const query = $('tonightSearch').value.trim();
      if (query.length < 3) throw new Error('Enter at least three characters.');
      const words = query.toLowerCase().split(/\s+/);
      directory ||= (await api('/api/venues')).venues;
      const nearby = directory.filter(venue => {
        const text = [venue.name, venue.address, venue.aliases].join(' ').toLowerCase();
        return words.every(word => text.includes(word));
      });
      const result = await api('/api/place-suggestions', 'POST', {query});
      const registered = [...new Map([...nearby, ...result.localPlaces,
        ...(result.provider === 'google' ? [] : result.places)].map(venue => [venue.id, venue])).values()];
      const knownGoogleIds = new Set(directory.map(venue => venue.googlePlaceId));
      const google = result.provider === 'google' ? result.places.filter(venue => !knownGoogleIds.has(venue.id))
        .map(venue => ({...venue, google: true})) : [];
      options = [...registered.slice(0, 30), ...google];
      chooser.replaceChildren(new Option('Choose a venue', ''), ...options.map((venue, index) => {
        return new Option(venue.name + ' · ' + venue.address + (venue.google ? ' (Google Maps)' : ''), index);
      }));
      form.hidden = !options.length;
      note(options.length ? '' : 'No venues found. Try a different name or open the venue directory to add it.');
    } catch (error) {
      note(error.message);
    } finally {
      button.disabled = false;
    }
  };

  async function resolveVenue(venue) {
    if (!venue.google) return venue.id;
    const result = await api('/api/map-venue/' + encodeURIComponent(venue.id));
    if (result.venueId) return result.venueId;
    const {name, address, id} = result.place;
    const created = await api('/api/venues', 'POST', {name, address, googlePlaceId: id});
    directory = undefined;
    return created.venue.id;
  }

  async function loadSets() {
    const {sets} = await api('/api/venue-sets');
    window.dispatchEvent(new CustomEvent('requestline:dj-venue-sets', {detail: sets}));
    list.replaceChildren();
    for (const set of sets) {
      const row = document.createElement('article');
      row.className = 'tonight-set';
      const title = document.createElement('strong');
      title.textContent = set.venue.name;
      const times = document.createElement('p');
      const playing = set.start <= Date.now() && Date.now() < set.end;
      times.textContent = (playing ? 'Playing now · ' : '') + localTimes.formatRange(set.start, set.end);
      const actions = document.createElement('div');
      actions.className = 'actions';
      const link = document.createElement('a');
      link.href = '/venues?venue=' + set.venueId;
      link.textContent = 'Open venue page';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = playing ? 'End set' : 'Cancel set';
      remove.onclick = async () => {
        if (!confirm(playing ? 'End this set on the venue page?' : 'Cancel this venue set?')) return;
        remove.disabled = true;
        try {
          await api('/api/venue-sets/' + set.id, 'DELETE');
          await loadSets();
          note(playing ? 'Set ended.' : 'Set canceled.');
        } catch (error) {
          note(error.message);
          remove.disabled = false;
        }
      };
      actions.append(link, remove);
      row.append(title, times, actions);
      list.append(row);
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (chooser.value === '') return;
    const button = event.submitter;
    button.disabled = true;
    note('Posting your set…');
    try {
      const start = new Date($('tonightStart').value).getTime();
      const end = new Date($('tonightEnd').value).getTime();
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end <= Date.now()) {
        throw new Error('Choose an end time after the start and later than now.');
      }
      const venue = options[Number(chooser.value)];
      const venueId = await resolveVenue(venue);
      const {set} = await api('/api/venue-sets', 'POST', {venueId, start, end});
      form.hidden = true;
      note(set.start <= Date.now() ? 'You’re playing now on ' + venue.name + '’s page.' : 'Set posted on ' + venue.name + '’s page.');
      await loadSets();
    } catch (error) {
      note(error.message);
    } finally {
      button.disabled = false;
    }
  };

  const refresh = () => loadSets().catch(error => note(error.message));
  window.addEventListener('requestline:dj-ready', refresh);
  if (current && !guestSlug) refresh();
})();
