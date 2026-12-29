(() => {
  const search = $('tonightSearchForm');
  const form = $('tonightSetForm');
  const chooser = $('tonightVenue');
  const status = $('tonightStatus');
  const list = $('tonightSets');
  const localTimes = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
  let options = [];
  let directory;
  const checkInButton = $('djVenueCheckIn');
  let confirmedSets = null;
  let confirmedOwnerId = null;
  let venueStatusError = false;
  let latestSetsRequest = 0;
  let setsFingerprint;
  const currentOwner = () => current?.id;
  const activeVenueSet = () => confirmedOwnerId === currentOwner() && confirmedSets?.find(
    set => set.venue?.name && Number(set.start) <= Date.now() && Date.now() < Number(set.end)
  );

  // Only confirmed venue sets and the confirmed request preference may show a live state.
  function renderVenueCheckIn() {
    const active = activeVenueSet();
    const known = confirmedOwnerId === currentOwner() && Array.isArray(confirmedSets);
    const requestsOpen = current?.requestsOpen === true;
    const state = active ? 'live' : known ? 'idle' : venueStatusError ? 'retry' : 'loading';
    const update = (id, text, hideWhenEmpty = false) => {
      const el = $(id);
      if (el.textContent !== text) el.textContent = text;
      if (hideWhenEmpty) el.hidden = !text;
    };
    checkInButton.dataset.state = state;
    checkInButton.dataset.requests = active && requestsOpen ? 'open' : 'closed';
    checkInButton.disabled = state === 'loading';
    $('djVenueCheckInLiveBadge').hidden = !active;
    update('djVenueCheckInBadge', active ? 'YOU’RE SIGNED IN!' : 'VENUE CHECK-IN');
    update('djVenueCheckInHeadline', active ? 'DJING AT' : known ? 'DJING TONIGHT?' : venueStatusError ? 'CHECK VENUE STATUS' : 'Checking venue status…');
    update('djVenueCheckInLabel', active ? active.venue.name : '', true);
    update('djVenueCheckInDetail', active
      ? requestsOpen ? 'Guests can now request songs & birthday shout-outs!' : 'Guests can find you here. Requests are paused — turn Online on to receive them.'
      : known ? 'Sign into your venue so guests can find you and send requests when you’re Online.'
      : venueStatusError ? 'Couldn’t verify your venue status. Tap to try again.' : 'Finding your active venue set.');
    update('djVenueCheckInEnds', active ? 'Set ends ' + localTimes.format(new Date(active.end)) : '', true);
    update('djVenueCheckInAction', active ? 'MANAGE LIVE SET' : known ? 'SIGN INTO YOUR VENUE' : venueStatusError ? 'TRY AGAIN' : '', true);
  }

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
    const requestId = ++latestSetsRequest;
    const owner = currentOwner();
    try {
      const {sets} = await api('/api/venue-sets');
      if (requestId !== latestSetsRequest || !owner || owner !== currentOwner()) return;
      if (!Array.isArray(sets)) throw new Error('Could not verify your venue sets.');
      confirmedOwnerId = owner;
      confirmedSets = sets;
      venueStatusError = false;
      renderVenueCheckIn();
      window.dispatchEvent(new CustomEvent('requestline:dj-venue-sets', {detail: sets}));
      const fingerprint = JSON.stringify([owner, sets, sets.map(set => set.start <= Date.now() && Date.now() < set.end)]);
      if (setsFingerprint === fingerprint) return;
      setsFingerprint = fingerprint;
      renderSets(sets);
    } catch (error) {
      if (requestId !== latestSetsRequest || owner !== currentOwner()) return;
      confirmedSets = null;
      confirmedOwnerId = owner;
      venueStatusError = true;
      renderVenueCheckIn();
      throw error;
    }
  }

  function renderSets(sets) {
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
          ++latestSetsRequest;
          if (confirmedSets) confirmedSets = confirmedSets.filter(item => item.id !== set.id);
          renderVenueCheckIn();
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

  // A check-in is an ordinary public venue set, not a new authentication account.
  const checkInDialog = $('djVenueCheckInDialog');
  const checkInForm = $('djVenueCheckInForm');
  const rosterSelect = $('djCheckInVenue');
  const endInput = $('djCheckInEnd');
  const submitCheckIn = $('djCheckInConfirm');
  const summary = $('djCheckInSummary');
  const statusCheckIn = $('djCheckInStatus');
  let checkInRoster = [];
  let checkInLoading = false;
  let checkInSaving = false;
  let checkInAttempt = 0;

  function allNightEnd(now) {
    const end = new Date(now);
    end.setHours(6, 0, 0, 0);
    if (end <= now) end.setDate(end.getDate() + 1);
    return end;
  }
  function selectedMode() { return checkInForm.elements.djCheckInMode.value; }
  function checkInEnd(now = new Date()) {
    return selectedMode() === 'all-night' ? allNightEnd(now) : new Date(endInput.value);
  }
  function updateCheckIn() {
    const timed = selectedMode() === 'timed';
    $('djCheckInEndWrap').hidden = !timed;
    endInput.disabled = !timed;
    endInput.required = timed;
    const end = checkInEnd();
    const validEnd = Number.isFinite(end.getTime()) && end > new Date() && end.getTime() - Date.now() <= 86400000;
    summary.textContent = validEnd ? 'Your public set ends ' + localTimes.format(end) + '.' : 'Choose a future end time within 24 hours.';
    submitCheckIn.disabled = checkInLoading || checkInSaving || !rosterSelect.value || !selectedMode() || !validEnd;
  }

  checkInButton.addEventListener('click', async () => {
    if (!current || checkInSaving || checkInDialog.open) return;
    if (activeVenueSet()) {
      window.dispatchEvent(new CustomEvent('requestline:dashboard-view', {detail: 'sets'}));
      return;
    }
    if (!Array.isArray(confirmedSets) || confirmedOwnerId !== currentOwner()) {
      venueStatusError = false;
      renderVenueCheckIn();
      await refresh();
      return;
    }
    const attempt = ++checkInAttempt;
    checkInForm.reset();
    checkInForm.elements.djCheckInMode.value = 'timed';
    endInput.value = localInput(new Date(Date.now() + 2 * 60 * 60 * 1000));
    rosterSelect.replaceChildren(new Option('Loading your locations…', ''));
    rosterSelect.disabled = true;
    checkInLoading = true;
    statusCheckIn.textContent = '';
    updateCheckIn();
    checkInDialog.showModal();
    try {
      const {venues} = await api('/api/venues/my-roster');
      if (attempt !== checkInAttempt || !checkInDialog.open) return;
      checkInRoster = Array.isArray(venues) ? venues : [];
      rosterSelect.replaceChildren(new Option('Choose a venue', ''), ...checkInRoster.map(v => new Option(v.name + ' · ' + v.address, v.id)));
      rosterSelect.disabled = !checkInRoster.length;
      if (!checkInRoster.length) statusCheckIn.textContent = 'Join a venue roster or find a venue to post a set.';
    } catch (error) {
      if (attempt === checkInAttempt && checkInDialog.open) statusCheckIn.textContent = error.message;
    } finally {
      if (attempt === checkInAttempt) {
        checkInLoading = false;
        updateCheckIn();
      }
    }
  });
  checkInForm.addEventListener('change', updateCheckIn);
  endInput.addEventListener('input', updateCheckIn);
  checkInDialog.addEventListener('close', () => { checkInAttempt++; checkInLoading = false; });
  checkInDialog.addEventListener('cancel', event => { if (checkInSaving) event.preventDefault(); });
  checkInDialog.querySelector('.tip-close-form button').addEventListener('click', event => { if (checkInSaving) event.preventDefault(); });
  $('djCheckInFindVenue').addEventListener('click', () => {
    if (checkInSaving) return;
    checkInDialog.close();
    window.dispatchEvent(new CustomEvent('requestline:dashboard-view', {detail: 'sets'}));
  });

  checkInForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (checkInSaving || checkInLoading || !checkInRoster.some(v => v.id === rosterSelect.value) || !selectedMode()) return;
    const venueId = rosterSelect.value;
    const now = new Date();
    const end = checkInEnd(now).getTime();
    if (!Number.isSafeInteger(end) || end <= now.getTime() || end - now.getTime() > 86400000) {
      statusCheckIn.textContent = 'Choose an end time within the next 24 hours.';
      updateCheckIn();
      return;
    }
    checkInSaving = true;
    submitCheckIn.disabled = true;
    rosterSelect.disabled = true;
    endInput.disabled = true;
    for (const option of checkInForm.querySelectorAll('input[type=radio]')) option.disabled = true;
    statusCheckIn.textContent = 'Signing into venue…';
    try {
      const {set} = await api('/api/venue-sets', 'POST', {venueId, start: now.getTime(), end});
      const venue = checkInRoster.find(v => v.id === venueId);
      ++latestSetsRequest;
      confirmedOwnerId = currentOwner();
      confirmedSets = [...(confirmedSets || []).filter(item => item.id !== set.id), {...set, venue}];
      venueStatusError = false;
      renderVenueCheckIn();
      statusCheckIn.textContent = 'You’re signed into ' + venue.name + '.';
      checkInDialog.close();
      showSaveToast('You’re live at ' + venue.name + '!');
      await loadSets().catch(error => note(error.message));
    } catch (error) {
      statusCheckIn.textContent = error.message;
    } finally {
      checkInSaving = false;
      rosterSelect.disabled = !checkInRoster.length;
      for (const option of checkInForm.querySelectorAll('input[type=radio]')) option.disabled = false;
      updateCheckIn();
    }
  });
  const refresh = () => current && !guestSlug ? loadSets().catch(error => note(error.message)) : Promise.resolve();
  window.addEventListener('requestline:dj-availability', renderVenueCheckIn);
  window.addEventListener('requestline:dj-ready', () => {
    confirmedSets = null;
    confirmedOwnerId = currentOwner();
    venueStatusError = false;
    renderVenueCheckIn();
    refresh();
  });
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  // Refresh remote changes periodically; reflect scheduled start/end boundaries locally.
  setInterval(() => {
    if (current && !guestSlug && !document.hidden) refresh();
  }, 30000);
  setInterval(() => {
    if (current && !guestSlug && !document.hidden) renderVenueCheckIn();
  }, 1000);
  if (current && !guestSlug) refresh();
})();
