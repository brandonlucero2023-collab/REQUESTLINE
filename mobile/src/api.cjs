'use strict';
const handle = /^[a-z0-9-]{3,35}$/;
const id = /^[a-f0-9]{48}$/;
function apiOrigin(value) {
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.port) throw Error('Set an HTTPS API origin.');
 return u.origin;
}
function parseLink(value) {
 try{
  const u=new URL(value);
  if(u.origin!=='https://requestdrop.us' && u.origin!=='https://www.requestdrop.us')return null;
  const slug=u.pathname.match(/^\/q\/([a-z0-9-]{3,35})\/?$/)?.[1] || u.searchParams.get('dj');
  if(slug && handle.test(slug))return {type:'DJ',slug};
  const card=u.pathname==='/business-card'&&u.searchParams.get('card');
  if(card && handle.test(card))return {type:'Business',slug:card};
  const venue=u.searchParams.get('venue');
  if(venue && id.test(venue))return {type:'Venue',id:venue};
  return null;
 }catch{return null}
}
function pathSegment(value, kind) {
 if(!(kind==='handle'?handle:id).test(value))throw Error('Invalid profile or request identifier.');
 return value;
}
function createApi(origin, fetcher=fetch) {
 const base=apiOrigin(origin);
 return async function request(path,{method='GET',body,token,signal}={}){
  if(!/^\/api\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(path))throw Error('Invalid API path');
  const headers={Accept:'application/json',...(body!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})};
  const controller=new AbortController();const cancel=()=>controller.abort();if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});const timer=setTimeout(cancel,15000);let r;try{r=await fetcher(base+path,{method,headers,signal:controller.signal,redirect:'error',...(body===undefined?{}:{body:JSON.stringify(body)})})}catch(e){if(signal?.aborted)throw e;throw Error('Network unavailable or timed out. Check your connection; the server may have received your submission.');}finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
  let data;try{data=await r.json()}catch{throw Error('Server returned an unexpected response.');}
  if(!r.ok){const e=Error(typeof data?.error==='string'?data.error:'Request failed.');e.status=r.status;throw e;}
  return data;
 };
}
module.exports={apiOrigin,parseLink,pathSegment,createApi};
