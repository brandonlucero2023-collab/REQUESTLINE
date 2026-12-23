'use strict';
const handle = /^[a-z0-9-]{3,35}$/;
const id = /^[a-f0-9]{48}$/;
function apiOrigin(value) {
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.port) throw Error('Set an HTTPS API origin.');
 return u.origin;
}
const webOrigins=new Set(['https://requestdrop.us','https://www.requestdrop.us','https://requestline-ylof.onrender.com']);
const routeKeys=['dj','venue','card','set'];
function parsePublicLink(value,allowNative=false,configuredOrigin) {
 try{
  if(typeof value!=='string')return null;
  const u=new URL(value);
  if(u.username||u.password||u.port)return null;
  const params=u.searchParams;
  const only=(...allowed)=>routeKeys.every(key=>params.getAll(key).length<=(allowed.includes(key)?1:0));
  const dj=slug=>{const set=params.get('set');return handle.test(slug||'')&&(!params.has('set')||id.test(set||''))?{type:'DJ',slug,...(set?{venueSet:set}:{})}:null;};
  // Custom-scheme links are untrusted OS input. Permit only public profile screens,
  // never account, admin, payment, or private receipt navigation.
  if(allowNative&&u.protocol==='requestdrop:'){
   const value=u.pathname.match(/^\/([a-z0-9-]+)\/?$/)?.[1];
   if(!value)return null;
   if(u.hostname==='dj'&&only('set'))return dj(value);
   if(u.hostname==='venue'&&only()&&id.test(value))return {type:'Venue',id:value};
   if(u.hostname==='business'&&only()&&handle.test(value))return {type:'Business',slug:value};
   return null;
  }
  const allowed=configuredOrigin&&configuredOrigin!=='https://requestdrop.us'?new Set([apiOrigin(configuredOrigin)]):webOrigins;
  if(!allowed.has(u.origin))return null;
  const slug=u.pathname.match(/^\/q\/([a-z0-9-]{3,35})\/?$/)?.[1];
  if(slug&&only('set'))return dj(slug);
  if(['/', '/index.html'].includes(u.pathname)&&only('dj','set'))return dj(params.get('dj'));
  const card=params.get('card');
  if(/^\/business-card\/?$/.test(u.pathname)&&only('card')&&handle.test(card||''))return {type:'Business',slug:card};
  const venue=params.get('venue');
  if(/^\/(venues|djs)\/?$/.test(u.pathname)&&only('venue')&&id.test(venue||''))return {type:'Venue',id:venue};
  return null;
 }catch{return null}
}
const parseLink=(value,configuredOrigin)=>parsePublicLink(value,false,configuredOrigin);
const parseDeepLink=(value,configuredOrigin)=>parsePublicLink(value,true,configuredOrigin);
const routeParams=target=>target.type==='Venue'?{id:target.id}:{slug:target.slug,...(target.venueSet?{venueSet:target.venueSet}:{})};
function pathSegment(value, kind) {
 if(typeof value!=='string'||!(kind==='handle'?handle:id).test(value))throw Error('Invalid profile or request identifier.');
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
   try{data=await Promise.race([r.json(),aborted]);}
   catch(e){if(signal?.aborted)throw canceled();if(controller.signal.aborted)throw networkError();throw Error('Server returned an unexpected response.');}
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
  if(!r.ok){const e=Error(typeof data?.error==='string'?data.error:'Request failed.');e.status=r.status;throw e;}
  return data;
 };
}
module.exports={apiOrigin,parseLink,parseDeepLink,routeParams,pathSegment,createApi};
