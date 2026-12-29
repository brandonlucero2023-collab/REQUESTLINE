(() => {
  const dashboard = $('dashboard');
  const workspace = $('djWorkspace');
  const nav = dashboard.querySelector('.desktop-dj-tabs');
  const mobileNav = dashboard.querySelector('.dj-mobile-nav');
  const mobileTools = dashboard.querySelector('.dj-mobile-tools');
  const mobileButtons = [...mobileNav.querySelectorAll('button'), ...mobileTools.querySelectorAll('button')];
  const tabs = [...nav.querySelectorAll('[data-desktop-tab]')];
  const panels = [...workspace.querySelectorAll('[data-desktop-view]')];
  const scheduleFilters = [...workspace.querySelectorAll('[data-schedule-filter]')];
  const hasSchedule = tabs.some(tab => tab.dataset.desktopTab === 'schedule');
  let scheduleFilter = 'menu';
  const scheduleTitles = {menu:'My Schedule',all:'Upcoming events',sets:'Venue sets',bookings:'My bookings',inquiries:'Booking inquiries',calendar:'Calendar sync'};
  const scheduleDescriptions = {menu:'Manage your bookings, venue sets and calendar.',all:'Your bookings and venue sets in one timeline.',sets:'Post and manage public venue appearances.',bookings:'Add, edit and manage your bookings.',inquiries:'Review incoming booking requests.',calendar:'Connect your calendar and import bookings.'};
  function applyScheduleFilter(filter, focus = false) {
    scheduleFilter = Object.hasOwn(scheduleTitles,filter) ? filter : 'menu';
    const menu = $('djScheduleMenu'), back = $('djScheduleBack'), title = $('djScheduleHubTitle'), description = $('djScheduleDescription');
    if (menu) menu.hidden = scheduleFilter !== 'menu';
    if (back) back.hidden = scheduleFilter === 'menu';
    if (title) title.textContent = scheduleTitles[scheduleFilter];
    if (description) description.textContent = scheduleDescriptions[scheduleFilter];
    for (const button of scheduleFilters) button.setAttribute('aria-pressed', String(button.dataset.scheduleFilter === scheduleFilter));
    for (const panel of panels) {
      const kind = panel.dataset.scheduleKind;
      if (kind) panel.toggleAttribute('data-schedule-hidden', kind !== scheduleFilter);
    }
    const summary = $('djScheduleCombined');
    if (summary) summary.hidden = scheduleFilter !== 'all';
    if (focus && title) { title.focus({preventScroll:true}); title.closest('section').scrollIntoView({block:'start'}); }
  }
  for (const button of scheduleFilters) button.addEventListener('click', () => applyScheduleFilter(button.dataset.scheduleFilter,true));
  if ($('djScheduleBack')) $('djScheduleBack').addEventListener('click', () => applyScheduleFilter('menu',true));
  const range = $('djMetricRange');
  const chart = $('djMetricChart');
  const status = $('djMetricStatus');
  const displayNumber = new Intl.NumberFormat();
  let latestRequests = null;
  let displayedBins;

  const desktop = window.matchMedia('(min-width: 960px)');
  const extra = $('djOverviewExtra');
  const metrics = workspace.querySelector('.dj-metric-grid');
  const left = document.createElement('div');
  const right = document.createElement('div');
  left.className = 'dj-overview-column dj-overview-main';
  right.className = 'dj-overview-column dj-overview-sidebar';
  // Keep all Overview panels in the named columns. Conditional payment cards
  // must not change where the browser auto-places the main Overview content.
  const primary = [
    workspace.querySelector('.dj-workspace-announcements'),
    workspace.querySelector('.dj-dashboard-analytics'),
    workspace.querySelector('.rl-tip-summary[data-desktop-view="overview"]'),
    $('rlPaymentSetupOverview'),
    extra,
    workspace.querySelector('.dj-workspace-queue')
  ];
  const secondary = [workspace.querySelector('.desktop-quick-actions')];
  const positions = new Map([...primary, ...secondary, metrics].filter(Boolean).map(node => {
    const marker = document.createComment('desktop overview position');
    node.before(marker);
    return [node, marker];
  }));
  let arranged = false;
  function arrangeOverview() {
    const active = desktop.matches && workspace.dataset.desktopCurrent === 'overview';
    if (active === arranged) return;
    arranged = active;
    workspace.classList.toggle('dj-overview-arranged', active);
    if (active) {
      workspace.append(left, right);
      left.append(...primary.filter(Boolean));
      right.append(...secondary.filter(Boolean));
      $('djOverviewMetrics').append(metrics);
    } else {
      for (const [node, marker] of positions) marker.after(node);
      left.remove();
      right.remove();
    }
  }
  if (desktop.addEventListener) desktop.addEventListener('change', arrangeOverview);
  else desktop.addListener(arrangeOverview);
  let overviewQr;
  let overviewSets = null;
  let overviewBookings = [];
  let overviewSignature;
  const statusNames = {pending:'Pending', accepted:'Accepted', played:'Played', skipped:'Passed'};
  const dateFormat = new Intl.DateTimeFormat(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'});
  function overviewRow(box, icon, title, subtitle, statusText, statusKey) {
    const row = document.createElement('div');
    row.className = 'dj-overview-row';
    const mark = document.createElement('span');
    mark.className = 'dj-overview-row-icon';
    mark.setAttribute('aria-hidden','true');
    mark.textContent = icon;
    const copy = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = title;
    const sub = document.createElement('small');
    sub.textContent = subtitle;
    copy.append(name, sub);
    row.append(mark,copy);
    if (statusText) {
      const state = document.createElement('span');
      state.className = 'dj-overview-status';
      if (statusKey) state.dataset.state = statusKey;
      state.textContent = statusText;
      row.append(state);
    }
    box.append(row);
  }
  function overviewEmpty(box, message) {
    const p = document.createElement('p');
    p.className = 'dj-overview-empty';
    p.textContent = message;
    box.append(p);
  }
  function requestName(r) { return r.kind === 'birthday' ? (r.birthdayName || 'Birthday shout-out') : (r.song || 'Song request'); }
  function renderOverview() {
    const signature = JSON.stringify([latestRequests, overviewQr, overviewSets, overviewBookings]);
    if (signature === overviewSignature) return;
    overviewSignature = signature;
    const recent = $('djOverviewRecent'), activity = $('djOverviewActivity'), upcoming = $('djOverviewSets');
    recent.replaceChildren(); activity.replaceChildren(); upcoming.replaceChildren();
    const requests = (latestRequests || []).slice().sort((a,b)=>b.created-a.created);
    for (const r of requests.slice(0,3)) {
      overviewRow(recent,r.kind==='birthday'?'☆':'♫',requestName(r),r.kind==='birthday'?'Birthday shout-out':(r.artist||'Song request'),statusNames[r.status]||'Request',r.status);
    }
    if (!requests.length) overviewEmpty(recent,latestRequests?'No guest requests yet. Share your QR to get started.':'Loading requests…');
    if (overviewQr) overviewRow(activity,'▦','QR scans today',displayNumber.format(overviewQr.total)+' total scans',displayNumber.format(overviewQr.today),'scan');
    for (const r of requests.slice(0,2)) {
      const stamp = new Date(r.created);
      overviewRow(activity,r.kind==='birthday'?'☆':'♫',requestName(r),Number.isFinite(stamp.getTime())?'Received '+dateFormat.format(stamp):'Guest request',statusNames[r.status]||'Request',r.status);
    }
    if (!overviewQr && !requests.length) overviewEmpty(activity,'Guest activity will appear here.');
    const future = [...(overviewSets || []),...overviewBookings.map(e=>({...e,venue:{name:e.title},schedule:true}))].filter(s=>Number(s.end)>Date.now()).sort((a,b)=>a.start-b.start);
    for (const set of future.slice(0,3)) {
      const start = new Date(set.start), end = new Date(set.end);
      if (!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())) continue;
      overviewRow(upcoming,'▦',set.venue?.name||'Venue set',dateFormat.formatRange ? dateFormat.formatRange(start,end) : dateFormat.format(start)+' – '+dateFormat.format(end),set.schedule?(set.visibility==='public'?'Public':'Private'):(Number(set.start)<=Date.now()?'Live':'Scheduled'),'scheduled');
    }
    if (!future.length) overviewEmpty(upcoming,overviewSets?'No upcoming bookings. Add your next booking or venue set.':'Loading venue sets…');
    const combined = $('djScheduleCombinedList');
    if (combined) {
      combined.replaceChildren();
      for (const event of future) {
        const start = new Date(event.start), end = new Date(event.end);
        if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) continue;
        const label = event.schedule ? (event.visibility==='public'?'Public booking':'Private booking') : (Number(event.start)<=Date.now()?'Live venue set':'Venue set');
        overviewRow(combined,event.schedule?'▦':'♪',event.venue?.name || 'Event',dateFormat.formatRange ? dateFormat.formatRange(start,end) : dateFormat.format(start)+' – '+dateFormat.format(end),label,'scheduled');
      }
      if (!combined.childElementCount) overviewEmpty(combined,overviewSets===null?'Loading your schedule…':'No upcoming events. Add a booking or post a venue set below.');
    }
  }
  window.addEventListener('requestline:dj-schedule', ({detail}) => {if(Array.isArray(detail)){overviewBookings=detail;renderOverview();}});
  window.addEventListener('requestline:dj-venue-sets', ({detail}) => {
    if (Array.isArray(detail)) { overviewSets = detail; renderOverview(); }
  });
  window.addEventListener('requestline:dj-bookings', ({detail}) => {
    if (Array.isArray(detail)) {
      $('djOverviewBookings').textContent = displayNumber.format(detail.length)+' booking '+(detail.length===1?'inquiry':'inquiries')+' · View all ›';
      const count = $('djScheduleInquiryCount');
      if (count) count.textContent = displayNumber.format(detail.length)+' booking '+(detail.length===1?'inquiry':'inquiries');
    }
  });


  function openView(view, focus = false) {
    if (hasSchedule && ['schedule','sets','bookings','inquiries','calendar'].includes(view)) {
      const filter = view === 'schedule' ? 'menu' : view;
      view = 'schedule';
      applyScheduleFilter(filter);
    }
    const selected = tabs.find(tab => tab.dataset.desktopTab === view);
    if (!selected) return;
    workspace.dataset.desktopCurrent = view;
    arrangeOverview();
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab === selected));
    for (const tab of mobileButtons) tab.setAttribute('aria-pressed', String(tab.dataset.desktopOpen === view));
    for (const panel of panels) {
      panel.toggleAttribute('data-desktop-hidden', !panel.dataset.desktopView.split(' ').includes(view));
    }
    if (focus) {
      if (selected.getClientRects().length) selected.focus();
      else {
        const visibleTab = mobileButtons.find(tab => tab.dataset.desktopOpen === view);
        if (visibleTab) visibleTab.focus({preventScroll: true});
        if (visibleTab && mobileNav.contains(visibleTab)) workspace.scrollIntoView({block: 'start'});
      }
    }
  }

  function showDashboard() {
    if (!current || guestSlug) return;
    document.body.classList.add('signed-in-dj');
    $('desktopDJName').textContent = current.name;
    $('desktopGuestLink').href = '/?' + new URLSearchParams({dj: current.slug});
  }

  const alertPanel = $('djRequestAlert');
  const seenRequestIds = new Set();
  let alertOwner;
  let pendingAlerts = [];
  function setupAlertSound(alertSound, status, autoEnable = false) {
    let soundContext;
    let soundEnabled = false;
    let nextSoundTime = 0;

    function playAlertSound(birthday = false) {
      if (!soundEnabled || soundContext?.state !== 'running') return;
      const start = Math.max(soundContext.currentTime, nextSoundTime);
      nextSoundTime = start + .5;
      const notes = birthday ? [523.25, 659.25, 783.99] : [587.33, 783.99];
      notes.forEach((frequency, index) => {
        const time = start + index * .12;
        const tone = soundContext.createOscillator();
        const volume = soundContext.createGain();
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(.001, time);
        volume.gain.exponentialRampToValueAtTime(.16, time + .018);
        volume.gain.exponentialRampToValueAtTime(.001, time + .15);
        tone.connect(volume).connect(soundContext.destination);
        tone.start(time);
        tone.stop(time + .16);
      });
    }

    let choseSound = false;
    async function toggleSound() {
      choseSound = true;
      alertSound.disabled = true;
      try {
        if (soundEnabled) {
          soundEnabled = false;
          status.textContent = 'Sound off.';
        } else {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (!AudioContext) throw new Error('Audio is unavailable.');
          soundContext ||= new AudioContext();
          await soundContext.resume();
          if (soundContext.state !== 'running') throw new Error('Audio is unavailable.');
          soundEnabled = true;
          status.textContent = 'Sound on for this session.';
          playAlertSound();
        }
      } catch {
        soundEnabled = false;
        status.textContent = 'Sound unavailable. On-screen alerts are active.';
      } finally {
        alertSound.textContent = soundEnabled ? '🔔 Mute alert sound' : '🔔 Enable alert sound';
        alertSound.setAttribute('aria-pressed', String(soundEnabled));
        alertSound.disabled = false;
      }
    }
    alertSound.addEventListener('click', toggleSound);
    if (autoEnable) for (const form of [$('requestForm'), $('birthdayForm')]) {
      form.addEventListener('submit', () => {
        if (!choseSound && !soundEnabled) void toggleSound();
      },{capture:true});
    }
    return playAlertSound;
  }
  const playAlertSound = setupAlertSound($('djAlertSound'), $('djAlertSoundStatus'));

  if (guestSlug) {
    const guestAlertPanel = $('guestRequestAlert');
    let alertReceiptId = null;
    const guestAlerts = [];
    const playGuestSound = setupAlertSound($('guestAlertSound'), $('guestAlertSoundStatus'), true);
    $('guestRequestAlertClose').addEventListener('click', nextGuestAlert);
    $('guestRequestAlertOpen').addEventListener('click', () => {
      guestAlertPanel.hidden = true;
      const receipt = requestReceipts.get(alertReceiptId);
      const target = receipt?.card || $('guestRequestRepliesTitle');
      target.tabIndex = -1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center'});
      nextGuestAlert();
    });
    function nextGuestAlert() {
      guestAlerts.pop();
      if (guestAlerts.length) showGuestAlert(guestAlerts.at(-1));
      else guestAlertPanel.hidden=true;
    }
    function showGuestAlert({result,statusChanged,receiptId,replyChanged}) {
      alertReceiptId = receiptId;
      const birthday = result.kind === 'birthday';
      const titles = {
        pending: 'Request back in the queue',
        accepted: birthday ? '🎂 Birthday shout-out accepted' : '✅ Song request accepted',
        skipped: birthday ? 'Birthday shout-out passed' : 'Song request passed',
        played: birthday ? '🎤 Birthday shout-out given' : '🎵 Your song was played'
      };
      $('guestRequestAlertTitle').textContent = replyChanged ? '💬 DJ replied' : (statusChanged ? titles[result.status] || 'Request updated' : 'Request updated');
      $('guestRequestAlertDetail').textContent = (replyChanged ? result.djReply : result.title) + (guestAlerts.length>1?' · '+guestAlerts.length+' updates':'');
      $('guestRequestAlertOpen').textContent = replyChanged ? 'View reply' : 'View request';
      guestAlertPanel.hidden = false;
    }
    window.addEventListener('requestline:guest-request-update', ({detail}) => {
      guestAlerts.push(detail);
      showGuestAlert(guestAlerts.at(-1));
      playGuestSound(detail.result.kind==='birthday');
    });
  }

  function clearRequestAlert() {
    pendingAlerts = [];
    alertPanel.hidden = true;
  }
  $('djRequestAlertClose').addEventListener('click', clearRequestAlert);
  // The entire banner is a touch target; its dismiss button stays independent.
  function tapBanner(panel, open, close, action) {
    open.addEventListener('click', action);
    panel.style.cursor = 'pointer';
    panel.addEventListener('click', event => {
      if (!open.contains(event.target) && !close.contains(event.target)) action();
    });
  }
  function revealQueueRequest(request, revealReply = false) {
    openView('requests', true);
    const currentRequest = latestRequests?.find(r => r.id === request?.id);
    if (currentRequest) {
      djQueueFilters.find(tab => tab.dataset.queueFilter === djQueueGroup(currentRequest))?.click();
    } else if (!revealReply) {
      djQueueFilters.find(tab => tab.dataset.queueFilter === 'pending')?.click();
    }
    const queue = $('queue');
    const card = currentRequest && [...queue.querySelectorAll('[data-queue-id]')].find(
      node => node.dataset.queueId === String(currentRequest.id)
    );
    if (card) {
      if (revealReply) { const details = card.querySelector('details'); if (details) details.open = true; }
      card.tabIndex = -1;
      card.focus({preventScroll:true});
      card.scrollIntoView({block:'center'});
      return true;
    }
    queue.scrollIntoView({block:'start'});
    return false;
  }
  tapBanner(alertPanel, $('djRequestAlertOpen'), $('djRequestAlertClose'), () => {
    const newest = pendingAlerts.reduce((latest, request) => !latest || request.created > latest.created ? request : latest, null);
    revealQueueRequest(newest);
    clearRequestAlert();
  });

  function announceNewRequests(requests) {
    const owner = current?.id;
    if (!owner || guestSlug) return;
    if (alertOwner !== owner) {
      alertOwner = owner;
      clearRequestAlert();
      seenRequestIds.clear();
      for (const request of requests) seenRequestIds.add(request.id);
      return;
    }

    const arrivals = [];
    for (const request of requests) {
      if (seenRequestIds.has(request.id)) continue;
      seenRequestIds.add(request.id);
      if (request.status === 'pending') arrivals.push(request);
    }
    if (!arrivals.length) return;
    pendingAlerts.push(...arrivals);
    const birthdays = pendingAlerts.filter(request => request.kind === 'birthday').length;
    const songs = pendingAlerts.length - birthdays;
    const latest = pendingAlerts.reduce((newest, request) => request.created > newest.created ? request : newest);
    const birthday = latest.kind === 'birthday';
    $('djRequestAlertTitle').textContent = pendingAlerts.length === 1
      ? (birthday ? '🎂 New birthday shout-out' : '🎵 New song request')
      : [songs && songs + (songs === 1 ? ' song request' : ' song requests'),
          birthdays && birthdays + (birthdays === 1 ? ' birthday shout-out' : ' birthday shout-outs')].filter(Boolean).join(' · ');
    $('djRequestAlertDetail').textContent = birthday ? latest.birthdayName : [latest.song, latest.artist].filter(Boolean).join(' — ');
    alertPanel.hidden = false;
    playAlertSound(arrivals.some(request => request.kind === 'birthday'));
  }

  const replyPanel = $('djGuestReplyAlert');
  let reactionOwner, reactionCursors = {}, reactionAlerts = [];
  function saveReactionAlerts() {
    if (!reactionOwner) return;
    try { sessionStorage.setItem('rl-reaction-unread:'+reactionOwner, JSON.stringify(reactionAlerts)); } catch {}
  }
  function renderUnreadReplyBadges() {
    for (const card of $('queue').querySelectorAll('[data-queue-id]')) {
      const id = card.dataset.queueId;
      const unread = reactionAlerts.filter(item => String(item.request.id) === id);
      let badge = card.querySelector('[data-unread-reply]');
      if (!unread.length) { badge?.remove(); continue; }
      if (!badge) {
        badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'btn';
        badge.dataset.unreadReply = '';
        badge.style.cssText = 'width:100%;margin-top:8px;color:#fff;background:#642c82;border:1px solid #e1a5ff;border-radius:12px;padding:12px;text-align:left;font-weight:750';
        badge.addEventListener('click', () => {
          const item = reactionAlerts.find(entry => String(entry.request.id) === id);
          if (item && revealQueueRequest(item.request, true)) {
            reactionAlerts = reactionAlerts.filter(entry => String(entry.request.id) !== id);
            saveReactionAlerts();
            showReactionAlert();
          }
        });
        const top = card.querySelector('.dj-queue-card-top');
        if (top) top.after(badge); else card.prepend(badge);
      }
      badge.textContent = '💬 ' + unread.length + (unread.length === 1 ? ' new guest reply' : ' new guest replies') + ' · ' + unread.at(-1).event.value + '  ›';
    }
  }
  // Queue cards are recreated when polling returns an updated request.
  new MutationObserver(renderUnreadReplyBadges).observe($('queue'), {childList:true});
  function showReactionAlert() {
    const item = reactionAlerts[0];
    replyPanel.hidden = !item;
    if (item) {
      $('djGuestReplyAlertDetail').textContent = item.event.value + ' · ' + (item.request.birthdayName || item.request.song || 'Request') + (reactionAlerts.length>1?' · '+reactionAlerts.length+' new replies':'');
    }
    // Put a lone reply banner in the normal, lower alert position.
    replyPanel.style.bottom = alertPanel.hidden ? '' : 'calc(140px + env(safe-area-inset-bottom,0px))';
    renderUnreadReplyBadges();
  }
  new MutationObserver(showReactionAlert).observe(alertPanel, {attributes:true,attributeFilter:['hidden']});
  function advanceReactionAlert() {
    reactionAlerts.shift();
    saveReactionAlerts();
    showReactionAlert();
  }
  $('djGuestReplyAlertClose').onclick = advanceReactionAlert;
  tapBanner(replyPanel, $('djGuestReplyAlertOpen'), $('djGuestReplyAlertClose'), () => {
    const item = reactionAlerts[0];
    if (!item || !revealQueueRequest(item.request,true)) return;
    advanceReactionAlert();
  });
  function announceReactions(requests) {
    const owner=current?.id;
    if(!owner || guestSlug)return;
    const key='rl-reaction-cursors:'+owner;
    const first=reactionOwner!==owner;
    if(first){
      reactionOwner=owner;reactionAlerts=[];reactionCursors={};
      try {
        reactionCursors=JSON.parse(sessionStorage.getItem(key)||'{}')||{};
        reactionAlerts=JSON.parse(sessionStorage.getItem('rl-reaction-unread:'+owner)||'[]')||[];
      } catch {reactionCursors={};reactionAlerts=[];}
    }
    const requestIds = new Set(requests.map(request => request.id));
    reactionAlerts = reactionAlerts.filter(item => requestIds.has(item.request.id));
    const next={};
    for(const request of requests){
      const events=request.guestReactionEvents||[];
      const last=events.at(-1)?.id||0;
      const baseline=Object.hasOwn(reactionCursors,request.id)?reactionCursors[request.id]:(first?last:0);
      for(const event of events.filter(e=>e.id>baseline)) {
        if (!reactionAlerts.some(item => item.request.id===request.id && item.event.id===event.id)) {
          reactionAlerts.push({request,event});
          playAlertSound();
        }
      }
      if(events.length || Date.now()-request.created<86400000)next[request.id]=Math.max(last,baseline);
    }
    reactionCursors=next;
    try{sessionStorage.setItem(key,JSON.stringify(next));}catch{}
    saveReactionAlerts();
    showReactionAlert();
  }

  const tipPanel = $('djTipAlert');
  const seenTipIds = new Set();
  const tipCurrency = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
  let tipOwner;
  let pendingTipCount = 0;
  let tipStorageKey;
  let pendingTipCents = 0;

  function clearTipAlert() {
    pendingTipCount = pendingTipCents = 0;
    tipPanel.hidden = true;
  }
  $('djTipAlertClose').addEventListener('click', clearTipAlert);

  function announceTips(tips) {
    if (!Array.isArray(tips) || !current?.id || guestSlug) return;
    if (tipOwner !== current.id) {
      tipOwner = current.id;
      clearTipAlert();
      seenTipIds.clear();
      tipStorageKey = 'requestline.tip-seen.' + current.id;
      try { for (const id of JSON.parse(localStorage.getItem(tipStorageKey) || '[]')) seenTipIds.add(id); } catch {}
      // Show recent unseen tips on reopen, including payments while the dashboard was closed.
    }
    const arrivals = tips.filter(tip => !seenTipIds.has(tip.id));
    if (!arrivals.length) return;
    for (const tip of arrivals) {
      seenTipIds.add(tip.id);
      pendingTipCount++;
      pendingTipCents += tip.cents;
    }
    try { localStorage.setItem(tipStorageKey, JSON.stringify([...seenTipIds].slice(-200))); } catch {}
    $('djTipAlertTitle').textContent = pendingTipCount === 1 ? '💜 Tip received!' : '💜 ' + pendingTipCount + ' tips received';
    $('djTipAlertDetail').textContent = tipCurrency.format(pendingTipCents / 100);
    tipPanel.hidden = false;
    playAlertSound();
  }

  const tipMethods={stripe:'Stripe',venmo:'Venmo',cashapp:'Cash App',paypal:'PayPal',zelle:'Zelle',applepay:'Apple Pay',googlepay:'Google Pay',cash:'Cash',other:'Other'};
  const tipDetails=document.createElement('details');tipDetails.className='rd-log-tip';
  const tipToggle=document.createElement('summary');
  const logIcon=document.createElement('span');logIcon.className='rd-payment-icon';logIcon.textContent='＋';logIcon.setAttribute('aria-hidden','true');
  const logCopy=document.createElement('span');logCopy.className='rd-payment-label';
  const logTitle=document.createElement('strong');logTitle.textContent='Log received tip';
  const logDesc=document.createElement('small');logDesc.textContent='Record an external or cash tip';
  logCopy.append(logTitle,logDesc);tipToggle.append(logIcon,logCopy);tipDetails.append(tipToggle);
  const tipForm=document.createElement('form');
  const addField=(label,input)=>{const l=document.createElement('label');l.textContent=label;l.append(input);tipForm.append(l);return input;};
  const method=addField('Payment method',document.createElement('select'));
  for(const [key,name] of Object.entries(tipMethods)){if(key==='stripe')continue;const opt=document.createElement('option');opt.value=key;opt.textContent=name;method.append(opt);}
  const amountField=addField('Amount ($)',document.createElement('input'));amountField.type='number';amountField.min='0.01';amountField.max='10000';amountField.step='0.01';amountField.required=true;
  const dateField=addField('Received on',document.createElement('input'));dateField.type='datetime-local';dateField.required=true;
  const localNow=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
  dateField.value=localNow();
  const requestSelect=addField('Attach to request (optional)',document.createElement('select'));
  function updateTipRequests(requests) {
    const selected=requestSelect.value;
    const signature=JSON.stringify(requests.slice(0,100).map(r=>r.id));
    if(requestSelect.dataset.signature===signature)return;
    requestSelect.dataset.signature=signature;
    requestSelect.replaceChildren(new Option('Standalone tip',''));
    for(const request of requests.slice(0,100)){
      const title=[request.birthdayName||request.song,request.artist,request.guest].filter(Boolean).join(' · ');
      requestSelect.add(new Option(title+' · '+new Date(request.created).toLocaleString(), request.id));
    }
    if([...requestSelect.options].some(o=>o.value===selected))requestSelect.value=selected;
  }
  updateTipRequests([]);
  const tipNote=document.createElement('p');tipNote.className='small';tipNote.textContent='Record only money you have received. Manual entries are not provider verified. Do not duplicate Stripe-confirmed tips.';
  const tipSave=document.createElement('button');tipSave.type='submit';tipSave.className='primary';tipSave.textContent='Save tip';
  const tipFeedback=document.createElement('p');tipFeedback.className='small';tipFeedback.setAttribute('role','status');
  tipForm.append(tipNote,tipSave,tipFeedback);tipDetails.append(tipForm);
  $('djTipsRecentPayments').before(tipDetails);
  let pendingManualId=null, pendingManualKey=null;
  tipForm.addEventListener('submit',async(e)=>{e.preventDefault();tipSave.disabled=true;tipFeedback.textContent='';try{
    const cents=Math.round(Number(amountField.value)*100),created=new Date(dateField.value).getTime();
    const key=JSON.stringify([method.value,cents,created,requestSelect.value]);
    if(!pendingManualId||key!==pendingManualKey){pendingManualId=crypto.randomUUID();pendingManualKey=key;}
    const result=await api('/api/me/manual-tips','POST',{id:pendingManualId,cents,paymentMethod:method.value,created,requestId:requestSelect.value||undefined});
    renderTipSummary(result.tipSummary);pendingManualId=null;pendingManualKey=null;amountField.value='';dateField.value=localNow();tipFeedback.textContent='Tip recorded.';requestSelect.value='';void refreshDJ();
  }catch(e){tipFeedback.textContent=e.message;}finally{tipSave.disabled=false;}});
  function renderTipSummary(summary) {
    if (!summary) return;
    for (const suffix of ['Overview','Payments']) {
      $('djTips24h'+suffix).textContent = tipCurrency.format(summary.last24hCents / 100);
      $('djTipsTotal'+suffix).textContent = tipCurrency.format(summary.totalCents / 100);
      const list = $('djTipsRecent'+suffix);
      list.replaceChildren();
      const rows = (summary.recent || []).slice(0, suffix === 'Overview' ? 3 : 10);
      if (!rows.length) {const empty=document.createElement('p');empty.className='small';empty.textContent='No recorded tips yet.';list.append(empty);}
      for (const tip of rows) {
        const row = document.createElement('div');row.className='rl-tip-row';
        const when = document.createElement('span');when.textContent = (tipMethods[tip.method] || 'Other') + ' · ' + (tip.verified ? 'Verified' : 'Manual') + ' · ' + new Date(tip.created).toLocaleString();
        const amount = document.createElement('strong');amount.textContent = '+' + tipCurrency.format(tip.cents / 100);
        row.append(when, amount);
        if (suffix === 'Payments' && !tip.verified) {
          const remove = document.createElement('button');remove.type='button';remove.className='btn';remove.textContent='Remove';
          remove.addEventListener('click',async()=>{if(!confirm('Remove this manually recorded tip?'))return;remove.disabled=true;try{const r=await api('/api/me/manual-tips','DELETE',{id:tip.id});renderTipSummary(r.tipSummary);}catch(e){alert(e.message);remove.disabled=false;}});
          row.append(remove);
        }
        list.append(row);
      }
    }
  }
  function drawChart(bins) {
    const key = bins.join(',');
    if (key === displayedBins) return;
    displayedBins = key;
    const ns = 'http://www.w3.org/2000/svg';
    const add = (tag, attrs, content) => {
      const node = document.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      if (content) node.textContent = content;
      chart.append(node);
      return node;
    };
    chart.replaceChildren();
    chart.hidden = !bins.some(Boolean);
    if (chart.hidden) return;
    const max = Math.max(...bins);
    chart.setAttribute('aria-label', 'Requests per night, highest: ' + max);
    const left = 23, right = 596, top = 16, bottom = 147;
    for (const y of [top, 60, 104, bottom]) {
      add('line', {x1: left, x2: right, y1: y, y2: y, class: 'dj-chart-grid'});
    }
    const points = bins.map((count, i) => [
      left + (right - left) * i / (bins.length - 1),
      bottom - (bottom - top) * count / max
    ]);
    const line = points.map(pair => pair.join(',')).join(' ');
    add('polygon', {points: left + ',' + bottom + ' ' + line + ' ' + right + ',' + bottom, class: 'dj-chart-fill'});
    add('polyline', {points: line, class: 'dj-chart-line'});
    if (bins.length <= 30) for (const [i, [x, y]] of points.entries()) {
      if (bins[i]) add('circle', {cx: x, cy: y, r: 4, class: 'dj-chart-point'});
    }
    add('text', {x: left, y: 174, class: 'dj-chart-caption'}, (bins.length - 1) + ' days ago');
    add('text', {x: right, y: 174, 'text-anchor': 'end', class: 'dj-chart-caption'}, 'Today');
  }

  function showMetrics() {
    if (!latestRequests) return;
    const days = [7, 30, 90].includes(Number(range.value)) ? Number(range.value) : 30;
    $('djOverviewRange').textContent = 'Last '+days+' days · QR scans all time';
    const now = new Date();
    // Compare local calendar dates without DST changing the bin index.
    const calendarDay = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    const startDay = calendarDay(now) - days + 1;
    const bins = Array(days).fill(0);
    let songs = 0, accepted = 0, birthdays = 0;
    for (const request of latestRequests) {
      const date = new Date(request.created);
      const i = calendarDay(date) - startDay;
      if (!Number.isInteger(i) || i < 0 || i >= days || date > now) continue;
      if (request.kind === 'birthday') birthdays++;
      else songs++;
      if (request.status === 'accepted' || request.status === 'played') accepted++;
      bins[i]++;
    }
    $('djMetricSongs').textContent = displayNumber.format(songs);
    $('djMetricAccepted').textContent = displayNumber.format(accepted);
    $('djMetricBirthdays').textContent = displayNumber.format(birthdays);
    status.textContent = songs + birthdays
      ? displayNumber.format(songs + birthdays) + ' requests in this period'
      : 'No requests in this period. Share your QR to get started.';
    drawChart(bins);
  }

  dashboard.addEventListener('click', event => {
    const button = event.target.closest('[data-desktop-tab], [data-desktop-open]');
    if (!button) return;
    openView(button.dataset.desktopTab || button.dataset.desktopOpen, Boolean(button.dataset.desktopOpen));
  });
  range.addEventListener('change', showMetrics);
  window.addEventListener('requestline:dashboard-view', event => openView(event.detail));
  window.addEventListener('requestline:dj-ready', showDashboard);
  window.addEventListener('requestline:dj-requests', event => {
    if (!Array.isArray(event.detail?.requests)) return;
    latestRequests = event.detail.requests;
    renderOverview();
    announceNewRequests(latestRequests);
    announceReactions(latestRequests);
    updateTipRequests(latestRequests);
    renderTipSummary(event.detail.tipSummary);
    announceTips(event.detail.tipAlerts);
    showMetrics();
  });
  window.addEventListener('requestline:dj-qr-scans', ({detail: qr}) => {
    overviewQr = qr;
    renderOverview();
    $('djMetricQrTotal').textContent = qr ? displayNumber.format(qr.total) : '—';
    $('djMetricQrBreakdown').textContent = qr
      ? displayNumber.format(qr.today) + ' new today · ' + displayNumber.format(qr.earlier) + ' earlier'
      : 'Scan counts unavailable';
  });
  openView('overview');
  showDashboard();
})();
