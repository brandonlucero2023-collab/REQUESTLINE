'use strict';
const handle = /^[a-z0-9-]{3,35}$/;
const id = /^[a-f0-9]{48}$/;
// React Native's URL polyfill handles HTTP(S) but not custom schemes consistently
// (its hostname/pathname getters ignore requestdrop://). Parse only our deliberately
// narrow public-link grammar so Node and both native platforms behave identically.
function parseAbsolute(value) {
 if(typeof value!=='string'||value.length>2048||/[\s\\\u0000-\u001f\u007f]/.test(value))return null;
 const match=/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]+)(\/[^?#]*)?(?:\?([^#]*))?(?:#(.*))?$/.exec(value);
 if(!match)return null;
 const [,rawScheme,rawHost,path='/',query='',hash='']=match;
 // Reject credentials, ports (including explicit 443), Unicode lookalikes,
 // malformed or percent-encoded authorities, and ambiguous host spellings.
 if(rawHost.length>253||!rawHost.split('.').every(x=>/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(x)))return null;
 const scheme=rawScheme.toLowerCase(),host=rawHost.toLowerCase();
 const params=new Map();
 for(const pair of query.split('&')){
  if(!pair)continue;
  const index=pair.indexOf('=');
  const decode=v=>decodeURIComponent(v.replace(/\+/g,' '));
  const key=decode(index<0?pair:pair.slice(0,index)),val=decode(index<0?'':pair.slice(index+1));
  if(!params.has(key))params.set(key,[]);params.get(key).push(val);
 }
 return {scheme,host,origin:scheme+'://'+host,path,query,hash,params};
}
function apiOrigin(value) {
 let url;try{url=parseAbsolute(value);}catch{}
 if(!url||url.scheme!=='https'||url.path!=='/'||url.query||url.hash||/[?#]/.test(value))throw Error('Set an HTTPS API origin.');
 return url.origin;
}
const webOrigins=new Set(['https://requestdrop.us','https://www.requestdrop.us','https://requestline-ylof.onrender.com']);
const routeKeys=['dj','venue','card','set'];
function parsePublicLink(value,allowNative=false,configuredOrigin) {
 try{
  const u=parseAbsolute(value);
  if(!u)return null;
  const params=u.params;
  const get=key=>params.get(key)?.[0];
  const only=(...allowed)=>routeKeys.every(key=>(params.get(key)?.length||0)<=(allowed.includes(key)?1:0));
  const dj=slug=>{const set=get('set');return handle.test(slug||'')&&(!params.has('set')||id.test(set||''))?{type:'DJ',slug,...(set?{venueSet:set}:{})}:null;};
  // Custom-scheme links are untrusted OS input. Permit only public profile screens,
  // never account, admin, payment, or private receipt navigation.
  if(allowNative&&u.scheme==='requestdrop'){
   const value=u.path.match(/^\/([a-z0-9-]+)\/?$/)?.[1];
   if(!value)return null;
   if(u.host==='dj'&&only('set'))return dj(value);
   if(u.host==='venue'&&only()&&id.test(value))return {type:'Venue',id:value};
   if(u.host==='business'&&only()&&handle.test(value))return {type:'Business',slug:value};
   return null;
  }
  const allowed=configuredOrigin&&configuredOrigin!=='https://requestdrop.us'?new Set([apiOrigin(configuredOrigin)]):webOrigins;
  if(u.scheme!=='https'||!allowed.has(u.origin))return null;
  const slug=u.path.match(/^\/q\/([a-z0-9-]{3,35})\/?$/)?.[1];
  if(slug&&only('set'))return dj(slug);
  if(['/', '/index.html'].includes(u.path)&&only('dj','set'))return dj(get('dj'));
  const card=get('card');
  if(/^\/business-card\/?$/.test(u.path)&&only('card')&&handle.test(card||''))return {type:'Business',slug:card};
  const venue=get('venue');
  if(/^\/(venues|djs)\/?$/.test(u.path)&&only('venue')&&id.test(venue||''))return {type:'Venue',id:venue};
  return null;
 }catch{return null}
}
const parseLink=(value,configuredOrigin)=>parsePublicLink(value,false,configuredOrigin);
const parseDeepLink=(value,configuredOrigin)=>parsePublicLink(value,true,configuredOrigin);
const routeParams=target=>target.type==='Venue'?{id:target.id}:{slug:target.slug,...(target.venueSet?{venueSet:target.venueSet}:{})};
function pathSegment(value, kind) {
 if(typeof value!=='string'||!['handle','id'].includes(kind)||!(kind==='handle'?handle:id).test(value))throw Error('Invalid profile or request identifier.');
 return value;
}
function createApi(origin, fetcher=fetch, {timeoutMs=15000}={}) {
 const base=apiOrigin(origin);
 return async function request(path,{method='GET',body,token,signal}={}){
  if(!/^\/api\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(path))throw Error('Invalid API path');
  const canceled=()=>Object.assign(Error('Request canceled.'),{name:'AbortError'});
  if(signal?.aborted)throw canceled();
  const headers={Accept:'application/json',...(body!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})};
  const controller=new AbortController();
  const networkError=()=>Error('Network unavailable or timed out. Check your connection; the server may have received your submission.');
  let rejectAbort;
  const aborted=new Promise((_,reject)=>{rejectAbort=reject;});
  const cancel=()=>{rejectAbort(canceled());controller.abort();};
  signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(()=>{rejectAbort(networkError());controller.abort();},timeoutMs);
  let r,data;
  try{
   // Keep cancellation and the deadline active through response body decoding.
   // Race both phases in case a native transport does not reject immediately on abort.
   try{r=await Promise.race([fetcher(base+path,{method,headers,signal:controller.signal,redirect:'error',...(body===undefined?{}:{body:JSON.stringify(body)})}),aborted]);}
   catch(e){if(signal?.aborted)throw canceled();throw networkError();}
   // Native transports may not implement Fetch's redirect:'error'. Fail closed
   // on any observable redirect in addition to asking the transport to reject it.
   if(r.redirected===true||(typeof r.url==='string'&&r.url&&r.url!==base+path))throw Error('Unexpected API redirect.');
   try{data=await Promise.race([r.json(),aborted]);}
   catch(e){if(signal?.aborted)throw canceled();if(controller.signal.aborted)throw networkError();throw Error('Server returned an unexpected response.');}
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
  if(!r.ok){const e=Error(typeof data?.error==='string'?data.error:'Request failed.');e.status=r.status;throw e;}
  return data;
 };
}
module.exports={apiOrigin,parseLink,parseDeepLink,routeParams,pathSegment,createApi};
