'use strict';
const {createHash}=require('node:crypto');
const paymentKeys=['wallet','cashapp','venmo','paypal','other'];
function bearerToken(header){return typeof header==='string'&&/^Bearer [a-f0-9]{48}$/.test(header)?header.slice(7):null;}
function stripeCheckoutKey(value){
  if(typeof value!=='string'||value.length>500)return '';
  try{const u=new URL(value);return u.origin==='https://buy.stripe.com'&&!u.username&&!u.password&&/^\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)&&!/^\/test_/i.test(u.pathname)?u.origin+u.pathname.replace(/\/$/,''):'';}catch{return '';}
}
function stripeCheckoutHost(value){try{return new URL(value).hostname==='buy.stripe.com';}catch{return false;}}
function managedCheckoutOwner(key,djs,legacy,legacyUrl){
  if(!key)return null;
  const owners=new Set(djs.filter(d=>stripeCheckoutKey(d.stripeConnectTipLink)===key).map(d=>d.id));
  if(key===stripeCheckoutKey(legacyUrl)){if(!legacy)return {conflict:true};owners.add(legacy.id);}
  return owners.size>1?{conflict:true}:owners.size?{id:[...owners][0]}:null;
}
function manualCheckoutConflict(key,dj,djs,legacy,legacyUrl){
  if(!key)return false;
  const owner=managedCheckoutOwner(key,djs,legacy,legacyUrl);
  if(owner)return owner.conflict||owner.id!==dj.id;
  return djs.some(d=>d.id!==dj.id&&[d.tipUrl,...paymentKeys.map(k=>d.tipLinks?.[k])].some(v=>stripeCheckoutKey(v)===key));
}
function publicManualLink(value,dj,djs,legacy,legacyUrl){
  if(typeof value!=='string'||!value||value.length>500)return '';
  const key=stripeCheckoutKey(value);
  if(key)return managedCheckoutOwner(key,djs,legacy,legacyUrl)||manualCheckoutConflict(key,dj,djs,legacy,legacyUrl)?'':key;
  if(stripeCheckoutHost(value))return '';
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:'';}catch{return '';}
}
function createLoginLimiter({max=12,windowMs=900000,capacity=10000}={}){
  const records=new Map();
  function get(value,now){const key=createHash('sha256').update(String(value).slice(0,500)).digest('hex'),r=records.get(key);if(r&&r.expires<=now){records.delete(key);return [key,null];}return [key,r];}
  return {blocked(value,now=Date.now()){const [,r]=get(value,now);return Boolean(r&&r.count>=max);},
    failed(value,now=Date.now()){const [k,r]=get(value,now);if(r){r.count++;return;}if(records.size>=capacity){for(const [key,v] of records)if(v.expires<=now)records.delete(key);if(records.size>=capacity)records.delete(records.keys().next().value);}records.set(k,{count:1,expires:now+windowMs});},
    clear(value){records.delete(createHash('sha256').update(String(value).slice(0,500)).digest('hex'));}
  };
}
module.exports={bearerToken,stripeCheckoutKey,stripeCheckoutHost,paymentKeys,managedCheckoutOwner,manualCheckoutConflict,publicManualLink,createLoginLimiter};
