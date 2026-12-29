'use strict';
const {randomBytes}=require('node:crypto');
const {createLoginLimiter}=require('./security');
const {normalizeAccountEmail,verifyPassword}=require('./account-recovery');
const {findByHandle}=require('./dj-handles');
const handle=/^[a-z0-9-]{3,35}$/;
const invalid={status:401,error:'Invalid account or password.'};
const limited={status:429,error:'Too many attempts. Try again later.'};

// Intake only: never destroy an account or financial history in an HTTP request.
// An operator must fulfill the request, including external stores and confirmation.
function createDeletionIntake({now=Date.now,id=()=>randomBytes(24).toString('hex'),limiter=createLoginLimiter({max:8})}={}){
 function submit(state,input,{authenticatedDJ,remote='unknown'}={}){
  if(!input||input.confirmation!=='DELETE'||typeof input.password!=='string'||input.password.length<1||input.password.length>128)
   return {status:400,error:'Enter your current password and confirm account deletion.'};
  const role=authenticatedDJ?'dj':input.role;
  if(!['dj','business'].includes(role))return {status:400,error:'Choose your account type.'};
  const identifier=authenticatedDJ?authenticatedDJ.slug:typeof input.identifier==='string'?input.identifier.trim().toLowerCase():'';
  if(!authenticatedDJ&&(!identifier||identifier.length>254||(!normalizeAccountEmail(identifier)&&!handle.test(identifier))))
   return {status:400,error:'Enter your account email or username.'};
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
  const records=state.accountDeletionRequests||[];
  const existing=records.find(r=>r.role===role&&r.accountId===accountId&&r.status==='pending');
  if(existing)return {status:202,receipt:{id:existing.id,status:'pending',created:existing.created},state};
  const record={id:id(),role,accountId,created:now(),status:'pending'};
  return {status:202,receipt:{id:record.id,status:'pending',created:record.created},state:{...state,accountDeletionRequests:[...records,record]}};
 }
 return {submit};
}
module.exports={createDeletionIntake};
