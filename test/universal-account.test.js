'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {universalLogin,emailInUse}=require('../universal-account');
const {makePasswordHash}=require('../account-recovery');
const {handleBusinessCard}=require('../business-card');
const token=()=>crypto.randomBytes(24).toString('hex');
const pwd='test-pass-123';
function account(slug,fields){const salt=token();return {slug,salt,passwordHash:makePasswordHash(salt,pwd),token:token(),...fields};}
test('universal email and legacy username login route to the correct account without exposing sign-in email',async()=>{
 let state={djs:[account('my-dj',{id:'dj-id',loginEmail:'dj@example.com'}),account('legacy-dj',{id:'legacy-id',recoveryContacts:{email:'verified@example.com'}})],businessCards:[account('my-brand',{loginEmail:'owner@example.com',profile:{name:'Brand'}})]};
 async function login(input){let result;await universalLogin({}, {},state,{body:async()=>input,send:(_,status,data)=>{result={status,data}},saveState:async next=>{state=next},token,publicDJ:d=>({slug:d.slug})});return result;}
 assert.equal(emailInUse(state,'OWNER@EXAMPLE.COM'),true);
 assert.equal(emailInUse(state,'verified@example.com'),true);
 assert.equal(emailInUse(state,'owner@example.com',state.businessCards[0]),false);
 const dj=await login({identifier:' DJ@EXAMPLE.COM ',password:pwd});assert.equal(dj.data.accountType,'dj');assert.equal(dj.data.dj.slug,'my-dj');assert.equal(dj.data.dj.loginEmail,undefined);
 const owner=await login({identifier:'owner@example.com',password:pwd});assert.equal(owner.data.accountType,'business');assert.equal(owner.data.token,state.businessCards[0].token);assert.equal(owner.data.loginEmail,undefined);
 assert.equal((await login({identifier:'verified@example.com',password:pwd})).data.accountType,'dj');
 assert.equal((await login({identifier:'my-brand',password:pwd})).data.accountType,'business');
 assert.equal((await login({identifier:'owner@example.com',password:'wrong'})).status,401);
 const legacy=account('my-brand',{id:'overlap'});state.djs.push(legacy);
 assert.equal((await login({identifier:'my-brand',password:pwd})).status,409);
 assert.equal((await login({identifier:'my-brand',password:pwd,accountType:'business'})).data.accountType,'business');
});
test('new business email is private and duplicate emails are rejected; legacy owner can link an email',async()=>{
 let db={djs:[account('dj',{recoveryContacts:{email:'dj@example.com'}})],businessCards:[]};
 async function req(method,path,input,bearer){let result;await handleBusinessCard({method,headers:bearer?{authorization:'Bearer '+bearer}:{},socket:{remoteAddress:'email-test'}},{},new URL('/api/business-card/'+path,'https://requestdrop.us'),db,{body:async()=>input,send:(_,status,data)=>{result={status,data}},saveState:async next=>{db=next}});return result;}
 assert.equal((await req('POST','signup',{slug:'biz',name:'Business',email:'dj@example.com',password:pwd})).status,409);
 const registered=await req('POST','signup',{slug:'biz',name:'Business',email:'business@example.com',password:pwd});
 assert.equal(registered.status,201);assert.equal(registered.data.card.email,'');assert.equal(registered.data.card.loginEmail,undefined);
 const pub=await req('GET','card/biz');assert.equal(pub.data.card.loginEmail,undefined);
 assert.equal((await req('POST','login',{slug:'business@example.com',password:pwd})).status,200);
 const legacy=await req('POST','signup',{slug:'legacy',name:'Legacy',password:pwd});
 assert.equal((await req('POST','sign-in-email',{email:'business@example.com',password:pwd},legacy.data.token)).status,409);
 assert.equal((await req('POST','sign-in-email',{email:'legacy@example.com',password:'wrong'},legacy.data.token)).status,400);
 assert.equal((await req('POST','sign-in-email',{email:'legacy@example.com',password:pwd},legacy.data.token)).status,200);
 assert.equal((await req('GET','me',null,legacy.data.token)).data.loginEmail,'legacy@example.com');
 assert.equal((await req('GET','card/legacy')).data.card.loginEmail,undefined);
});
