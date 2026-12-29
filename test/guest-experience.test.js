const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const index=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../public/guest-experience.css'),'utf8');
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'../public/playing-tonight.js'),'utf8');

test('guest experience preserves request, tip, booking, QR and contact controls',()=>{
  for(const id of ['songChoice','birthdayChoice','requestForm','birthdayForm','sendSong','sendBirthday','guestQuickTip','tipDialog','bookingChoice','bookingForm','guestProfileQr','guestProfileVenueRoster','publicProfile','guestRequestReplies']){
    assert.equal(index.match(new RegExp('id="'+id+'"','g')).length,1,id);
  }
  assert.match(server,/'\/guest-experience\.css': 'text\/css; charset=utf-8'/);
  assert.match(index,/guest-experience\.css\?v=2/);
  assert.match(index,/id="saveToast" role="status" aria-live="polite"/);
  assert.doesNotMatch(css,/#guest #guestRequestOptions|#guest #guestProfileQr|guest-qr-copy/);
  assert.match(index,/id="songChoice"[^>]*><span>REQUEST A SONG<\/span>/);
  assert.match(index,/id="birthdayChoice"[^>]*><span>BIRTHDAY SHOUT-OUT<\/span>/);
  assert.match(index,/id="guestQrImage"[^>]*>\s*<p class="dj-qr-caption">SCAN • REQUEST • CONNECT<\/p>/);
  assert.match(css,/min-height:44px/);
});
test('check-in presents both options and uses authenticated existing venue set endpoint',()=>{
  assert.match(index,/id="djVenueCheckIn"/);
  assert.match(index,/name="djCheckInMode" value="all-night"/);
  assert.match(index,/name="djCheckInMode" value="timed"/);
  assert.match(index,/id="djCheckInEnd" type="datetime-local"/);
  assert.match(script,/api\('\/api\/venues\/my-roster'\)/);
  assert.match(script,/api\('\/api\/venue-sets', 'POST', \{venueId, start: now.getTime\(\), end\}\)/);
  assert.match(script,/checkInSaving \|\| checkInLoading/);
  assert.match(script,/showSaveToast\('Signed into ' \+ venue.name/);
});
test('all-night check-in ends at next local 6AM, including after midnight',()=>{
  const extract=script.slice(script.indexOf('  function allNightEnd('),script.indexOf('  function selectedMode('));
  const ctx={Date};vm.runInNewContext(extract+';this.end=allNightEnd;',ctx);
  const evening=new Date(2026,11,28,22,15);
  const expected=new Date(2026,11,29,6);
  assert.equal(+ctx.end(evening),+expected);
  assert.equal(+ctx.end(new Date(2026,11,29,1,30)),+expected);
  assert.equal(+ctx.end(new Date(2026,11,29,6)),+new Date(2026,11,30,6));
});


test('guest bio follows digital contact card, preserves text and hides empty biographies',()=>{
  const extract=index.slice(index.indexOf('let displayedContactCard;'),index.indexOf('async function refreshBookings()'));
  function node(tag){return {tag,children:[],textContent:'',setAttribute(){},append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},get childElementCount(){return this.children.length}}}
  const card=node('div');
  const ctx={document:{createElement:node},$:()=>card,socialPlatforms:{},URL};
  vm.runInNewContext(extract+';this.render=renderPublic;',ctx);
  const bio='A professional DJ.\nSecond paragraph <literal>';
  ctx.render({slug:'enovate',profile:{bio}});
  assert.deepEqual(card.children.map(n=>n.className),['guest-digital-contact','guest-about-dj']);
  assert.equal(card.children[1].children[0].textContent,'About the DJ');
  assert.equal(card.children[1].children[1].textContent,bio);
  ctx.render({slug:'enovate',profile:{bio:'   '}});
  assert.deepEqual(card.children.map(n=>n.className),['guest-digital-contact']);
  ctx.render({slug:'enovate',profile:{bio:'Updated biography'}});
  assert.equal(card.children[1].children[1].textContent,'Updated biography');
  assert.match(index,/#publicProfile \.guest-about-dj \.guest-contact-bio \{[^}]*text-align: center;[^}]*white-space: pre-wrap;[^}]*overflow-wrap: anywhere;/);
});
