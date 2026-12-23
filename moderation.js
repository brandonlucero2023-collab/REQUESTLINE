'use strict';
const {createHash,randomBytes}=require('node:crypto');
const {policyConfig}=require('./privacy-policy');
const {createLoginLimiter}=require('./security');
const {findByHandle}=require('./dj-handles');
const VERSION='2026-12-22-v1';
const rules='Respect other users. No threats, targeted harassment, hateful abuse, sexual exploitation, impersonation, spam or illegal content. Requests are optional and never guarantee playback. Report abuse and block unwanted contact. REQUESTDROP may remove content or restrict accounts after review.';
const categories=['harassment','hate','threat','sexual','spam','impersonation','other'];
const enabled=()=>process.env.REQUESTDROP_MODERATION_ENABLED==='true';
const config=()=>{const privacy=policyConfig(process.env);return {required:enabled(),available:enabled()&&Boolean(privacy),version:VERSION,rules,...(privacy?{contact:privacy.email}:{})};};
const hash=v=>createHash('sha256').update(v).digest('hex');
const guestKey=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v)?hash(v.toLowerCase()):null;
const idPattern=/^[a-f0-9]{48}$/;
const error=(status,error)=>({status,error});
// Deliberately narrow: block direct threats and targeted dehumanizing abuse,
// not ordinary profanity or an entire genre. Human review remains necessary.
function objectionable(...fields){return fields.some(v=>typeof v==='string'&&/\b(?:i\s+(?:will|am going to|gonna)\s+(?:kill|rape|murder)\s+you|kill\s+yourself|go\s+kill\s+yourself|you\s+deserve\s+to\s+die|heil\s+hitler|kill\s+all\s+(?:jews|muslims|gays|blacks|immigrants))\b/i.test(v.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g,'').replace(/\s+/g,' ')));}
function consent(input,...fields){if(!enabled())return null;if(!config().available)return error(503,'Community safety configuration is incomplete.');if(input?.termsVersion!==VERSION)return error(400,'Accept the current community rules before posting.');if(fields.some(v=>v!==undefined&&v!==null&&typeof v!=='string'))return error(400,'Text fields must contain text.');if(objectionable(...fields))return error(400,'This text appears to violate the community rules. Please edit it.');return null;}
const acceptance=input=>enabled()&&input?.termsVersion===VERSION?{communityTermsVersion:VERSION,communityTermsAcceptedAt:Date.now()}:{};
const blocks=(state)=>state.moderationBlocks||[];
const blocked=(state,djId,key)=>Boolean(key&&blocks(state).some(b=>b.djId===djId&&b.guestKey===key));
const closed=(state,r)=>Boolean(r.moderationClosed||r.moderationHidden||blocked(state,r.djId,r.moderationGuestKey)||state.djs.find(d=>d.id===r.djId)?.moderationHidden);
const hidden=(state,r)=>Boolean(r.moderationHidden||blocked(state,r.djId,r.moderationGuestKey)||r.moderationClosed||state.djs.find(d=>d.id===r.djId)?.moderationHidden);
function requestGate(state,dj,input){const denied=consent(input,input?.message,input?.guest,input?.birthdayName,input?.song,input?.artist);if(denied)return denied;if(!enabled())return {};const key=guestKey(input?.guestKey);if(!key)return error(400,'A private guest session is required. Refresh the app and try again.');if(blocked(state,dj.id,key))return error(403,'Requests between these users are blocked.');return {key};}
// Rate-limit fresh requests (not legitimate retransmissions of an existing
// idempotent request). Keep the device key and source counters hashed and
// bounded; a shared venue network has a deliberately generous source limit.
const guestRequestLimiter=createLoginLimiter({max:12,windowMs:60000,capacity:10000});
const sourceRequestLimiter=createLoginLimiter({max:300,windowMs:60000,capacity:5000});
function requestQuota(key,source,now=Date.now()){
 if(!enabled()||!key)return null;
 const sourceKey=String(source||'unknown').slice(0,100);
 if(guestRequestLimiter.blocked(key,now)||sourceRequestLimiter.blocked(sourceKey,now))return error(429,'Too many requests. Please wait a minute before sending another.');
 guestRequestLimiter.failed(key,now);sourceRequestLimiter.failed(sourceKey,now);return null;
}
const limiter=createLoginLimiter({max:20,windowMs:600000,capacity:3000});
const blockLimiter=createLoginLimiter({max:30,windowMs:600000,capacity:3000});
const allLimiter=createLoginLimiter({max:1000,windowMs:600000,capacity:1});
function pruneMessages(state){const ids=new Set(state.requests.filter(r=>closed(state,r)).map(r=>r.id));const targets=new Set((state.mobilePushTargets||[]).filter(t=>t.scope==='guest'&&ids.has(t.ref)).map(t=>t.id));return {...state,mobilePushTargets:(state.mobilePushTargets||[]).filter(t=>!targets.has(t.id)),mobilePushOutbox:(state.mobilePushOutbox||[]).filter(j=>!targets.has(j.targetId)&&(!ids.has(j.requestId)||j.kind==='tip'))};}
function act(state,input,{actor,source='unknown',now=Date.now()}={}){
 if(!config().available)return error(503,'Community safety is not enabled.');
 if(!input||!['report','block'].includes(input.action)||!['request','dj','business'].includes(input.targetType))return error(400,'Choose report or block.');
 const key=guestKey(input.guestKey),type=input.targetType;let dj,request,card,moderationKey,actorKind='guest';
 if(type==='request'){
  request=typeof input.target==='string'&&idPattern.test(input.target)&&state.requests.find(r=>r.id===input.target);
  if(!request)return error(404,'Request not found.');dj=state.djs.find(d=>d.id===request.djId);if(!dj)return error(404,'Request not found.');
  if(actor){if(actor.id!==dj.id)return error(403,'Only the recipient can manage this request.');actorKind='dj';moderationKey=request.moderationGuestKey;}
  else{if(request.moderationGuestKey&&key!==request.moderationGuestKey)return error(403,'Use the device that sent this request.');moderationKey=request.moderationGuestKey;}
 }else{
  if(actor||!key)return error(400,'A private guest session is required.');
  if(typeof input.target!=='string'||!/^[a-z0-9-]{3,35}$/.test(input.target))return error(400,'Invalid profile.');
  if(type==='dj'){dj=findByHandle(state.djs,input.target);if(!dj)return error(404,'DJ not found.');moderationKey=key;}
  else{card=(state.businessCards||[]).find(c=>c.slug===input.target);if(!card)return error(404,'Business not found.');if(input.action==='block')return error(400,'Business cards do not send messages.');}
 }
 if(input.action==='report'){
  if(!categories.includes(input.category))return error(400,'Choose a report reason.');
  const target=request?.id||dj?.id||card?.slug,reporter=actor?.id||key||hash('legacy:'+request.id);
  const reports=state.moderationReports||[];
  if(reports.some(r=>r.target===target&&r.type===type&&r.reporter===reporter&&r.actorKind===actorKind&&r.category===input.category&&r.status==='open'))return {status:200,state,reported:true};
  if(reports.length>=10000||reports.filter(r=>r.status==='open').length>=5000)return error(503,'Report queue is temporarily full. Contact support.');
  if(limiter.blocked(source,now)||allLimiter.blocked('all',now))return error(429,'Too many reports. Contact support if urgent.');limiter.failed(source,now);allLimiter.failed('all',now);
  const record={id:randomBytes(24).toString('hex'),target,type,actorKind,reporter,category:input.category,created:now,status:'open',...(dj?{djId:dj.id}:{})};
  return {status:200,state:{...state,moderationReports:[...reports,record]},reported:true};
 }
 // Do not require a report in order to stop contact. A legacy receipt can
 // close just that conversation; new receipts also bind a private device key.
 if(!moderationKey&&!request)return error(400,'A private guest session is required.');
 if(moderationKey&&!blocked(state,dj.id,moderationKey)&&blocks(state).length>=20000)return error(503,'Block list temporarily full. Contact support.');
 if(blockLimiter.blocked(source,now))return error(429,'Too many block actions. Try again later.');blockLimiter.failed(source,now);
 let next={...state};
 if(moderationKey&&!blocked(state,dj.id,moderationKey))next.moderationBlocks=[...blocks(state),{djId:dj.id,guestKey:moderationKey,created:now}];
 if(request&&!moderationKey)next.requests=state.requests.map(r=>r===request?{...r,moderationClosed:true}:r);
 return {status:200,state:pruneMessages(next),blocked:true};
}
function adminReports(state){return (state.moderationReports||[]).slice().sort((a,b)=>b.created-a.created).map(({reporter,...row})=>{const r=row.type==='request'&&state.requests.find(x=>x.id===row.target),d=row.type==='dj'&&state.djs.find(x=>x.id===row.target),c=row.type==='business'&&(state.businessCards||[]).find(x=>x.slug===row.target);return {...row,content:r?{kind:r.kind||'song',song:r.song,artist:r.artist,guest:r.guest,birthday:r.birthdayName,message:r.message,djReplyEvents:r.djReplyEvents?.map(e=>e.value),quickReply:r.quickReply,passReason:r.passReason}:d?{name:d.name,profile:d.profile,photo:d.photoVersion?'/profile-photo/'+d.slug+'/'+d.photoVersion+'.jpg':undefined}:c?{profile:c.profile,photo:c.photoVersion?'/api/business-card/photo/'+c.slug+'/'+c.photoVersion+'.jpg':undefined}:null};});}
function hidingTarget(row){return row.type==='request'&&row.actorKind==='guest'?{type:'dj',id:row.djId}:{type:row.type,id:row.target};}
function decide(state,id,input,now=Date.now()){
 const row=(state.moderationReports||[]).find(x=>x.id===id);if(!row)return error(404,'Report not found.');
 const decision=input?.decision,restoring=decision==='restore';
 if(restoring?row.status!=='hide':row.status!=='open')return error(409,'This report has already been reviewed.');
 if(!['dismiss','resolved','hide','restore'].includes(decision))return error(400,'Select a decision.');
 const target=hidingTarget(row);
 let next={...state,moderationReports:state.moderationReports.map(x=>x===row?{...x,status:restoring?'restored':decision,...(restoring?{restoredAt:now}:{reviewed:now})}:x)};
 if(decision==='hide'||restoring){
  // Another independent hide may still apply; restoring one report does not override it.
  const applicable=decision==='hide'||next.moderationReports.some(r=>r.status==='hide'&&hidingTarget(r).type===target.type&&hidingTarget(r).id===target.id);
  const set=x=>{const copy={...x};if(applicable)copy.moderationHidden=true;else delete copy.moderationHidden;return copy;};
  if(target.type==='request')next.requests=state.requests.map(r=>r.id===target.id?set(r):r);
  if(target.type==='dj')next.djs=state.djs.map(d=>d.id===target.id?set(d):d);
  if(target.type==='business')next.businessCards=(state.businessCards||[]).map(c=>c.slug===target.id?set(c):c);
  if(applicable)next=pruneMessages(next);
 }
 return {status:200,state:next};
}
module.exports={VERSION,rules,categories,enabled,config,consent,acceptance,objectionable,guestKey,requestGate,requestQuota,blocked,closed,hidden,act,adminReports,decide};
