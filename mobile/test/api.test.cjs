const {test}=require('node:test');const a=require('node:assert/strict');
const {apiOrigin,parseLink,pathSegment,createApi}=require('../src/api.cjs');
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
