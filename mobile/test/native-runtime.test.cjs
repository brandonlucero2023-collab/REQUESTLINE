'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {apiOrigin,parseLink,parseDeepLink,createApi}=require('../src/api.cjs');
const {storageKeys,createReadinessGate,createRefreshQueue,notificationTarget,createPushInbox}=require('../src/native-runtime.cjs');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
const id='a'.repeat(48);

test('native QR/deep-link parser does not depend on WHATWG URL support',()=>{
 const original=global.URL;
 try{
  global.URL=class{constructor(){throw Error('React Native URL polyfill unavailable')}};
  assert.equal(apiOrigin('HTTPS://REQUESTDROP.US/'),'https://requestdrop.us');
  assert.deepEqual(parseDeepLink('requestdrop://venue/'+id),{type:'Venue',id});
  assert.deepEqual(parseDeepLink('requestdrop://dj/enovate?set='+id),{type:'DJ',slug:'enovate',venueSet:id});
  assert.deepEqual(parseLink('https://requestdrop.us?dj=enovate'),{type:'DJ',slug:'enovate'});
  assert.deepEqual(parseLink('https://stage.example.test?dj=enovate','https://stage.example.test'),{type:'DJ',slug:'enovate'});
 }finally{global.URL=original;}
});
test('native URLs reject malformed encoding and confused authorities',()=>{
 for(const url of [
  'https://requestdrop.us@evil.test/q/enovate','https://requestdrop.us\\@evil.test/q/enovate',
  'https://requestdrop.us%2f.evil.test/q/enovate','https://requestdrop.us:443/q/enovate','https://requestdrop.us./q/enovate',
  'https://requestdrop.us/?dj=enovate&%64j=other','https://requestdrop.us/?dj=enovate&bad=%ZZ',
  'https://requestdrop.us/q/enovate\n','requestdrop://receipt/'+id,'requestdrop://dj/enovate?card=other'
 ])assert.equal(parseDeepLink(url),null,url);
 assert.throws(()=>apiOrigin('https://requestdrop.us?'));
 assert.throws(()=>apiOrigin('https://requestdrop.us#'));
 assert.equal(parseLink('https://requestdrop.us/q/enovate','https://stage.example.test'),null);
});
test('observable native HTTP redirects never return API data to the app',async()=>{
 const redirected=createApi('https://requestdrop.us',async()=>({ok:true,url:'https://elsewhere.test/api/mobile/me',json:async()=>{throw Error('body must not be decoded')}}));
 await assert.rejects(redirected('/api/mobile/me'),/Unexpected API redirect/);
});
test('staging, QA and production secure storage is disjoint, even with shared native identifiers',()=>{
 const beta=storageKeys('https://stage.example.test','closed-test'),prod=storageKeys('https://requestdrop.us','production'),qa=storageKeys('https://requestdrop.us');
 const values=[beta,prod,qa].flatMap(x=>[x.session,x.receipt,x.guest,x.deletion,x.push('dj',id),x.push('guest',id)]);
 assert.equal(new Set(values).size,values.length);
 assert.ok(values.every(x=>/^[a-zA-Z0-9_.-]+$/.test(x)));
 assert.notEqual(storageKeys('https://other-stage.example.test','closed-test').session,beta.session);
 assert.throws(()=>beta.push('admin',id));
 assert.throws(()=>beta.push('guest','../'));
});
test('release readiness coalesces reads, caches success, and retries a rejected check',async()=>{
 let clock=0,count=0;let next=deferred();
 const ready=createReadinessGate(()=>{count++;return next.promise},{ttl:60,clock:()=>clock});
 const first=ready(),second=ready();await Promise.resolve();assert.equal(count,1);
 next.resolve();await Promise.all([first,second]);clock=59;await ready();assert.equal(count,1);
 clock=61;next=deferred();const bad=ready();await Promise.resolve();assert.equal(count,2);next.reject(Error('unavailable'));await assert.rejects(bad,/unavailable/);
 next=deferred();const again=ready();await Promise.resolve();assert.equal(count,3);next.resolve();await again;
});
test('a post-mutation read is queued after in-flight polling and returns fresh data',async()=>{
 const calls=[],seen=[],errors=[];
 const queue=createRefreshQueue(signal=>{const job=deferred();calls.push({signal,...job});return job.promise},{onData:x=>seen.push(x),onError:x=>errors.push(x)});
 const initial=queue.refresh(false);await Promise.resolve();
 assert.equal(calls.length,1);
 const same=queue.refresh(false);assert.equal(same,initial);
 const trailing=queue.refresh();assert.equal(trailing,initial);
 calls[0].resolve('before mutation');await Promise.resolve();
 assert.equal(calls.length,2);calls[1].resolve('after mutation');
 await Promise.all([initial,trailing]);
 assert.deepEqual(seen,['before mutation','after mutation']);assert.deepEqual(errors,[]);
});
test('disposed loaders neither start new requests nor display late responses',async()=>{
 let calls=0,seen=0;const first=createRefreshQueue(async()=>{calls++},{onData:()=>seen++,onError:()=>seen++});
 const pending=first.refresh();first.dispose();await pending;assert.equal(calls,0);
 const job=deferred();let signal;
 const second=createRefreshQueue(s=>{signal=s;return job.promise},{onData:()=>seen++,onError:()=>seen++});
 const running=second.refresh();await Promise.resolve();second.dispose();assert.equal(signal.aborted,true);job.resolve('obsolete');await running;assert.equal(seen,0);
});
const response=(eventId,screen,requestId)=>({notification:{request:{identifier:'notification-'+eventId,content:{data:{eventId,screen,...(requestId===undefined?{}:{requestId})}}}}});
test('notification navigation queues cold-start taps, deduplicates them, and preserves DJ sign-in target',()=>{
 const inbox=createPushInbox(),opened=[],navigate=(...args)=>opened.push(args);
 const receipt=response('b'.repeat(64),'Receipt',id),dashboard=response('c'.repeat(64),'Dashboard',id);
 assert.equal(inbox.offer(receipt),true);assert.equal(inbox.offer(receipt),false);
 assert.equal(inbox.drain(navigate,false),true);assert.equal(inbox.offer(receipt),false);
 assert.equal(inbox.hasDelivered(),true);assert.equal(inbox.offer(dashboard),true);assert.equal(inbox.drain(navigate,false),true);
 assert.deepEqual(opened,[['Receipt',{id}],['SignIn',{requestId:id}]]);
 assert.equal(inbox.drain(navigate,true),false);
 assert.equal(notificationTarget(response('a','AccountDeletion',id)),null);
 assert.equal(notificationTarget(response('a','Receipt')),null);
 assert.equal(notificationTarget(response('a','Dashboard','../../admin')),null);
});
