'use strict';
const {createHmac,randomBytes,randomInt,timingSafeEqual}=require('node:crypto');
const {normalizeAccountEmail,makePasswordHash}=require('./account-recovery');
const {normalizeHandle,findByHandle}=require('./dj-handles');
const {emailInUse}=require('./universal-account');
const {createLoginLimiter}=require('./security');
const ttl=10*60*1000;
const notice='If this email can be registered, we’ll send a verification code. Check your inbox.';
const invalid='That code is invalid or expired. Request a new code and try again.';
function createRegistration({deliver,now=Date.now,token=()=>randomBytes(24).toString('hex')}={}){
 const secret=randomBytes(32), challenges=new Map();
 const overall=createLoginLimiter({max:80,windowMs:ttl,capacity:1});
 const sources=createLoginLimiter({max:8,windowMs:ttl,capacity:3000});
 const emails=createLoginLimiter({max:3,windowMs:ttl,capacity:3000});
 const attempts=createLoginLimiter({max:20,windowMs:ttl,capacity:3000});
 const digest=(email,code)=>createHmac('sha256',secret).update(email+'|'+code).digest();
 const prune=()=>{for(const [key,row] of challenges)if(row.expires<=now())challenges.delete(key);};
 const err=(status,error)=>({status,error});
 async function start(state,input,source){
  const email=normalizeAccountEmail(input?.email); if(!email)return err(400,'Enter a valid email address.');
  const time=now();prune();
  if(overall.blocked('registration',time)||sources.blocked(source,time)||emails.blocked(email,time)||challenges.size>=2000)return err(429,'Wait before requesting another code.');
  overall.failed('registration',time);sources.failed(source,time);emails.failed(email,time);
  if(emailInUse(state,email))return {status:200,message:notice};
  const prior=challenges.get(email);if(prior&&time-prior.created<60000)return {status:200,message:notice};
  const code=String(randomInt(10000000,100000000));
  const record={hash:digest(email,code),created:time,expires:time+ttl,tries:0};
  challenges.set(email,record);
  try{if(!await deliver(email,code))challenges.delete(email);}catch{challenges.delete(email);}
  // Same response for duplicate, provider failure and success; do not enumerate existing accounts.
  return {status:200,message:notice};
 }
 function finish(state,input,source){
  const email=normalizeAccountEmail(input?.email),code=input?.code,time=now();prune();
  if(attempts.blocked(source,time))return err(429,'Wait before trying again.');
  attempts.failed(source,time);
  const record=challenges.get(email);
  if(!record||record.tries>=5)return err(400,invalid);
  if(typeof code!=='string'||!/^\d{8}$/.test(code)||!timingSafeEqual(record.hash,digest(email,code))){record.tries++;return err(400,invalid);}
  if(emailInUse(state,email)){challenges.delete(email);return err(409,'This email is already registered. Sign in instead.');}
  const name=typeof input.name==='string'?input.name.trim():'',slug=normalizeHandle(input.slug),password=input.password;
  if(!name||name.length>70||typeof password!=='string'||password.length<8||password.length>128)return err(400,'Enter your name and an 8–128 character password.');
  if(!slug)return err(400,'Use 3–35 letters, numbers or hyphens for your username.');
  if(findByHandle(state.djs,slug)||(state.businessCards||[]).some(c=>String(c.slug).toLowerCase()===slug))return err(409,'Username already taken. Please choose another.');
  const dj={id:token(),accountType:'dj',name,slug,loginEmail:email,recoveryContacts:{email},salt:token(),tipUrl:'',requestsOpen:true,djStatus:'online',dashboardTourPending:true};
  dj.passwordHash=makePasswordHash(dj.salt,password);
  // Consume only after the server durably commits the account and session.
  return {status:201,dj,state:{...state,djs:[...state.djs,dj]},commit:()=>challenges.delete(email)};
 }
 return {start,finish};
}
module.exports={createRegistration};
