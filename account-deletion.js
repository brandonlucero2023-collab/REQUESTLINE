'use strict';
const {randomBytes,createHash}=require('node:crypto');
const {createLoginLimiter,stripeCheckoutKey}=require('./security');
const {normalizeAccountEmail,verifyPassword}=require('./account-recovery');
const {findByHandle}=require('./dj-handles');
const handle=/^[a-z0-9-]{3,35}$/;
const receiptPattern=/^[a-f0-9]{48}$/;
const accountPattern=/^acct_[A-Za-z0-9]+$/;
const linkPattern=/^plink_[A-Za-z0-9]+$/;
const invalid={status:401,error:'Invalid account or password.'};
const limited={status:429,error:'Too many attempts. Try again later.'};
const sha=value=>createHash('sha256').update(value).digest('hex');
const urlHash=value=>{const key=stripeCheckoutKey(value);return key?sha(key):undefined;};
const publicReceipt=r=>({id:r.id,status:r.status,created:r.created,...(r.completed?{completed:r.completed}:{})});
function deletionStatus(state,reference){
 const record=typeof reference==='string'&&receiptPattern.test(reference)&& (state.accountDeletionRequests||[]).find(r=>r.id===reference);
 // Historical intake did not fulfill any erasure. Never report it as completed.
 return record?publicReceipt(record):null;
}
const owned=(row,id)=>row?.djId===id;
function eraseDJ(state,account,receipt,{legacyRecipient=false,legacyLinkId,legacyLinkUrl,recipientId}={}){
 const id=account.id;
 const requestIds=new Set((state.requests||[]).filter(r=>owned(r,id)).map(r=>r.id));
 const removedTargets=new Set((state.mobilePushTargets||[]).filter(t=>t.scope==='dj'&&t.ref===id||t.scope==='guest'&&requestIds.has(t.ref)).map(t=>t.id));
 const next={...state,djs:state.djs.filter(d=>d.id!==id)};
 for(const key of ['requests','bookings','djSchedule','venueRoster','venueSets','mobileSessions','manualTips','confirmedTips'])
  if(Array.isArray(state[key]))next[key]=state[key].filter(r=>!owned(r,id));
 if(Array.isArray(state.moderationReports))next.moderationReports=state.moderationReports.filter(r=>r.djId!==id&&r.reporter!==id&&!requestIds.has(r.target));
 if(Array.isArray(state.moderationBlocks))next.moderationBlocks=state.moderationBlocks.filter(r=>r.djId!==id);
 if(Array.isArray(state.mobilePushTargets))next.mobilePushTargets=state.mobilePushTargets.filter(t=>!removedTargets.has(t.id));
 if(Array.isArray(state.mobilePushOutbox))next.mobilePushOutbox=state.mobilePushOutbox.filter(j=>!removedTargets.has(j.targetId)&&!requestIds.has(j.requestId));
 // Keep only minimal settlement facts from verified tips. Never retain request
 // references, names, contact details, credentials, or unverified/manual tips.
 const seen=new Set((state.retiredPaymentReceipts||[]).map(t=>t.id));
 const retained=[];
 for(const t of state.confirmedTips||[]){
  if(!owned(t,id)||typeof t.id!=='string'||!/^cs_live_[A-Za-z0-9]+$/.test(t.id)||!Number.isSafeInteger(t.cents)||t.cents<=0||seen.has(t.id))continue;
  seen.add(t.id);retained.push({id:t.id,cents:t.cents,created:Number.isFinite(t.created)?t.created:receipt.created,recipientId});
 }
 const links=[];
 if(account.stripeConnectTipLink||account.stripeConnectTipLinkId){
  links.push({kind:'connect',...(accountPattern.test(account.stripeConnectId||'')?{account:account.stripeConnectId}:{}),...(linkPattern.test(account.stripeConnectTipLinkId||'')?{paymentLink:account.stripeConnectTipLinkId}:{}),...(urlHash(account.stripeConnectTipLink)?{urlHash:urlHash(account.stripeConnectTipLink)}:{}),disabled:false});
 }
 if(legacyRecipient&&(legacyLinkId||legacyLinkUrl)){
  links.push({kind:'legacy',...(linkPattern.test(legacyLinkId||'')?{paymentLink:legacyLinkId}:{}),...(urlHash(legacyLinkUrl)?{urlHash:urlHash(legacyLinkUrl)}:{}),disabled:false});
 }
 if(retained.length)next.retiredPaymentReceipts=[...(state.retiredPaymentReceipts||[]),...retained];
 if(links.length){
  // Retain only app-managed provider references required for safe deactivation
  // and late-payment reconciliation. No active DJ account or login remains.
  next.retiredPaymentRecipients=[...(state.retiredPaymentRecipients||[]),{id:recipientId,links}];
  receipt={...receipt,status:'pending_provider',recipientId};
 }else receipt={...receipt,status:'completed',completed:receipt.created};
 return {next,receipt};
}
function createDeletionIntake({now=Date.now,id=()=>randomBytes(24).toString('hex'),limiter=createLoginLimiter({max:8})}={}){
 function submit(state,input,{authenticatedDJ,remote='unknown',legacyRecipient=false,legacyLinkId,legacyLinkUrl,legacyDJId}={}){
  if(!input||input.confirmation!=='DELETE'||typeof input.password!=='string'||input.password.length<1||input.password.length>128)
   return {status:400,error:'Enter your current password and confirm account deletion.'};
  const role=authenticatedDJ?'dj':input.role;
  if(!['dj','business'].includes(role))return {status:400,error:'Choose your account type.'};
  const identifier=authenticatedDJ?authenticatedDJ.slug:typeof input.identifier==='string'?input.identifier.trim().toLowerCase():'';
  if(!authenticatedDJ&&(!identifier||identifier.length>254||(!normalizeAccountEmail(identifier)&&!handle.test(identifier))))
   return {status:400,error:'Enter your account email or username.'};
  if(input.reference!==undefined&&(typeof input.reference!=='string'||!receiptPattern.test(input.reference)))
   return {status:400,error:'Invalid deletion reference.'};
  const ipKey='deletion-origin:'+String(remote).slice(0,100);
  if(limiter.blocked(ipKey))return limited;
  let account;
  if(authenticatedDJ){
   account=(state.djs||[]).find(d=>d.id===authenticatedDJ.id);
   if(input.expectedAccountId!==account?.id)return {status:403,error:'You can only request deletion of your own account.'};
  }else{
   const email=normalizeAccountEmail(identifier);
   const items=role==='dj'?(state.djs||[]):(state.businessCards||[]);
   if(email){
    const matches=items.filter(item=>normalizeAccountEmail(role==='dj'?(item.recoveryContacts?.email||item.loginEmail):item.loginEmail)===email);
    account=matches.length===1?matches[0]:undefined;
   }else account=role==='dj'?findByHandle(items,identifier):items.find(item=>item.slug===identifier);
  }
  const accountId=role==='dj'?account?.id:account?.slug;
  const key='deletion-account:'+role+':'+(accountId||identifier);
  if(limiter.blocked(key))return limited;
  if(!accountId||!verifyPassword(account,input.password)){
   limiter.failed(key);limiter.failed(ipKey);return invalid;
  }
  limiter.clear(key);
  const records=state.accountDeletionRequests||[],reference=input.reference||id();
  if(records.some(r=>r.id===reference))return {status:409,error:'Deletion reference already used. Check its status.'};
  const created=now(),initial={id:reference,status:'completed',created,completed:created};
  let next,receipt=initial;
  if(role==='dj'){
   const erased=eraseDJ(state,account,{id:reference,created},{legacyRecipient:legacyRecipient||legacyDJId===account.id,legacyLinkId,legacyLinkUrl,recipientId:id()});
   next=erased.next;receipt=erased.receipt;
  }else next={...state,businessCards:state.businessCards.filter(c=>c!==account),...(state.moderationReports?{moderationReports:state.moderationReports.filter(r=>!(r.type==='business'&&r.target===accountId))}:{})};
  // Discard prior intake rows tied to this account. They were never approved
  // for fulfillment and must not target a future account reusing a handle.
  next.accountDeletionRequests=[...records.filter(r=>!(r.role===role&&r.accountId===accountId)),receipt];
  return {status:receipt.status==='completed'?200:202,receipt:publicReceipt(receipt),state:next,...(role==='dj'?{removedDJId:accountId}:{})};
 }
 return {submit};
}
function retiredLinkMatch(state,tip,connected){
 const matches=[];
 for(const recipient of state.retiredPaymentRecipients||[])for(const link of recipient.links||[]){
  if(connected&&link.kind==='connect'&&link.account===tip.account&&link.paymentLink===tip.paymentLink)matches.push(recipient);
  if(!connected&&link.kind==='legacy'&&link.paymentLink===tip.paymentLink)matches.push(recipient);
 }
 return matches.length===1?matches[0]:undefined;
}
function retainLateTip(state,tip,recipient,now=Date.now()){
 if(!recipient||[...(state.confirmedTips||[]),...(state.retiredPaymentReceipts||[])].some(t=>t.id===tip.id))return state;
 return {...state,retiredPaymentReceipts:[...(state.retiredPaymentReceipts||[]),{id:tip.id,cents:tip.cents,created:now,recipientId:recipient.id}]};
}
function blockedCheckout(state,value){
 const hash=urlHash(value);return Boolean(hash&&(state.retiredPaymentRecipients||[]).some(r=>r.links?.some(l=>l.urlHash===hash)));
}
// Admin/provider-only action. Exact saved link ID (or a URL hash for legacy
// records) must match the provider result before it is disabled. Never close
// a merchant account, touch a balance, refund, transfer, or process payment.
async function completeProviderCleanup(state,reference,{kind,paymentLink},{readLink,disableLink,now=Date.now}){
 const record=(state.accountDeletionRequests||[]).find(r=>r.id===reference&&r.status==='pending_provider');
 if(!record)return {status:404,error:'Pending provider cleanup not found.'};
 const recipient=(state.retiredPaymentRecipients||[]).find(r=>r.id===record.recipientId);
 const link=recipient?.links?.find(l=>l.kind===kind&&!l.disabled);
 if(!link||!linkPattern.test(paymentLink||'')||link.paymentLink&&link.paymentLink!==paymentLink||!link.paymentLink&&!link.urlHash||kind==='connect'&&!accountPattern.test(link.account||''))
  return {status:400,error:'Select the saved payment link and account.'};
 const match=value=>value?.id===paymentLink&&(!link.urlHash||urlHash(value.url)===link.urlHash);
 try{
  const before=await readLink(paymentLink,link.account);
  if(!match(before))return {status:409,error:'Provider link identity could not be verified.'};
  if(before.active!==false){const after=await disableLink(paymentLink,link.account,record.id);if(!match(after)||after.active!==false)return {status:503,error:'Provider did not confirm link deactivation.'};}
  const links=recipient.links.map(l=>l===link?{...l,paymentLink,disabled:true}:l);
  const complete=links.every(l=>l.disabled);
  const updated=complete?{id:record.id,status:'completed',created:record.created,completed:now()}:record;
  const next={...state,retiredPaymentRecipients:state.retiredPaymentRecipients.map(r=>r===recipient?{...r,links}:r),accountDeletionRequests:state.accountDeletionRequests.map(r=>r===record?updated:r)};
  return {status:200,state:next,receipt:publicReceipt(updated)};
 }catch{return {status:503,error:'Provider cleanup not confirmed; retry later.'};}
}
module.exports={createDeletionIntake,deletionStatus,completeProviderCleanup,retiredLinkMatch,retainLateTip,blockedCheckout,urlHash};
