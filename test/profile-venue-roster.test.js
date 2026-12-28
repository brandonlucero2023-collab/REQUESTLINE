const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const venueSource=fs.readFileSync(path.join(__dirname,'../venues.js'),'utf8');
const ids=['a','b','c'].map(c=>c.repeat(48));

test('profile memberships are scoped, deduplicated, sorted and public-only',()=>{
  const module={exports:{}};
  vm.runInNewContext(venueSource,{module,require:name=>name==='node:crypto'?require(name):{findAbcVenue:()=>null,listingIdentity:v=>v.id,directoryMetadata:()=>({})}});
  const venues=[{id:ids[0],name:'Z Venue',address:'First',privateField:'hidden'},{id:ids[1],name:'A Venue',address:'Second'},{id:ids[2],name:'Other'}];
  const db={venueRoster:[{djId:'dj1',venueId:ids[0]},{djId:'dj1',venueId:ids[1]},{djId:'dj1',venueId:ids[0]},{djId:'dj2',venueId:ids[2]},{djId:'dj1',venueId:'missing'}]};
  assert.deepEqual(JSON.parse(JSON.stringify(module.exports.venuesForDJ(db,'dj1',venues))),[{id:ids[1],name:'A Venue',address:'Second'},{id:ids[0],name:'Z Venue',address:'First'}]);
  assert.equal(module.exports.venuesForDJ(db,'unjoined',venues).length,0);
  assert.match(server,/venues:venuesForDJ\(db,d.id\)/);
});

test('both roster summaries precede their corresponding QR and display safe venue links',()=>{
  assert.match(html,/<h2 id="djTitle"><\/h2><details[^>]*id="djProfileVenueRoster"[\s\S]*?<img id="qr"/);
  assert.match(html,/<details[^>]*id="guestProfileVenueRoster"[\s\S]*?<div id="guestProfileQr"/);
  const node=()=>({children:[],dataset:{},hidden:true,open:false,textContent:'',append(x){this.children.push(x)},replaceChildren(){this.children=[]}});
  const details=node(), list=node(), count=node();
  details.querySelector=s=>s.endsWith('list')?list:count;
  const source=html.slice(html.indexOf('function renderProfileVenueRoster('),html.indexOf('async function refreshMyVenueRoster('));
  const ctx={$:()=>details,document:{createElement:node}};
  vm.runInNewContext(source+';this.render=renderProfileVenueRoster;',ctx);
  const roster=[{id:ids[0],name:'<img onerror=alert(1)>',address:'Public venue address'}];
  ctx.render('guestProfileVenueRoster',roster);
  assert.equal(details.hidden,false);
  assert.equal(count.textContent,'1 location');
  const item=list.children[0];
  assert.equal(item.children[0].textContent,roster[0].name);
  assert.equal(item.children[0].href,'/venues?venue='+ids[0]);
  details.open=true;
  ctx.render('guestProfileVenueRoster',roster);
  assert.equal(details.open,true);
  assert.equal(list.children[0],item);
  ctx.render('guestProfileVenueRoster',[]);
  assert.equal(details.hidden,true);
  assert.equal(details.open,false);
  assert.equal(list.children.length,0);
});

test('profile quick tip stays next to following and only opens the existing payment dialog when available',()=>{
  assert.match(html,/<div class="guest-profile-actions">[\s\S]*?id="favoriteGuestDJ"[\s\S]*?id="guestQuickTip"[^>]*aria-controls="tipDialog"[^>]*onclick="openTipOptions\(\)"[^>]*hidden/);
  assert.match(html,/const hasOptions = Boolean\(stripe \|\| options.size \|\| dj.zelleRecipient\);[\s\S]*?\$\('guestQuickTip'\).hidden = !hasOptions/);
  assert.match(html,/function openTipOptions\([\s\S]*?\$\('tipDialog'\).showModal\(\)/);
});
