'use strict';
const {createLoginLimiter}=require('./security');
const {normalizeAccountEmail,verifyPassword}=require('./account-recovery');
const {findByHandle}=require('./dj-handles');
function emailAccounts(state,email){
 const normalized=normalizeAccountEmail(email);
 if(!normalized)return [];
 return [
  ...state.djs.filter(d=>normalizeAccountEmail(d.recoveryContacts?.email||d.loginEmail)===normalized).map(account=>({type:'dj',account})),
  ...(state.businessCards||[]).filter(c=>normalizeAccountEmail(c.loginEmail)===normalized).map(account=>({type:'business',account}))
 ];
}
function emailInUse(state,email,except){
 return emailAccounts(state,email).some(({account})=>account!==except);
}
const limiter=createLoginLimiter();
async function universalLogin(req,res,state,{body,send,saveState,token,publicDJ}){
 const input=await body(req,3000);
 const identifier=typeof input?.identifier==='string'?input.identifier.trim().toLowerCase():'';
 const password=input?.password;
 if(!identifier||identifier.length>254||typeof password!=='string'||password.length<1||password.length>128)return send(res,400,{error:'Enter your email and password.'});
 const email=normalizeAccountEmail(identifier);
 const role=['dj','business'].includes(input.accountType)?input.accountType:'';
 const candidates=email?emailAccounts(state,email):[
  {type:'dj',account:findByHandle(state.djs,identifier)},
  {type:'business',account:(state.businessCards||[]).find(c=>c.slug===identifier)}
 ].filter(x=>x.account);
 const key='account:'+identifier;
 if(limiter.blocked(key))return send(res,429,{error:'Too many attempts. Try again in 15 minutes.'});
 const relevant=candidates.filter(x=>!role||x.type===role);
 // Verify only the bounded set of candidates; existing accounts may share a legacy handle.
 const matches=relevant.slice(0,4).filter(x=>verifyPassword(x.account,password));
 if(!matches.length){limiter.failed(key);return send(res,401,{error:'Invalid email or password.'});}
 if(matches.length>1)return send(res,409,{error:'Choose which account to sign in to.',chooseAccount:true});
 limiter.clear(key);
 const {type,account}=matches[0], next={...account,token:token()};
 const collection=type==='dj'?'djs':'businessCards';
 await saveState({...state,[collection]:state[collection].map(a=>a===account?next:a)});
 return send(res,200,{accountType:type,token:next.token,...(type==='dj'?{dj:publicDJ(next)}:{})});
}
module.exports={emailAccounts,emailInUse,universalLogin};
