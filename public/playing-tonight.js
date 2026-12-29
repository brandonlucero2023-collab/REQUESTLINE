(() => {
  const search = $('tonightSearchForm');
  const form = $('tonightSetForm');
  const chooser = $('tonightVenue');
  const status = $('tonightStatus');
  const list = $('tonightSets');
  const localTimes = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
  let options = [];
  let directory = [];
  let roster = [];
  let directoryOwner;
  let directoryLoad;
  // Search the registered roster and the existing California directory; no new paid lookup.
  function normalizeVenue(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function venueDistance(a,b) {
    let row = Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}
    return row[b.length];
  }
  function venueRank(venue, query) {
    const q=normalizeVenue(query), name=normalizeVenue(venue.name);
    if(!q) return 10;
    if(q===name)return 0;
    if(name.startsWith(q))return 1;
    if(name.includes(q))return 2;
    const nameWords=normalizeVenue([venue.name,venue.aliases].filter(Boolean).join(' ')).split(' ');
    const words=q.split(' ');
    const other=normalizeVenue([venue.address,venue.category].join(' ')).split(' ');
    const match=(word, token)=>token.startsWith(word)||(word.length>=4&&token.length>=4&&venueDistance(word,token)<=1);
    if(words.every(word=>nameWords.some(token=>match(word,token))))return 3;
    if(words.every(word=>[...nameWords,...other].some(token=>match(word,token))))return 5;
    return Infinity;
  }
  function inCategory(venue, category) {
    const label=normalizeVenue(venue.category);
    if(category==='nightlife')return /bar|club|lounge|cocktail|pub|tavern/.test(label)||[40,42,48,61].some(n=>venue.abcTypes?.includes(n));
    if(category==='entertainment')return /entertainment|event|concert|theat|music/.test(label)||!!venue.sfPermits?.length||venue.abcTypes?.includes(90);
    return true;
  }
  function sortedVenues(items, query, category='all') {
    const myIds=new Set(roster.map(v=>v.id));
    return [...new Map(items.filter(v=>v?.id&&v.name).map(v=>[v.id,v])).values()]
      .filter(v=>inCategory(v,category)).map(v=>({v,rank:venueRank(v,query)}))
      .filter(x=>Number.isFinite(x.rank)).sort((a,b)=>a.rank-b.rank||Number(myIds.has(b.v.id))-Number(myIds.has(a.v.id))||a.v.name.localeCompare(b.v.name)).map(x=>x.v);
  }
  async function loadDirectory() {
    const owner=currentOwner();
    if(directoryLoad&&directoryOwner===owner)return directoryLoad;
    directoryOwner=owner;directory=[];roster=[];
    directoryLoad=Promise.allSettled([api('/api/venues'),api('/api/venues/my-roster')]).then(([all,mine])=>{
      if(owner!==currentOwner()||owner!==directoryOwner)return;
      roster=mine.status==='fulfilled'&&Array.isArray(mine.value.venues)?mine.value.venues:[];
      const listed=all.status==='fulfilled'&&Array.isArray(all.value.venues)?all.value.venues:[];
      directory=[...new Map([...roster,...listed].map(v=>[v.id,v])).values()];
      if(all.status==='rejected'&&mine.status==='rejected')throw Error('Could not load venues. Try searching again.');
    }).catch(error=>{directoryLoad=null;throw error;});
    return directoryLoad;
  }
  const pickerVersions={};
  async function searchDirectory(key,query,category,render) {
    const version=pickerVersions[key]=(pickerVersions[key]||0)+1, owner=currentOwner();
    const valid=()=>pickerVersions[key]===version&&currentOwner()===owner;
    try{
      await loadDirectory();if(!valid())return;
      const local=sortedVenues(directory,query,category);
      render(local.slice(0,25),query?'Searching the California directory…':'Choose a venue or search by name.');
      if(normalizeVenue(query).length<2){render(local.slice(0,25),'');return;}
      const terms=normalizeVenue(query).split(' ');
      const relaxed=terms.length>1&&terms.some(w=>w.length<=2)?terms.reduce((a,b)=>a.length>=b.length?a:b):null;
      const queries=[normalizeVenue(query),...(relaxed?[relaxed]:[])];
      const results=await Promise.allSettled(queries.map(q=>api('/api/california-venues?'+new URLSearchParams({q,category}))));
      if(!valid())return;
      const remote=results.flatMap(r=>r.status==='fulfilled'&&Array.isArray(r.value.venues)?r.value.venues:[]);
      const found=sortedVenues([...remote,...directory],query,category).slice(0,25);
      render(found,results.every(r=>r.status==='rejected')?'Directory lookup unavailable. Showing saved venues.':'');
    }catch(error){if(valid())render([],error.message);}
  }
  function drawPicker(results, message, listId, statusId, selectedId, choose) {
    const box=$(listId), info=$(statusId);
    box.replaceChildren();
    for(const venue of results){
      const b=document.createElement('button');b.type='button';b.className='rd-venue-option';
      const title=document.createElement('strong');title.textContent=venue.name;
      const detail=document.createElement('small');detail.textContent=[venue.category,venue.address].filter(Boolean).join(' · ');
      b.append(title,detail);b.dataset.venueId=venue.id;b.setAttribute?.('aria-pressed',String(venue.id===selectedId));
      if(venue.id===selectedId)b.className+=' selected';
      b.onclick=()=>choose(venue);box.append(b);
    }
    info.textContent=message||(!results.length?'No matching venue. Try a different name or city.':'Select a venue below.');
  }
  function openPrivateBooking() {
    window.dispatchEvent(new CustomEvent('requestline:dashboard-view',{detail:'bookings'}));
    $('scheduleAdd').click?.();
  }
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

  let scheduleChoice = null;
  let scheduleTimer;
  function showScheduleOptions(results,message) {
    options=results;
    chooser.replaceChildren(new Option('Choose a venue',''),...options.map((v,i)=>new Option(v.name,i)));
    const selected=options.findIndex(v=>v.id===scheduleChoice);
    chooser.value=selected<0?'':String(selected);
    form.hidden=selected<0;
    drawPicker(results,message,'tonightVenueResults','tonightPickerStatus',scheduleChoice,v=>{
      scheduleChoice=v.id;
      chooser.value=String(options.findIndex(item=>item.id===v.id));
      $('tonightSelectedVenue').textContent='Selected: '+v.name;
      form.hidden=false;showScheduleOptions(results,message);
    });
  }
  function findScheduleVenues() {
    if(!current||guestSlug)return;
    searchDirectory('schedule',$('tonightSearch').value,$('tonightCategory').value||'all',showScheduleOptions);
  }
  search.onsubmit=event=>{event.preventDefault();findScheduleVenues();};
  $('tonightSearch').addEventListener('input',()=>{
    scheduleChoice=null;form.hidden=true;pickerVersions.schedule=(pickerVersions.schedule||0)+1;clearTimeout(scheduleTimer);scheduleTimer=setTimeout(findScheduleVenues,250);
  });
  $('tonightCategory').addEventListener('change',()=>{scheduleChoice=null;form.hidden=true;findScheduleVenues();});
  $('tonightSearch').addEventListener('focus',findScheduleVenues);
  $('tonightPrivateBooking').addEventListener('click',openPrivateBooking);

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
      if (!venue?.id) throw new Error('Choose a venue from the results.');
      const venueId = venue.id;
      const {set} = await api('/api/venue-sets', 'POST', {venueId, start, end});
      scheduleChoice=null;chooser.value='';form.hidden = true;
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
  let checkInTimer;
  function findCheckInVenues() {
    if (!checkInDialog.open || checkInSaving) return;
    checkInLoading=true;updateCheckIn();
    return searchDirectory('checkin',$('djCheckInSearch').value,$('djCheckInCategory').value||'all',(results,message)=>{
      if(!checkInDialog.open||checkInSaving)return;
      const selected=rosterSelect.value;
      checkInRoster=results;
      rosterSelect.replaceChildren(new Option('Choose a venue',''),...results.map(v=>new Option(v.name+' · '+v.address,v.id)));
      rosterSelect.value=results.some(v=>v.id===selected)?selected:'';
      rosterSelect.disabled=!results.length;
      checkInLoading=false;
      $('djCheckInSelectedVenue').textContent=rosterSelect.value?'Selected: '+results.find(v=>v.id===rosterSelect.value).name:'';
      drawPicker(results,message,'djCheckInResults','djCheckInPickerStatus',rosterSelect.value,v=>{
        rosterSelect.value=v.id;$('djCheckInSelectedVenue').textContent='Selected: '+v.name;
        for(const node of $('djCheckInResults').children||[]) {const chosen=node.dataset.venueId===v.id;node.setAttribute?.('aria-pressed',String(chosen));node.className='rd-venue-option'+(chosen?' selected':'');}
        updateCheckIn();
      });
      updateCheckIn();
    });
  }
  $('djCheckInSearch').addEventListener('input',()=>{
    if(checkInSaving)return;
    rosterSelect.value='';$('djCheckInSelectedVenue').textContent='';checkInLoading=true;updateCheckIn();
    pickerVersions.checkin=(pickerVersions.checkin||0)+1;clearTimeout(checkInTimer);checkInTimer=setTimeout(findCheckInVenues,250);
  });
  $('djCheckInCategory').addEventListener('change',()=>{
    rosterSelect.value='';$('djCheckInSelectedVenue').textContent='';findCheckInVenues();
  });
  $('djCheckInPrivateBooking').addEventListener('click',()=>{if(!checkInSaving){checkInDialog.close();openPrivateBooking();}});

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
    ++checkInAttempt;
    checkInForm.reset();
    checkInForm.elements.djCheckInMode.value = 'timed';
    endInput.value = localInput(new Date(Date.now() + 2 * 60 * 60 * 1000));
    rosterSelect.replaceChildren(new Option('Loading your locations…', ''));
    rosterSelect.disabled = true;
    checkInLoading = true;
    statusCheckIn.textContent = '';
    updateCheckIn();
    checkInDialog.showModal();
    $('djCheckInSearch').value='';$('djCheckInCategory').value='all';
    $('djCheckInSelectedVenue').textContent='';
    await findCheckInVenues();
  });
  checkInForm.addEventListener('change', updateCheckIn);
  endInput.addEventListener('input', updateCheckIn);
  checkInDialog.addEventListener('close', () => { checkInAttempt++; pickerVersions.checkin=(pickerVersions.checkin||0)+1; checkInLoading = false; });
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
    $('djCheckInSearch').disabled=true;$('djCheckInCategory').disabled=true;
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
      $('djCheckInSearch').disabled=false;$('djCheckInCategory').disabled=false;
      for (const option of checkInForm.querySelectorAll('input[type=radio]')) option.disabled = false;
      updateCheckIn();
    }
  });
  const refresh = () => current && !guestSlug ? loadSets().catch(error => note(error.message)) : Promise.resolve();
  window.addEventListener('requestline:dj-availability', renderVenueCheckIn);
  window.addEventListener('requestline:dj-ready', () => {
    directoryLoad=null;directoryOwner=undefined;directory=[];roster=[];
    findScheduleVenues();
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
  if (current && !guestSlug) {refresh();findScheduleVenues();}
})();
