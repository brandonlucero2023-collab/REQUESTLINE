'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {handleVenueConnect,resolveTableRequest}=require('../venue-connect');
const fs=require('node:fs');
const vm=require('node:vm');
const id=n=>n.repeat(48);
const A=id('a'),B=id('b'),DA=id('c'),DB=id('d'),SA=id('e'),SB=id('f');
const keyHash=k=>crypto.createHash('sha256').update(k).digest('hex');
test('venue isolation, provisioning, stable QR IDs, rotation, attribution, analytics and QR destination',async()=>{
  const old=process.env.ADMIN_KEY;process.env.ADMIN_KEY='test-founder-key';
  try {
    const now=Date.now(),venues=[{id:A,name:'Venue A'},{id:B,name:'Venue B'}];
    let db={djs:[{id:DA,slug:'dj-a',name:'DJ A'},{id:DB,slug:'dj-b',name:'DJ B'}],venueSets:[{id:SA,venueId:A,djId:DA,start:now-10000,end:now+600000},{id:SB,venueId:B,djId:DB,start:now-10000,end:now+600000}],requests:[]};
    let writes=0;
    async function call(method,path,input,headers={}){
      let result;
      const res={writeHead(status,headers){result={status,headers}},end(data){result.data=data}};
      await handleVenueConnect({method,headers},res,new URL(path,'http://localhost'),db,{body:async()=>input,send:(_res,status,data)=>{result={status,data}},findVenue:(_db,vid)=>venues.find(v=>v.id===vid),saveState:async state=>{writes++;db=state}});
      return result;
    }
    const admin={'x-admin-key':'test-founder-key'};
    const provision='/api/admin/venue-connect',owner='/api/venue-connect',pub='/api/public-table-connect';
    assert.equal((await call('POST',provision,{venueId:A})).status,401);
    const a=await call('POST',provision,{venueId:A},admin),b=await call('POST',provision,{venueId:B},admin);
    assert.equal(a.status,201);assert.equal(b.status,201);
    const auth=k=>({authorization:'Bearer '+k});
    let ka=auth(a.data.key),kb=auth(b.data.key);
    assert.equal(db.venueConnectOwners[0].keyHash,keyHash(a.data.key));assert.ok(!JSON.stringify(db).includes(a.data.key));
    assert.equal((await call('GET',owner)).status,401);
    assert.equal((await call('POST',owner,{count:101},ka)).status,400);
    assert.equal((await call('POST',owner,{count:2},ka)).data.added,2);
    assert.equal((await call('POST',owner,{count:1},kb)).data.added,1);
    const t=(await call('GET',owner,null,ka)).data.tables[0];
    const other=(await call('GET',owner,null,kb)).data.tables[0];
    assert.equal((await call('POST',owner,{count:2},ka)).data.added,0);
    assert.equal((await call('GET',owner,null,ka)).data.tables[0].id,t.id);
    assert.equal((await call('PATCH',owner,{tableId:other.id,enabled:false},ka)).status,400);
    assert.equal((await call('PATCH',owner,{menu:'javascript:alert(1)'},ka)).status,400);
    assert.equal((await call('PATCH',owner,{menu:'https://example.com/menu'},ka)).status,200);
    assert.equal((await call('GET',pub+'?table='+t.id)).data.dj.slug,'dj-a');
    assert.deepEqual((await call('GET',pub+'?table='+other.id)).data.links,{});
    assert.equal(resolveTableRequest(db,t.id,db.djs[0],SA,now).id,t.id);
    assert.equal(resolveTableRequest(db,t.id,db.djs[1],SB,now),null);
    assert.equal(resolveTableRequest(db,t.id,db.djs[0],SA,now+900000),null);
    db.requests.push({venueConnectTableId:t.id,created:now,kind:'song'},{venueConnectTableId:t.id,created:now,kind:'birthday'});
    assert.equal((await call('GET',owner,null,ka)).data.tables[0].songs,1);
    assert.equal((await call('GET',owner,null,ka)).data.tables[0].birthdays,1);
    const before=writes;await call('POST',pub,{table:t.id,event:'opens'});await call('POST',pub,{table:t.id,event:'opens'});assert.equal(writes,before+1);
    const qr=await call('GET','/table-connect-qr/'+t.id+'.png');assert.equal(qr.status,200);
    const png=require('pngjs').PNG.sync.read(qr.data);const decoded=require('jsqr')(new Uint8ClampedArray(png.data),png.width,png.height);
    assert.equal(decoded.data,'https://requestdrop.us/table-connect?table='+t.id);
    assert.equal((await call('PATCH',owner,{tableId:t.id,enabled:false},ka)).status,200);
    assert.equal((await call('GET',pub+'?table='+t.id)).status,404);
    assert.equal(resolveTableRequest(db,t.id,db.djs[0],SA,now),null);
    assert.equal((await call('GET','/table-connect-qr/'+t.id+'.png')).status,404);
    assert.equal((await call('POST',provision,{venueId:A},admin)).status,409);
    const rotated=await call('POST',provision,{venueId:A,rotate:true},admin);
    assert.equal((await call('GET',owner,null,ka)).status,401);
    assert.equal((await call('GET',owner,null,auth(rotated.data.key))).data.tables[0].id,t.id);
  }finally{if(old===undefined)delete process.env.ADMIN_KEY;else process.env.ADMIN_KEY=old}
});
test('new browser scripts parse and scanner accepts only trusted table URLs',()=>{
  const scanner=fs.readFileSync(require.resolve('../public/venue-qr-scanner.js'),'utf8');
  new vm.Script(scanner);
  const start=scanner.indexOf('  function destination('),end=scanner.indexOf('  function stopCamera(',start);
  const destination=vm.runInNewContext(scanner.slice(start,end)+';destination',{URL,URLSearchParams});
  const url='https://requestdrop.us/table-connect?table='+id('a');
  assert.equal(destination(url,'request'),'/table-connect?table='+id('a'));
  assert.equal(destination(url.replace('requestdrop.us','example.org'),'request'),null);
  assert.equal(destination('https://requestdrop.us/table-connect?table=bad','request'),null);
  for(const path of ['../public/index.html','../public/venue-connect.html']){
    const content=fs.readFileSync(require.resolve(path),'utf8');
    for(const match of content.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)){
      if(match[1].trim())new vm.Script(match[1]);
    }
  }
});
