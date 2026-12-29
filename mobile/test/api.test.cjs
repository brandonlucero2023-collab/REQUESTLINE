const {test}=require('node:test');const a=require('node:assert/strict');
const {apiOrigin,parseLink,parseDeepLink,routeParams,pathSegment,createApi}=require('../src/api.cjs');
test('origin and QR validation',()=>{a.equal(apiOrigin('https://requestdrop.us'),'https://requestdrop.us');a.throws(()=>apiOrigin('http://example.com'));a.throws(()=>apiOrigin('https://a.com/path'));a.equal(parseLink('https://requestdrop.us.evil.com/q/enovate'),null);a.deepEqual(parseLink('https://requestdrop.us/q/enovate'),{type:'DJ',slug:'enovate'});a.equal(parseLink('javascript:alert(1)'),null);a.throws(()=>pathSegment('../me','handle'));});
test('request uses authorized origin and bearer, rejects invalid path and server failure',async()=>{let calls=[];const api=createApi('https://requestdrop.us',async (url,opts)=>{calls.push([url,opts]);return {ok:true,json:async()=>({ok:true})}});a.deepEqual(await api('/api/mobile/me',{token:'t'}),{ok:true});a.equal(calls[0][0],'https://requestdrop.us/api/mobile/me');a.equal(calls[0][1].headers.Authorization,'Bearer t');await a.rejects(api('//evil.com'));let bad=createApi('https://requestdrop.us',async()=>({ok:false,status:401,json:async()=>({error:'Sign in required'})}));await a.rejects(bad('/api/mobile/me'),{message:'Sign in required',status:401});});
test('request timeout covers a stalled response body even if transport ignores abort',async()=>{
 let nativeSignal;
 const api=createApi('https://requestdrop.us',async(_,opts)=>{nativeSignal=opts.signal;return {ok:true,json:()=>new Promise(()=>{})}},{timeoutMs:10});
 await a.rejects(api('/api/mobile/me'),/timed out/);a.equal(nativeSignal.aborted,true);
});
test('caller cancellation during response decoding remains AbortError',async()=>{
 const caller=new AbortController();let nativeSignal;
 const api=createApi('https://requestdrop.us',async(_,opts)=>{nativeSignal=opts.signal;return {ok:true,json:()=>{queueMicrotask(()=>caller.abort());return new Promise(()=>{});}}});
 await a.rejects(api('/api/mobile/me',{signal:caller.signal}),{name:'AbortError'});a.equal(nativeSignal.aborted,true);
});
test('already canceled caller does not initiate network traffic',async()=>{
 const caller=new AbortController();caller.abort();let calls=0;
 const api=createApi('https://requestdrop.us',()=>{calls++;});
 await a.rejects(api('/api/mobile/me',{signal:caller.signal}),{name:'AbortError'});a.equal(calls,0);
});
test('malformed response is distinct from network timeout',async()=>{
 const api=createApi('https://requestdrop.us',async()=>({ok:true,json:async()=>{throw SyntaxError('invalid JSON')}}));
 await a.rejects(api('/api/mobile/me'),{message:'Server returned an unexpected response.'});
});
test('website QR routes retain venue set attribution and existing legacy URL formats',()=>{
 const id='a'.repeat(48);
 a.deepEqual(parseLink('https://requestdrop.us/?dj=enovate&set='+id),{type:'DJ',slug:'enovate',venueSet:id});
 a.deepEqual(parseLink('https://requestdrop.us/q/enovate?set='+id),{type:'DJ',slug:'enovate',venueSet:id});
 a.deepEqual(parseLink('https://requestline-ylof.onrender.com/index.html?dj=enovate'),{type:'DJ',slug:'enovate'});
 a.deepEqual(parseLink('https://requestdrop.us/venues?venue='+id),{type:'Venue',id});
 a.deepEqual(parseLink('https://requestdrop.us/business-card?card=enovate'),{type:'Business',slug:'enovate'});
 a.deepEqual(routeParams(parseLink('https://requestdrop.us/?dj=enovate&set='+id)),{slug:'enovate',venueSet:id});
});
test('configured native scheme handles only explicit public routes while QR scanning stays HTTPS-only',()=>{
 const id='b'.repeat(48);
 a.deepEqual(parseDeepLink('requestdrop://dj/enovate?set='+id),{type:'DJ',slug:'enovate',venueSet:id});
 a.deepEqual(parseDeepLink('requestdrop://venue/'+id),{type:'Venue',id});
 a.deepEqual(parseDeepLink('requestdrop://business/enovate'),{type:'Business',slug:'enovate'});
 a.deepEqual(parseDeepLink('https://requestdrop.us/q/enovate'),{type:'DJ',slug:'enovate'});
 a.equal(parseLink('requestdrop://dj/enovate'),null);
 for(const url of ['requestdrop://receipt/'+id,'requestdrop://dashboard','requestdrop://admin/enovate','requestdrop://user@dj/enovate'])a.equal(parseDeepLink(url),null,url);
});
test('rejects credentials, arbitrary paths, duplicate or conflicting route keys, and invalid venue sets',()=>{
 const id='a'.repeat(48);
 for(const url of ['https://user@requestdrop.us/q/enovate','https://requestdrop.us/admin.html?dj=enovate','https://requestdrop.us/?dj=enovate&dj=other','https://requestdrop.us/q/enovate?dj=other','https://requestdrop.us/?dj=enovate&venue='+id,'https://requestdrop.us/?dj=enovate&set=bad','https://requestdrop.us/venues?venue='+id+'&set='+id,'https://requestdrop.us/business-card?card=enovate&dj=other'])a.equal(parseLink(url),null,url);
 a.throws(()=>pathSegment(['enovate'],'handle'));
});
