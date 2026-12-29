const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const script=fs.readFileSync(path.join(__dirname,'../public/playing-tonight.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const workspace=fs.readFileSync(path.join(__dirname,'../public/dj-workspace.js'),'utf8');

function setup(initialSets=[], requestsOpen=true) {
  let now=Date.UTC(2026,11,29,2), sets=initialSets, fail=false, postFails=false;
  const venue={id:'venue1',name:'Bodega Bar & Grill',address:'Covina, CA',category:'Bar'};
  const katie={id:'venue2',name:'Katie Jakes',address:'Covina, CA',category:'Bar'};
  const nodes=new Map(), events=new Map(), timers=new Map(), calls=[], dispatched=[], toasts=[];
  class Clock extends Date {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  }
  function node() {
    return {
      dataset:{}, textContent:'', hidden:false, disabled:false, value:'', open:false, listeners:new Map(),
      elements:{djCheckInMode:{value:'timed'}}, children:[],
      addEventListener(type,handler){this.listeners.set(type,handler);},
      async trigger(type,event={}){await this.listeners.get(type)?.({preventDefault(){},...event});},
      replaceChildren(...children){this.children=children;},
      append(...children){this.children.push(...children);},
      reset(){this.elements.djCheckInMode.value='';},
      showModal(){this.open=true;},
      close(){this.open=false;this.listeners.get('close')?.();},
      querySelector(){return node();},
      querySelectorAll(){return [node(),node()];}
    };
  }
  const el=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  const dj={id:'dj1',requestsOpen};
  const context={
    $:el,current:dj,guestSlug:null,Date:Clock,Intl,URLSearchParams,Option:function(text,value){this.text=text;this.value=value;},
    window:{
      addEventListener(type,handler){events.set(type,handler);},
      dispatchEvent(event){dispatched.push(event);events.get(event.type)?.(event);}
    },
    document:{hidden:false,createElement:node,addEventListener(type,handler){events.set(type,handler);}},
    CustomEvent:class {constructor(type,{detail}={}){this.type=type;this.detail=detail;}},
    setInterval(handler,delay){timers.set(delay,handler);},
    showSaveToast(message){toasts.push(message);},
    confirm:()=>true,
    api:async(path,method='GET',body)=>{
      calls.push({path,method,body});
      if(path==='/api/venues/my-roster')return {venues:[venue]};
      if(path==='/api/venues')return {venues:[katie,venue]};
      if(path.startsWith('/api/california-venues?'))return {venues:[katie]};
      if(path==='/api/venue-sets'&&method==='GET'){
        if(fail)throw new Error('Network unavailable');
        return {sets:sets.filter(set=>set.end>now)};
      }
      if(path==='/api/venue-sets'&&method==='POST'){
        if(postFails)throw new Error('Venue unavailable');
        const set={id:'saved',djId:dj.id,...body};
        sets.push({...set,venue:body.venueId===katie.id?katie:venue});
        return {set};
      }
      if(path.startsWith('/api/venue-sets/')&&method==='DELETE'){
        sets=sets.filter(set=>set.id!==path.split('/').pop());
        return {ok:true};
      }
      throw new Error('Unexpected API call: '+path);
    }
  };
  vm.runInNewContext(script,context);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  return {el,dj,venue,calls,dispatched,toasts,flush,now:()=>now,
    advance(ms){now+=ms;timers.get(1000)();},
    setSets(value){sets=value;},fail(flag){fail=flag;},postFails(flag){postFails=flag;},
    refresh:async()=>{await events.get('focus')();await flush();},
    availability(){events.get('requestline:dj-availability')();},
    ready(){events.get('requestline:dj-ready')();},
    click:()=>el('djVenueCheckIn').trigger('click'),
    submit:()=>el('djVenueCheckInForm').trigger('submit'),
  };
}
const state=h=>h.el('djVenueCheckIn').dataset.state;
const mainText=h=>h.el('djVenueCheckInDetail').textContent;
const activeSet=(h,overrides={})=>({id:'set1',venueId:h.venue.id,venue:h.venue,start:h.now()-1000,end:h.now()+60000,...overrides});

test('venue card is the first workspace panel on mobile and in the desktop main column',()=>{
  assert.match(html,/<div class="dj-workspace" id="djWorkspace"[^>]*>\s*<section class="dj-venue-checkin-card" data-desktop-view="overview"/);
  assert.match(workspace,/const primary = \[\s*workspace.querySelector\('\.dj-venue-checkin-card'\)/);
  for(const id of ['djVenueCheckIn','djVenueCheckInBadge','djVenueCheckInLiveBadge','djVenueCheckInHeadline','djVenueCheckInLabel','djVenueCheckInDetail','djVenueCheckInEnds','djVenueCheckInAction']){
    assert.equal(html.match(new RegExp('id="'+id+'"','g')).length,1,id);
  }
});
test('confirmed idle set prompts check-in; both modes remain in the existing dialog',async()=>{
  const h=setup();await h.flush();
  assert.equal(state(h),'idle');
  assert.match(mainText(h),/guests can find you/);
  await h.click();
  assert.equal(h.el('djVenueCheckInDialog').open,true);
  assert.equal(h.el('djCheckInVenue').children[1].value,h.venue.id);
  assert.match(html,/name="djCheckInMode" value="all-night"/);
  assert.match(html,/name="djCheckInMode" value="timed"/);
});
test('confirmed live set shows exact venue, request status, and one-tap set management',async()=>{
  const h=setup();await h.flush();h.setSets([activeSet(h)]);await h.refresh();
  assert.equal(state(h),'live');
  assert.equal(h.el('djVenueCheckInLabel').textContent,h.venue.name);
  assert.equal(h.el('djVenueCheckInLiveBadge').hidden,false);
  assert.match(mainText(h),/Guests can now request songs & birthday shout-outs/);
  h.dj.requestsOpen=false;h.availability();
  assert.equal(state(h),'live');
  assert.equal(h.el('djVenueCheckIn').dataset.requests,'closed');
  assert.match(mainText(h),/Requests are paused/);
  h.dj.requestsOpen=true;h.availability();
  assert.equal(h.el('djVenueCheckIn').dataset.requests,'open');
  await h.click();
  assert.equal(h.el('djVenueCheckInDialog').open,false);
  assert.equal(h.dispatched.at(-1).detail,'sets');
});
test('upcoming sets go live at their start and expire without reload',async()=>{
  const h=setup();await h.flush();
  h.setSets([activeSet(h,{start:h.now()+1000,end:h.now()+3000})]);await h.refresh();
  assert.equal(state(h),'idle');
  h.advance(1000);assert.equal(state(h),'live');
  h.advance(2000);assert.equal(state(h),'idle');
  assert.equal(h.el('djVenueCheckInLiveBadge').hidden,true);
  assert.equal(h.el('djVenueCheckInLabel').textContent,'');
});
test('failed verification hides live claims and retry restores the verified state',async()=>{
  const h=setup();await h.flush();h.setSets([activeSet(h)]);await h.refresh();
  h.fail(true);await h.refresh();
  assert.equal(state(h),'retry');
  assert.equal(h.el('djVenueCheckInLiveBadge').hidden,true);
  assert.match(mainText(h),/Couldn’t verify/);
  h.fail(false);await h.click();
  assert.equal(state(h),'live');
});
test('successful check-in displays live confirmation while respecting paused requests',async()=>{
  const h=setup([],false);await h.flush();await h.click();
  h.el('djCheckInVenue').value=h.venue.id;
  await h.submit();await h.flush();
  assert.equal(state(h),'live');
  assert.equal(h.el('djVenueCheckInDialog').open,false);
  assert.match(mainText(h),/Requests are paused/);
  assert.match(h.toasts.at(-1),/You’re live at Bodega/);
  assert.equal(h.calls.filter(c=>c.method==='POST').length,1);
  assert.equal(h.calls.some(c=>c.path==='/api/me'),false);
});
test('failed check-in does not falsely show a live set or success toast',async()=>{
  const h=setup();await h.flush();await h.click();
  h.el('djCheckInVenue').value=h.venue.id;h.postFails(true);
  await h.submit();await h.flush();
  assert.equal(state(h),'idle');
  assert.equal(h.el('djVenueCheckInDialog').open,true);
  assert.equal(h.el('djCheckInStatus').textContent,'Venue unavailable');
  assert.equal(h.toasts.length,0);
});
test('ending the confirmed set clears live venue status',async()=>{
  const h=setup();await h.flush();h.setSets([activeSet(h)]);await h.refresh();
  const row=h.el('tonightSets').children[0];
  const endButton=row.children[2].children[1];
  await endButton.onclick();await h.flush();
  assert.equal(state(h),'idle');
  assert.equal(h.el('djVenueCheckInLiveBadge').hidden,true);
});

test('venue picker lists saved roster first, permits an unjoined directory venue by nickname and keeps private bookings separate',async()=>{
  const h=setup();await h.flush();await h.click();
  const results=h.el('djCheckInResults').children;
  assert.equal(results[0].children[0].textContent,'Bodega Bar & Grill');
  await results[1].onclick();
  assert.equal(h.el('djCheckInVenue').value,'venue2');
  await h.submit();await h.flush();
  assert.equal(h.calls.filter(c=>c.method==='POST').at(-1).body.venueId,'venue2');
  assert.equal(h.calls.some(c=>c.method==='POST'&&c.path==='/api/venues'),false);
  assert.match(html,/id="djCheckInPrivateBooking"/);
  assert.match(html,/Private locations stay in your bookings/);
});
test('venue matching tolerates punctuation, initial abbreviations and small misspellings',()=>{
  const start=script.indexOf('  function normalizeVenue(');
  const end=script.indexOf('  function inCategory(',start);
  const ctx={};vm.runInNewContext(script.slice(start,end)+';this.rank=venueRank;',ctx);
  const venue={name:'Katie Jakes',address:'Covina, CA'};
  assert.ok(Number.isFinite(ctx.rank(venue,"K Jake’s")));
  assert.ok(Number.isFinite(ctx.rank(venue,'Kati Jakes')));
  assert.ok(Number.isFinite(ctx.rank(venue,'jakes covina')));
  assert.equal(ctx.rank(venue,'unrelated'),Infinity);
});
