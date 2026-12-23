'use strict';
const {apiOrigin,pathSegment}=require('./api.cjs');

// Beta and production deliberately share store identifiers. Never share receipts,
// bearer sessions, guest identity, deletion references, or device alert preferences.
function storageKeys(origin,channel) {
 const host=apiOrigin(origin).slice(8);
 const mode=channel==='closed-test'?'beta':channel==='production'?'production':'qa';
 const prefix='rd-v2-'+mode+'-'+host+'-';
 return {
  session:prefix+'session',receipt:prefix+'last-receipt',guest:prefix+'guest',
  deletion:prefix+'deletion-reference',push:(scope,id)=>{if(!['guest','dj'].includes(scope))throw Error('Invalid push scope.');return prefix+'push-'+scope+'-'+pathSegment(id,'id');}
 };
}

// Coalesce equal readiness reads and cache only successful checks. Failed checks
// remain retryable; an old rejected request cannot invalidate a newer request.
function createReadinessGate(check,{ttl=60000,clock=Date.now}={}) {
 let active=null,successAt=null;
 return async function ready(){
  if(active)return active;
  if(successAt!==null&&clock()-successAt<ttl)return;
  const pending=Promise.resolve().then(check).then(()=>{successAt=clock()});
  active=pending;
  try{await pending;}finally{if(active===pending)active=null;}
 };
}

// If a poll is already in flight, an explicit refresh after a mutation must get
// a trailing fresh read rather than returning stale pre-mutation data.
function createRefreshQueue(loader,{onData,onError}) {
 let active=null,controller=null,queued=false,closed=false;
 async function drain(){
  if(closed)return;
  do{
   queued=false;
   controller=new AbortController();
   try{
    const data=await loader(controller.signal);
    if(!closed)onData(data);
   }catch(error){if(!closed&&error.name!=='AbortError')onError(error);}
  }while(!closed&&queued);
 }
 function refresh(trailing=true){
  if(closed)return Promise.resolve();
  if(active){if(trailing)queued=true;return active;}
  const run=Promise.resolve().then(drain);
  // Finalize before external awaiters proceed. Queue boundary requests too.
  active=run.finally(()=>{active=null;if(queued&&!closed)return refresh();});
  return active;
 }
 function dispose(){closed=true;queued=false;controller?.abort();}
 return {refresh,dispose};
}

function notificationTarget(response){
 const request=response?.notification?.request;
 const data=request?.content?.data;
 if(!data||typeof data!=='object')return null;
 const key=typeof data.eventId==='string'&&/^[a-f0-9]{64}$/.test(data.eventId)?data.eventId:request.identifier;
 if(typeof key!=='string'||key.length<1||key.length>200)return null;
 let id;
 try{if(data.requestId!==undefined)id=pathSegment(data.requestId,'id');}catch{return null;}
 if(data.screen==='Receipt'&&id)return {key,name:'Receipt',params:{id}};
 if(data.screen==='Dashboard')return {key,name:'Dashboard',params:id?{requestId:id}:undefined};
 return null;
}

// The listener can run before the navigation container/session are initialized.
// Hold one most-recent tap, and dedupe the listener + cold-start last-response pair.
function createPushInbox(){
 let pending=null;
 const handled=new Set();
 let delivered=false;
 return {
  offer(response){
   const target=notificationTarget(response);
   if(!target||handled.has(target.key)||pending?.key===target.key)return false;
   pending=target;return true;
  },
  drain(navigate,signedIn){
   if(!pending)return false;
   const target=pending;
   navigate(target.name==='Dashboard'&&!signedIn?'SignIn':target.name,target.params);
   pending=null;handled.add(target.key);if(handled.size>100)handled.delete(handled.values().next().value);delivered=true;
   return true;
  },
  hasDelivered:()=>delivered
 };
}
module.exports={storageKeys,createReadinessGate,createRefreshQueue,notificationTarget,createPushInbox};
