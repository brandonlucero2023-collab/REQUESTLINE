const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const theme=read('public/liquid-neon.css');
const pages=['index','venues','business-card','plans','table','companion','admin'];

test('the shared Liquid Neon layer loads after the older styles on every web page',()=>{
  for(const page of pages){
    const html=read('public/'+page+'.html');
    assert.match(html,new RegExp('<html[^>]+data-theme="liquid-neon"[^>]+data-rd-page="'+page+'"'),page);
    const links=[...html.matchAll(/<link\s+rel="stylesheet"[^>]*href="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(links.at(-1),'/liquid-neon.css?v=liquid-neon-v1',page);
    assert.equal(links.filter(link=>link.startsWith('/liquid-neon.css')).length,1,page);
  }
  assert.match(read('server.js'),/'\/liquid-neon\.css': 'text\/css; charset=utf-8'/);
});

test('theme keeps QR quiet zones, payment logos and visibility out of the visual override',()=>{
  assert.doesNotMatch(theme,/#(?:guestQrImage|qr)\b|\.guest-profile-qr-image\b|\.payment-logo\b/);
  assert.doesNotMatch(theme,/\bdisplay\s*:\s*(?:none|block|flex|grid)\b/);
  assert.doesNotMatch(theme,/\[hidden\]\s*\{/);
  assert.match(theme,/prefers-reduced-motion:\s*reduce/);
  assert.match(theme,/forced-colors:\s*active/);
  assert.match(theme,/:focus-visible/);
});

test('palette maintains high-contrast text and separates accepting, paused and offline states',()=>{
  function channel(v){v=parseInt(v,16)/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;}
  function luma(hex){const parts=hex.slice(1).match(/../g).map(channel);return .2126*parts[0]+.7152*parts[1]+.0722*parts[2];}
  const contrast=(a,b)=>(Math.max(luma(a),luma(b))+.05)/(Math.min(luma(a),luma(b))+.05);
  for(const bg of ['#c7a0ff','#f4a2ff','#ff79dc'])assert.ok(contrast('#180823',bg)>=4.5);
  assert.ok(contrast('#98ff48','#112510')>=4.5);
  assert.ok(contrast('#cbbdd8','#160d24')>=4.5);
  assert.match(theme,/#guestAvailabilityBadge\[data-status="online"\]/);
  assert.match(theme,/#guestAvailabilityBadge\[data-status="live"\]/);
  assert.match(theme,/#guestAvailabilityBadge\[data-status="offline"\]/);
  assert.match(theme,/\[data-requests="open"\] #djVenueCheckInDetail/);
  assert.match(read('public/index.html'),/badge\.dataset\.status=status/);
});
