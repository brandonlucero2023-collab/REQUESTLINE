'use strict';
const {createHash}=require('node:crypto');
const HOUR=3600000,DAY=24*HOUR;
const pushToken=value=>typeof value==='string'&&/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,150}\]$/.test(value)?value:null;
const hash=value=>createHash('sha256').update(String(value)).digest('hex');
const allowedKinds=new Set(['song','birthday','guest-reply','dj-reply','accepted','declined','played','tip']);
function validTarget(state,target,now=Date.now()){
 if(!target || target.expires<=now || !pushToken(target.token))return false;
 if(target.scope==='guest')return state.requests.some(r=>r.id===target.ref&&r.created+DAY>now);
 const session=(state.mobileSessions||[]).find(s=>s.hash===target.sessionHash&&s.djId===target.ref&&s.expires>now);
 const dj=state.djs.find(x=>x.id===target.ref);
 return Boolean(session&&dj?.passwordHash&&session.passwordVersion===hash(dj.passwordHash));
}
function setTarget(state,{scope,ref,sessionHash,token,enabled},now=Date.now()){
 if(!pushToken(token)||typeof enabled!=='boolean'||!['dj','guest'].includes(scope))throw Error('Invalid notification registration');
 const current=(state.mobilePushTargets||[]).filter(x=>validTarget(state,x,now));
 // A DJ push token may be bound to just one signed-in DJ at a time.
 const match=x=>x.token===token&&x.scope===scope&&(scope==='dj'?enabled||x.ref===ref:x.ref===ref);
 let targets=current.filter(x=>!match(x));
 if(enabled){
  const expires=scope==='guest'?state.requests.find(x=>x.id===ref)?.created+DAY:state.mobileSessions.find(x=>x.hash===sessionHash)?.expires;
  const target={id:hash(scope+':'+ref+':'+token),scope,ref,sessionHash,token,expires};
  if(!validTarget(state,target,now))throw Error('Registration has expired');
  const limit=scope==='dj'?10:5;
  if(targets.filter(x=>x.scope===scope&&x.ref===ref).length>=limit)throw Error('Too many notification devices');
  targets.push(target);
 }
 return {...state,mobilePushTargets:targets};
}
function enqueue(state,{scope,ref,eventId,kind,requestId},now=Date.now()){
 if(!allowedKinds.has(kind))return state;
 let outbox=(state.mobilePushOutbox||[]).filter(x=>x.expires>now);
 const targets=(state.mobilePushTargets||[]).filter(x=>x.scope===scope&&x.ref===ref&&validTarget(state,x,now));
 for(const target of targets){
  const id=hash(target.id+':'+eventId);
  if(outbox.some(x=>x.id===id))continue;
  // Do not enqueue unbounded work. Preserve existing queued notifications.
  if(outbox.length>=10000)break;
  outbox.push({id,targetId:target.id,kind,requestId,state:'pending',attempts:0,due:now,expires:now+DAY});
 }
 return {...state,mobilePushOutbox:outbox};
}
function nextJob(state,now=Date.now()){
 const job=(state.mobilePushOutbox||[]).find(x=>x.expires>now&&x.due<=now&&['pending','ticket'].includes(x.state));
 if(!job)return null;
 const target=(state.mobilePushTargets||[]).find(x=>x.id===job.targetId);
 return {job,target:validTarget(state,target,now)?target:null};
}
function notification(job,target){
 const messages={song:'A guest sent a song request.',birthday:'A guest sent a birthday shout-out.','guest-reply':'A guest replied to a request.','dj-reply':'Your DJ replied.','accepted':'Your DJ accepted your request.','declined':'Your DJ declined your request.','played':'Your request was marked played.',tip:'A verified tip was received.'};
 return {to:target.token,title:'REQUESTDROP',body:messages[job.kind],sound:'default',channelId:'requests',data:{eventId:job.id,screen:target.scope==='guest'?'Receipt':'Dashboard',...(job.requestId?{requestId:job.requestId}:{})}};
}
async function perform(job,target,{accessToken,fetcher=fetch}={}){
 if(!target)return {state:'cancelled'};
 if(!accessToken)return {state:'retry'};
 const isReceipt=job.state==='ticket';
 const url='https://exp.host/--/api/v2/push/'+(isReceipt?'getReceipts':'send');
 const body=isReceipt?{ids:[job.ticketId]}:notification(job,target);
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),6000);
 try{
  const response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+accessToken},body:JSON.stringify(body),signal:controller.signal,redirect:'error'});
  if(!response.ok)return response.status===429||response.status>=500?{state:'retry'}:{state:'failed'};
  const parsed=await response.json();
  const result=isReceipt?parsed?.data?.[job.ticketId]:parsed?.data;
  if(result?.status==='ok')return isReceipt?{state:'accepted'}:(typeof result.id==='string'?{state:'ticket',ticketId:result.id}:{state:'retry'});
  if(!result&&isReceipt)return {state:'retry'};
  if(result?.details?.error==='DeviceNotRegistered')return {state:'invalid-device'};
  if(result?.details?.error==='MessageRateExceeded')return {state:'retry'};
  return {state:'failed'};
 }catch{return {state:'retry'};}finally{clearTimeout(timer);}
}
function settle(state,job,result,now=Date.now()){
 const existing=(state.mobilePushOutbox||[]).find(x=>x.id===job.id);
 if(!existing||existing.state!==job.state||existing.attempts!==job.attempts)return state;
 let changed={...existing};
 if(result.state==='ticket'){changed={...changed,state:'ticket',ticketId:result.ticketId,due:now+60000,attempts:0};}
 else if(result.state==='retry'){
  const attempts=changed.attempts+1;
  changed={...changed,attempts,due:now+Math.min(HOUR,30000*2**attempts),state:attempts>=7?'failed':changed.state};
 }else changed={...changed,state:result.state,due:now};
 return {...state,mobilePushOutbox:state.mobilePushOutbox.map(x=>x.id===job.id?changed:x),mobilePushTargets:result.state==='invalid-device'?(state.mobilePushTargets||[]).filter(x=>x.id!==job.targetId):state.mobilePushTargets};
}
module.exports={pushToken,setTarget,enqueue,nextJob,perform,settle};
