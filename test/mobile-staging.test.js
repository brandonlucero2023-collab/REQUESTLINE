'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{randomUUID}=require('node:crypto');
const revision='a'.repeat(40),origin='https://staging.example.test';
const port=()=>new Promise(resolve=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
async function start(dir){
 const p=await port(),base='http://127.0.0.1:'+p;
 const child=spawn(process.execPath,['scripts/start-mobile-staging.cjs'],{env:{...process.env,PORT:String(p),REQUESTDROP_STAGING:'true',REQUESTDROP_STAGING_PASSWORD:'synthetic-test-password-not-real',REQUESTDROP_STAGING_DIR:dir,REQUESTDROP_STAGING_ORIGIN:origin,REQUESTDROP_STAGING_REVISION:revision,REQUESTDROP_STAGING_NATIVE_PUSH:'false',DATABASE_URL:'postgres://never:never@127.0.0.1:1/never',STRIPE_SECRET_KEY:'sk_live_FAKE_DO_NOT_USE',REQUESTLINE_CONNECT_ENABLED:'true',REQUESTDROP_NATIVE_SIGNUP_ENABLED:'true',REQUESTDROP_NATIVE_PUSH_ENABLED:'true',REQUESTDROP_EXPO_ACCESS_TOKEN:'FAKE_DO_NOT_USE'},stdio:'ignore'});
 try{for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Staging exited early');try{const r=await fetch(base+'/api/mobile/release-readiness');if(r.ok)return {child,base};}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Staging did not become ready');}
 catch(e){child.kill();throw e;}
}
async function stop(child){const exit=once(child,'exit');child.kill('SIGTERM');await exit;}
test('isolated staging strips production credentials, exposes readiness, and persists synthetic fixture',async()=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'rd-staging-test-')),dir=path.join(parent,'state');let child;
 try{
  let run=await start(dir);child=run.child;
  const config=await (await fetch(run.base+'/api/mobile/release-readiness')).json();
  assert.deepEqual(config,{contract:'requestdrop-mobile-v1',channel:'closed-test',revision,syntheticOnly:true,writable:true,accountDeletion:true,communitySafety:true,privacy:true,signup:false,push:false,releaseApproved:false});
  const before=JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')).djs[0].id;
  await stop(child);child=null;
  run=await start(dir);child=run.child;
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')).djs[0].id,before);
  assert.equal((await fetch(run.base+'/privacy')).status,200);
 }finally{if(child)await stop(child);fs.rmSync(parent,{recursive:true,force:true});}
});

test('closed-test runtime handles an entire DJ and guest session without using production checkout',async()=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'rd-staging-e2e-')),dir=path.join(parent,'state');let child;
 try{
  let run=await start(dir);child=run.child;
  const api=async(path,{method='GET',body,token}={})=>{const r=await fetch(run.base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
  const terms=(await api('/api/moderation/config')).data;
  assert.equal(terms.available,true);
  const login=await api('/api/mobile/login',{method:'POST',body:{identifier:'staging-dj@example.test',password:'synthetic-test-password-not-real'}});
  assert.equal(login.status,200);const token=login.data.token;
  const profile=await api('/api/dj/staging-dj');
  assert.equal(profile.data.dj.tipUrl,'');assert.deepEqual(profile.data.dj.tipLinks,{});assert.equal(profile.data.dj.zelleRecipient,'');
  const message={kind:'song',song:'Synthetic song',artist:'Synthetic artist',guest:'Test guest',termsVersion:terms.version,guestKey:randomUUID(),clientRequestId:randomUUID()};
  const postRequest=body=>api('/api/request/staging-dj',{method:'POST',body});
  const first=await postRequest(message);assert.equal(first.status,200);const id=first.data.id;
  assert.equal(first.data.tipCheckout,'');
  assert.equal((await postRequest(message)).data.id,id);
  const dup=await api('/api/mobile/request-check',{method:'POST',body:{slug:'staging-dj',song:message.song,artist:message.artist}});
  assert.equal(dup.data.alreadyRequested,true);
  const birthday=await postRequest({kind:'birthday',birthdayName:'Synthetic birthday',message:'Happy birthday!',guest:'Test guest',termsVersion:terms.version,guestKey:message.guestKey,clientRequestId:randomUUID()});
  assert.equal(birthday.status,200);assert.notEqual(birthday.data.id,id);
  const queue=await api('/api/requests',{token});assert.equal(queue.status,200);assert.equal(queue.data.requests.length,2);
  const reply={reply:'great-pick',clientMessageId:randomUUID()};
  for(let i=0;i<2;i++)assert.equal((await api('/api/requests/'+id+'/quick-reply',{method:'PATCH',body:reply,token})).status,200);
  const reaction={reaction:'🔥',clientMessageId:randomUUID()};
  for(let i=0;i<2;i++)assert.equal((await api('/api/request-status/'+id,{method:'PATCH',body:reaction})).status,200);
  assert.equal((await api('/api/requests/'+id,{method:'PATCH',body:{status:'accepted'},token})).status,200);
  const receipt=await api('/api/request-status/'+id);assert.equal(receipt.status,200);assert.equal(receipt.data.tipCheckout,'');
  const state=JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8'));const saved=state.requests.find(r=>r.id===id);
  assert.equal(saved.status,'accepted');assert.equal(saved.djReplyEvents.length,1);assert.equal(saved.guestReactionEvents.length,1);
  assert.equal((await api('/api/mobile/logout',{method:'POST',token})).status,200);
  assert.equal((await api('/api/mobile/me',{token})).status,401);
  await stop(child);child=null;run=await start(dir);child=run.child;
  assert.equal((await api('/api/mobile/me',{token})).status,401);
  assert.equal((await api('/api/request-status/'+id)).status,200);
  assert.equal((await postRequest(message)).data.id,id);
 }finally{if(child)await stop(child);fs.rmSync(parent,{recursive:true,force:true});}
});
