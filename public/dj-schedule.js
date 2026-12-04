(() => {
  const el=id=>document.getElementById(id);
  const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const localDate=ms=>{const d=new Date(ms);return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
  const fmt=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
  const dateOnly=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'});
  const times=e=>fmt.format(new Date(e.start))+' – '+fmt.format(new Date(e.end));
  const link=(text,href)=>{const a=make('a',text,'btn');a.href=href;return a;};
  const maps=q=>{const a=link('Directions','https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(q));a.target='_blank';a.rel='noopener noreferrer';return a;};
  let guestSig='', guestBusy=false;
  async function loadPublic(){
    if(!guestSlug||guestBusy)return;
    guestBusy=true;
    try{
      const {events}=await api('/api/public-schedule/'+encodeURIComponent(guestSlug));
      const signature=JSON.stringify(events);
      if(signature===guestSig)return;guestSig=signature;
      const box=el('publicScheduleList');box.replaceChildren();
      for(const e of events){
        const row=make('article',null,'schedule-public-row');row.append(make('strong',e.title),make('p',e.start?times(e):dateOnly.format(new Date(e.date+'T00:00:00Z'))));
        if(e.location)row.append(make('p',e.location),maps(e.location));
        box.append(row);
      }
      el('publicSchedule').hidden=!events.length;
    }catch{guestSig='';el('publicSchedule').hidden=true;el('publicScheduleList').replaceChildren();}
    finally{guestBusy=false;}
  }
  if(guestSlug){loadPublic();setInterval(loadPublic,15000);return;}
  const form=el('scheduleForm'), list=el('scheduleList'), status=el('scheduleStatus'), conn=el('scheduleConnectStatus'), choices=el('scheduleChoices');
  let events=[],directory=[],editId=null,showPast=false,googleId='',calendarItems=[],googleClient,loaded=false;
  const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  function matches(e){
    const title=norm(e.title),location=norm(e.location);
    if(!location&&!/\b(bar|club|lounge|pub|tavern|nightclub)\b/.test(title))return [];
    return directory.filter(v=>{
      const name=norm(v.name),address=norm(v.address);
      return name.length>=5&&(location===name||location.startsWith(name+' ')||title===name||title.startsWith(name+' ')||address.length>10&&location===address);
    }).slice(0,3);
  }
  function venueActions(box,e,v){
    const card=make('div',null,'schedule-suggestion');
    card.append(make('span','VENUE MATCH · VERIFY LOCATION','eyebrow'),make('strong',v.name),make('small',v.address||''));
    const row=make('div',null,'schedule-actions');
    row.append(link('View venue / join roster','/venues?venue='+encodeURIComponent(v.id)));
    if(e.end>Date.now()){
      const a=link('Register public set','/venues?'+new URLSearchParams({select:v.id})+'#registerSetTitle?'+new URLSearchParams({start:String(e.start),end:String(e.end)}));
      a.addEventListener('click',ev=>{if(!confirm('Venue sets are public separately from private bookings. Register only a confirmed public venue performance. Continue to review the time and venue?'))ev.preventDefault();});
      row.append(a);
    }
    const qr=link('Venue QR / print','/print/venue/'+encodeURIComponent(v.id));qr.target='_blank';qr.rel='noopener';row.append(qr);
    card.append(row,make('small','Join the venue roster and register a confirmed set to appear on its REQUESTLINE QR during your performance. Nothing is published automatically.'));
    box.append(card);
  }
  function render(){
    list.replaceChildren();
    const filtered=events.filter(e=>showPast?e.end<=Date.now():e.end>Date.now()).sort((a,b)=>showPast?b.start-a.start:a.start-b.start);
    if(!filtered.length)list.append(make('p',showPast?'No past bookings.':'No upcoming bookings. Add an event or import your calendar.','schedule-empty'));
    for(const e of filtered){
      const row=make('article',null,'schedule-event');
      const head=make('div',null,'schedule-event-head');const info=make('div');
      info.append(make('strong',e.title),make('p',times(e)));if(e.location)info.append(make('p',e.location));
      head.append(info,make('span',e.visibility==='public'?'🌐 Public':'🔒 Private','schedule-visibility'));row.append(head);
      if(e.notes)row.append(make('p',e.notes,'small'));
      if(e.visibility==='public')row.append(make('p','Guests see: '+e.publicTitle+' · '+e.date+(e.showTime?' · event times':'')+(e.publicLocation?' · '+e.publicLocation:''),'small'));
      const actions=make('div',null,'schedule-actions');const edit=make('button','Edit / visibility','btn'),del=make('button','Delete','btn');
      edit.type=del.type='button';edit.onclick=()=>openForm(e);del.onclick=async()=>{if(!confirm('Delete this booking? Any separately registered public venue set must be managed in Venue Sets.'))return;del.disabled=true;try{apply(await api('/api/schedule/'+e.id,'DELETE'));status.textContent='Booking deleted.';}catch(err){status.textContent=err.message;del.disabled=false;}};
      actions.append(edit,del);row.append(actions);
      const found=matches(e);
      if(!showPast&&found.length)for(const v of found)venueActions(row,e,v);
      else if(!showPast&&(/\b(bar|club|lounge|pub|tavern|nightclub|dj set)\b/i.test(e.title+' '+e.location))){
        const find=make('button','Find a venue for this booking ›','btn');find.type='button';find.onclick=()=>{openForm(e);el('scheduleLocation').focus();el('schedulePlaces').textContent='Search the venue name (not a private client address) to link a location.';};row.append(find);
      }
      list.append(row);
    }
  }
  function apply(result){events=result.events||[];loaded=true;render();window.dispatchEvent(new CustomEvent('requestline:dj-schedule',{detail:events}));}
  async function load(){
    try{apply(await api('/api/schedule'));}catch(e){status.textContent=e.message;}
    try{const {venues}=await api('/api/venues');directory=Array.isArray(venues)?venues:[];if(loaded)render();}catch{}
    try{googleId=(await api('/api/schedule/calendar-config')).googleClientId||'';}catch{}
  }
  function visibility(){const pub=el('scheduleVisibility').value==='public';el('schedulePublicFields').hidden=!pub;el('schedulePublicTitle').required=pub;}
  function openForm(e){
    editId=e?.id||null;form.reset();el('scheduleFormTitle').textContent=e?'Edit booking':'New booking';
    const now=Date.now();el('scheduleName').value=e?.title||'';el('scheduleStart').value=localDate(e?.start||now);el('scheduleEnd').value=localDate(e?.end||now+7200000);
    el('scheduleLocation').value=e?.location||'';el('scheduleNotes').value=e?.notes||'';el('scheduleVisibility').value=e?.visibility||'private';el('schedulePublicTitle').value=e?.publicTitle||'';el('schedulePublicLocation').value=e?.publicLocation||'';el('scheduleShowTime').checked=!!e?.showTime;
    el('schedulePlaces').replaceChildren();visibility();form.hidden=false;status.textContent='';form.scrollIntoView({block:'nearest'});el('scheduleName').focus();
  }
  el('scheduleAdd').onclick=()=>openForm();el('scheduleCancel').onclick=()=>{form.hidden=true;editId=null;};el('scheduleVisibility').onchange=visibility;
  el('scheduleHistory').onclick=()=>{showPast=!showPast;el('scheduleHistory').textContent=showPast?'Show upcoming':'Show past';render();};
  form.onsubmit=async ev=>{
    ev.preventDefault();const start=new Date(el('scheduleStart').value).getTime(),end=new Date(el('scheduleEnd').value).getTime();
    const data={title:el('scheduleName').value,start,end,date:el('scheduleStart').value.slice(0,10),location:el('scheduleLocation').value,notes:el('scheduleNotes').value,visibility:el('scheduleVisibility').value,publicTitle:el('schedulePublicTitle').value,publicLocation:el('schedulePublicLocation').value,showTime:el('scheduleShowTime').checked};
    if(data.visibility==='public'&&!confirm('Publish only the guest-facing event name, date, optional venue and selected times?'))return;
    const b=ev.submitter;b.disabled=true;try{apply(await api('/api/schedule'+(editId?'/'+editId:''),editId?'PATCH':'POST',data));form.hidden=true;editId=null;status.textContent='Booking saved.';}catch(e){status.textContent=e.message;}finally{b.disabled=false;}
  };
  el('scheduleMap').onclick=async()=>{
    const term=el('scheduleLocation').value.trim(),box=el('schedulePlaces'),b=el('scheduleMap');if(term.length<3){box.textContent='Enter a venue name first.';return;}
    if(!confirm('Search the venue name or address with the maps provider? Do not send a private client address unless you intend to.'))return;
    b.disabled=true;box.textContent='Searching venues…';
    try{
      const x=await api('/api/place-search?q='+encodeURIComponent(term));const found=[...new Map([...(x.localPlaces||[]),...(x.places||[])].map(v=>[v.id,v])).values()].slice(0,10);
      box.replaceChildren();if(!found.length)box.textContent='No match. You can enter the location manually.';
      for(const v of found){const item=make('div',null,'schedule-place');const pick=make('button',v.name+' · '+v.address,'btn');pick.type='button';pick.onclick=()=>{el('scheduleLocation').value=[v.name,v.address].filter(Boolean).join(', ');box.replaceChildren();box.append(make('p','Location selected. Save your booking to keep it.','small'));if(/^[a-f0-9]{48}$/.test(v.id)){if(!directory.some(d=>d.id===v.id))directory.push(v);const e={start:new Date(el('scheduleStart').value).getTime(),end:new Date(el('scheduleEnd').value).getTime()};venueActions(box,e,v);}else if(x.provider==='google'){box.append(link('View Maps venue / register on REQUESTLINE','/venues?place='+encodeURIComponent(v.id)));}};item.append(pick);box.append(item);}
    }catch(e){box.textContent=e.message;}finally{b.disabled=false;}
  };
  el('scheduleSync').onclick=()=>{el('scheduleConnect').hidden=!el('scheduleConnect').hidden;};
  el('scheduleApple').onclick=()=>{conn.textContent='Direct Apple device calendar access requires the future native app. You can add an Apple Calendar event manually today.';};
  const googleButton=el('scheduleGoogle');
  async function receiveToken(result){
    if(result.error||!result.access_token){conn.textContent='Google Calendar authorization was not granted.';return;}
    googleButton.disabled=true;conn.textContent='Reading your upcoming events…';
    try{
      const now=new Date(),end=new Date(now.getTime()+90*86400000);let page='',items=[];
      do{
        const q=new URLSearchParams({timeMin:now.toISOString(),timeMax:end.toISOString(),singleEvents:'true',orderBy:'startTime',maxResults:'250',fields:'nextPageToken,items(id,summary,location,start,end,status)'});
        if(page)q.set('pageToken',page);
        const res=await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?'+q,{headers:{Authorization:'Bearer '+result.access_token}});
        if(!res.ok)throw Error('Google Calendar could not be read. Check calendar permission and try again.');
        const payload=await res.json();items.push(...(payload.items||[]));page=payload.nextPageToken||'';
      }while(page&&items.length<1000);
      calendarItems=items.filter(i=>i.status!=='cancelled'&&i.start&&i.end).map(i=>{const start=new Date(i.start.dateTime||i.start.date+'T00:00:00').getTime(),end=new Date(i.end.dateTime||i.end.date+'T00:00:00').getTime();return{sourceId:i.id,title:(i.summary||'Calendar event').slice(0,120),location:(i.location||'').slice(0,240),start,end,date:Number.isFinite(start)?localDate(start).slice(0,10):''};}).filter(i=>i.sourceId&&Number.isFinite(i.start)&&Number.isFinite(i.end)&&i.end>i.start);
      choices.replaceChildren();
      const existing=new Set(events.filter(e=>e.source==='google').map(e=>e.sourceId));
      for(const [index,e] of calendarItems.entries()){const label=make('label',null,'schedule-choice'),check=make('input');check.type='checkbox';check.value=String(index);check.disabled=existing.has(e.sourceId);label.append(check,make('span',e.title+' · '+times(e)+(check.disabled?' · Already imported':'')));choices.append(label);}
      el('scheduleImport').hidden=!calendarItems.length;conn.textContent=calendarItems.length?'Choose only the bookings you want to import. No events are saved until you submit.':'No upcoming calendar events found.';
    }catch(e){conn.textContent=e.message;}finally{googleButton.disabled=false;}
  }
  googleButton.onclick=()=>{
    if(!googleId){conn.textContent='Google Calendar is awaiting REQUESTLINE’s Google OAuth configuration. Manual bookings are available now.';return;}
    const authorize=()=>{try{googleClient ||= google.accounts.oauth2.initTokenClient({client_id:googleId,scope:'https://www.googleapis.com/auth/calendar.readonly',callback:receiveToken,error_callback:()=>{conn.textContent='Calendar authorization was closed or blocked. Try again.';}});googleClient.requestAccessToken({prompt:'consent'});}catch(e){conn.textContent=e.message;}};
    if(window.google?.accounts?.oauth2){authorize();return;}
    googleButton.disabled=true;const script=make('script');script.src='https://accounts.google.com/gsi/client';script.onload=()=>{googleButton.disabled=false;conn.textContent='Google is ready. Tap Google Calendar again to authorize.';};script.onerror=()=>{googleButton.disabled=false;conn.textContent='Google authorization could not load.';script.remove();};document.head.append(script);
  };
  el('scheduleImport').onsubmit=async ev=>{ev.preventDefault();const chosen=[...choices.querySelectorAll('input:checked')].map(c=>calendarItems[Number(c.value)]);if(!chosen.length||chosen.length>100){conn.textContent='Select 1–100 events.';return;}const b=ev.submitter;b.disabled=true;try{const r=await api('/api/schedule/import','POST',{events:chosen});apply(r);conn.textContent=r.added+' private booking(s) imported.';el('scheduleImport').hidden=true;choices.replaceChildren();calendarItems=[];}catch(e){conn.textContent=e.message;}finally{b.disabled=false;}};
  window.addEventListener('requestline:dj-ready',load);if(current)load();
})();
