const {test}=require('node:test');const a=require('node:assert/strict');
const {issueMobileSession}=require('../mobile-session');
const {setTarget,enqueue,nextJob,perform,settle}=require('../mobile-push');
const token='ExpoPushToken[abcdefghijklmnop]';
test('push target is private, event-specific, deduplicated and revocable',async()=>{
 const dj={id:'dj',passwordHash:'pass'};let state={djs:[dj],requests:[{id:'req',created:100}]};
 const issued=issueMobileSession(state,dj,100);state=issued.state;
 state=setTarget(state,{scope:'dj',ref:'dj',sessionHash:state.mobileSessions[0].hash,token,enabled:true},100);
 state=enqueue(state,{scope:'dj',ref:'dj',kind:'song',eventId:'request:req',requestId:'req'},101);
 state=enqueue(state,{scope:'dj',ref:'dj',kind:'song',eventId:'request:req',requestId:'req'},101);
 a.equal(state.mobilePushOutbox.length,1);
 state=enqueue(state,{scope:'dj',ref:'dj',kind:'guest-reply',eventId:'reply:req:1',requestId:'req'},101);
 a.equal(state.mobilePushOutbox.length,2);
 const {job,target}=nextJob(state,102);
 const ticket=await perform(job,target,{accessToken:'test-token',fetcher:async(url,req)=>{a.match(url,/push\/send$/);const body=JSON.parse(req.body);a.equal(body.data.screen,'Dashboard');a.equal(body.data.requestId,'req');a.equal(body.to,token);return {ok:true,json:async()=>({data:{status:'ok',id:'ticket'}})};}});
 a.equal(ticket.state,'ticket');state=settle(state,job,ticket,102);a.equal(state.mobilePushOutbox[0].state,'ticket');
 state={...state,mobileSessions:[]};const next=nextJob(state,103);a.equal(next.target,null);
});
test('guest receipt delivery is scoped and provider acceptance is not device delivery',async()=>{
 let state={djs:[],requests:[{id:'a',created:100},{id:'b',created:100}]};
 state=setTarget(state,{scope:'guest',ref:'a',token,enabled:true},101);
 state=enqueue(state,{scope:'guest',ref:'b',eventId:'b:1',kind:'dj-reply',requestId:'b'},102);
 a.equal(state.mobilePushOutbox.length,0);
 state=enqueue(state,{scope:'guest',ref:'a',eventId:'a:1',kind:'dj-reply',requestId:'a'},102);
 const {job,target}=nextJob(state,103);
 const outcome=await perform(job,target,{accessToken:'synthetic',fetcher:async()=>({ok:true,json:async()=>({data:{status:'error',details:{error:'DeviceNotRegistered'}}})})});
 state=settle(state,job,outcome,104);a.equal(state.mobilePushTargets.length,0);a.equal(state.mobilePushOutbox[0].state,'invalid-device');
});
