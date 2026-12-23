'use strict';
const fs=require('node:fs'),path=require('node:path');
const {normalizeAccountEmail}=require('./account-recovery');
const htmlEscape=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function policyConfig(env){
 if(env.REQUESTDROP_PRIVACY_ENABLED!=='true'||env.REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED!=='true')return null;
 const email=normalizeAccountEmail(env.REQUESTDROP_PRIVACY_CONTACT_EMAIL);
 const publisher=String(env.REQUESTDROP_PRIVACY_PUBLISHER||'').trim();
 const date=String(env.REQUESTDROP_PRIVACY_EFFECTIVE_DATE||'');
 const dateObj=new Date(date+'T00:00:00Z');
 if(!email||!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)||!publisher||publisher.length>120||/[<>\x00-\x1f\x7f]/.test(publisher)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(dateObj.getTime())||dateObj.toISOString().slice(0,10)!==date)return null;
 return {email,publisher,date};
}
function renderPolicy(env){
 const config=policyConfig(env);if(!config)return null;
 return fs.readFileSync(path.join(__dirname,'templates','privacy-policy.html'),'utf8').replace(/\{\{(email|publisher|date)\}\}/g,(_,k)=>htmlEscape(config[k]));
}
function renderTerms(env,version,rules){const config=policyConfig(env);if(!config||env.REQUESTDROP_MODERATION_ENABLED!=='true')return null;const fields={...config,version,rules};return fs.readFileSync(path.join(__dirname,'templates','terms.html'),'utf8').replace(/\{\{(email|publisher|date|version|rules)\}\}/g,(_,k)=>htmlEscape(fields[k]));}
module.exports={policyConfig,renderPolicy,renderTerms};
