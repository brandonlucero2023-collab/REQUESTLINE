'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {randomBytes,createHmac,randomUUID}=require('node:crypto');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{makePasswordHash}=require('../account-recovery');
const id=c=>c.repeat(48);
test('isolated HTTP fixture: Stripe signature/recipient/ledger and Expo request-to-receipt notification lifecycle',{timeout:45000},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rd-payment-push-'));
 const file=path.join(dir,'state.json'),preload=path.join(dir,'fake-providers.cjs'),log=path.join(dir,'expo.jsonl'),clock=path.join(dir,'clock');
 const secret='whsec_'+randomBytes(24).toString('hex'),connectSecret='whsec_'+randomBytes(24).toString('hex'),password='fixture-password-'+randomBytes(8).toString('hex'),salt=id('e'),hash=makePasswordHash(salt,password);
 const A={id:id('a'),slug:'fixture-a',name:'Fixture A',token:id('1'),salt,passwordHash:hash,loginEmail:'a@example.test',requestsOpen:true,stripeConnectId:'acct_fixtureA',stripeConnectTipLinkId:'plink_fixtureA',stripeConnectTipLink:'https://buy.stripe.com/fixtureA'};
 const B={...A,id:id('b'),slug:'fixture-b',name:'Fixture B',token:id('2'),loginEmail:'b@example.test',stripeConnectId:'acct_fixtureB',stripeConnectTipLinkId:'plink_fixtureB',stripeConnectTipLink:'https://buy.stripe.com/fixtureB'};
 const legacy={...A,id:id('c'),slug:'fixture-legacy',name:'DJ ENOVATE',token:id('3'),loginEmail:'legacy@example.test',stripeConnectId:undefined,stripeConnectTipLinkId:undefined,stripeConnectTipLink:undefined};
 const conflict={...A,id:id('d'),slug:'fixture-conflict',name:'Ambiguous mapping',token:id('4'),loginEmail:'conflict@example.test',stripeConnectId:'acct_conflict',stripeConnectTipLinkId:'plink_conflict',stripeConnectTipLink:'https://buy.stripe.com/conflict'};
 const conflict2={...conflict,id:id('f'),slug:'fixture-conflict2',token:id('5'),loginEmail:'conflict2@example.test'};
 await fs.writeFile(file,JSON.stringify({defaultOnlineRolloutV1:true,djs:[A,B,legacy,conflict,conflict2],requests:[],bookings:[],announcements:[]}));
 await fs.writeFile(log,'');await fs.writeFile(clock,'0');
 // A fresh server process with no inherited secrets or DB; any unexpected
 // network call fails. Synthetic Stripe signatures use random local secrets.
 // Expo network is intercepted, including real server ticket/receipt behavior.
 await fs.writeFile(preload,`const fs=require('node:fs');const real=Date.now;Date.now=()=>real()+Number(fs.readFileSync(${JSON.stringify(clock)},'utf8'));
 const timer=global.setInterval;global.setInterval=(fn,ms,...args)=>timer(fn,ms===1500?35:ms,...args);
 let sequence=0;global.fetch=async(url,options)=>{const u=String(url);
 if(!['https://exp.host/--/api/v2/push/send','https://exp.host/--/api/v2/push/getReceipts'].includes(u))throw Error('External network is prohibited in this test');
 if(options.headers.Authorization!=='Bearer fixture-only-expo')throw Error('unexpected credential');
 const body=JSON.parse(options.body);fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({url:u,body})+'\\n');
 if(u.endsWith('/send')){if(body.to.includes('INVALID'))return Response.json({data:{status:'error',details:{error:'DeviceNotRegistered'}}});return Response.json({data:{status:'ok',id:'fixture-ticket-'+(++sequence)}});}
 return Response.json({data:Object.fromEntries(body.ids.map(id=>[id,{status:'ok'}]))});};`);
 const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));
 const origin='http://127.0.0.1:'+port;let child;
 async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}child=null;}
 async function start(){
 let output='';child=spawn(process.execPath,['--require',preload,'server.js'],{cwd:path.resolve(__dirname,'..'),env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:file,REQUESTDROP_MOBILE_ENABLED:'true',REQUESTDROP_NATIVE_PUSH_ENABLED:'true',REQUESTDROP_EXPO_ACCESS_TOKEN:'fixture-only-expo',REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true',REQUESTDROP_PRIVACY_ENABLED:'true',REQUESTDROP_PRIVACY_CONTACT_EMAIL:'privacy@example.test',REQUESTDROP_PRIVACY_PUBLISHER:'REQUESTDROP',REQUESTDROP_PRIVACY_EFFECTIVE_DATE:'2026-12-22',REQUESTLINE_STRIPE_TIP_WEBHOOK_SECRET:secret,REQUESTLINE_STRIPE_CONNECT_WEBHOOK_SECRET:connectSecret,REQUESTLINE_STRIPE_TIP_DJ:legacy.slug,REQUESTLINE_STRIPE_TIP_LINK_ID:'plink_legacy',REQUESTLINE_STRIPE_TIP_URL:'https://buy.stripe.com/legacy'},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
 for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(output);try{if((await fetch(origin+'/api/dj/'+A.slug,{signal:AbortSignal.timeout(300)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Startup timeout '+output);
 }
 async function api(p,method='GET',data,token){const r=await fetch(origin+p,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(5000)});return {status:r.status,data:await r.json()};}
 const persisted=async()=>JSON.parse(await fs.readFile(file,'utf8'));
 const sent=async()=>(await fs.readFile(log,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
 async function waitFor(fn,label){for(let i=0;i<200;i++){const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,35));}throw Error('Timed out: '+label);}
 async function event({account=A.stripeConnectId,link=A.stripeConnectTipLinkId,session='cs_live_fixtureOne',amount=500,status='paid',type='checkout.session.completed',currency='usd',live=true,reference,connected=true,valid=true}={}){
 const payload=JSON.stringify({id:'evt_fixture'+randomUUID().replace(/-/g,''),type,livemode:live,...(connected?{account}:{}),data:{object:{object:'checkout.session',id:session,mode:'payment',payment_status:status,currency,amount_total:amount,payment_link:link,client_reference_id:reference}}});
 const offset=Number(await fs.readFile(clock,'utf8')),ts=Math.floor((Date.now()+offset)/1000),h=createHmac('sha256',valid?(connected?connectSecret:secret):'wrong-secret').update(ts+'.'+payload).digest('hex');
 const r=await fetch(origin+'/api/stripe/'+(connected?'connect-tip-webhook':'tip-webhook'),{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':'t='+ts+',v1='+h},body:payload,signal:AbortSignal.timeout(5000)});return r.status;
 }
 try{
 await start();
 const policy=await fetch(origin+'/privacy-policy');assert.equal(policy.status,200);assert.match(await policy.text(),/mailto:privacy@example.test/);
 assert.equal((await api('/api/privacy-policy/availability')).data.available,true);
 const at=(await api('/api/mobile/login','POST',{identifier:A.loginEmail,password})).data.token;
 const bt=(await api('/api/mobile/login','POST',{identifier:B.loginEmail,password})).data.token;
 const ta='ExpoPushToken[fixtureDJACorrect]',tb='ExpoPushToken[fixtureDJBCorrect]',tg='ExpoPushToken[fixtureGuestCorrect]',bad='ExpoPushToken[fixtureINVALIDDevice]';
 assert.equal((await api('/api/mobile/push/dj','POST',{token:ta,enabled:true})).status,401);
 assert.equal((await api('/api/mobile/push/dj','POST',{token:'wrong',enabled:true},at)).status,400);
 for(const [token,session] of [[ta,at],[tb,bt],[bad,at]])assert.equal((await api('/api/mobile/push/dj','POST',{token,enabled:true},session)).status,200);
 const reqBody={song:'Fixture song',artist:'Fixture artist',message:'Private message should not appear in notifications',clientRequestId:randomUUID()};
 const request=await api('/api/request/'+A.slug,'POST',reqBody);assert.equal(request.status,200);
 const rid=request.data.id;assert.equal((await api('/api/request/'+A.slug,'POST',reqBody)).data.id,rid);
 const ref=(await persisted()).requests.find(r=>r.id===rid).tipReference;
 assert.equal((await api('/api/mobile/push/guest','POST',{requestId:rid,token:tg,enabled:true})).status,200);
 const birth=await api('/api/request/'+A.slug,'POST',{kind:'birthday',birthdayName:'Fixture',message:'Private birthday message',clientRequestId:randomUUID()});assert.equal(birth.status,200);
 assert.equal((await api('/api/requests/'+rid,'PATCH',{status:'accepted'},at)).status,200);
 assert.equal((await api('/api/requests/'+rid,'PATCH',{status:'accepted'},at)).status,200);
 const reply={reply:'great-pick',clientMessageId:randomUUID()};
 for(let i=0;i<2;i++)assert.equal((await api('/api/requests/'+rid+'/quick-reply','PATCH',reply,at)).status,200);
 assert.equal((await api('/api/requests/'+rid+'/quick-reply','PATCH',{...reply,clientMessageId:randomUUID()},at)).status,200);
 const reaction={reaction:'🔥',clientMessageId:randomUUID()};
 for(let i=0;i<2;i++)assert.equal((await api('/api/request-status/'+rid,'PATCH',reaction)).status,200);
 assert.equal(await event({reference:ref,valid:false}),400);
 assert.equal(await event({reference:ref,live:false,session:'cs_test_fixture'}),200);
 assert.equal(await event({reference:ref,status:'unpaid'}),200);
 assert.equal(await event({reference:ref,link:B.stripeConnectTipLinkId}),200);
 assert.equal(await event({reference:ref,currency:'eur'}),200);
 assert.equal(await event({reference:ref,type:'checkout.session.async_payment_failed'}),200);
 assert.equal(await event({reference:ref,account:'acct_conflict',link:'plink_conflict'}),503);
 assert.equal((await persisted()).confirmedTips,undefined);
 assert.equal(await event({reference:ref}),200);
 assert.equal(await event({reference:ref,amount:999}),200);
 // Valid separate recipient, cross-DJ reference must not attach to A's request.
 assert.equal(await event({account:B.stripeConnectId,link:B.stripeConnectTipLinkId,reference:ref,session:'cs_live_fixtureTwo',type:'checkout.session.async_payment_succeeded',amount:123}),200);
 assert.equal(await event({connected:false,link:'plink_legacy',reference:ref,session:'cs_live_fixtureLegacy',amount:250}),200);
 const manual=await api('/api/me/manual-tips','POST',{id:randomUUID(),cents:111,paymentMethod:'cash',created:Date.now(),requestId:rid},A.token);assert.equal(manual.status,201);
 const summary=(await api('/api/requests','GET',undefined,at)).data.tipSummary;
 assert.equal(summary.verifiedCents,500);assert.equal(summary.manualCents,111);
 assert.equal((await api('/api/request-status/'+rid)).data.tipCents,500);
 assert.equal((await api('/api/requests','GET',undefined,bt)).data.tipSummary.verifiedCents,123);
 assert.equal((await persisted()).confirmedTips.find(t=>t.djId===B.id).requestId,undefined);
 assert.equal((await persisted()).confirmedTips.find(t=>t.djId===legacy.id).requestId,undefined);
 await waitFor(async()=>{let s=await persisted();return s.mobilePushOutbox?.length>=9&&s.mobilePushOutbox.every(j=>!['pending'].includes(j.state));},'push tickets');
 const messages=(await sent()).filter(x=>x.url.endsWith('/send')).map(x=>x.body);
 assert.equal(messages.filter(x=>x.to===ta&&x.data.requestId===rid&&x.body.includes('song request')).length,1);
 assert.equal(messages.filter(x=>x.to===ta&&x.body.includes('birthday')).length,1);
 assert.equal(messages.filter(x=>x.to===tg&&x.body.includes('accepted')).length,1);
 assert.equal(messages.filter(x=>x.to===tg&&x.body==='Your DJ replied.').length,2);
 assert.equal(messages.filter(x=>x.to===ta&&x.body.includes('guest replied')).length,1);
 assert.equal(messages.filter(x=>x.to===ta&&x.body.includes('verified tip')).length,1);
 assert.equal(messages.filter(x=>x.to===tb).length,1);
 assert.equal(messages.find(x=>x.to===tb).data.requestId,undefined);
 assert.equal(messages.filter(x=>x.to===bad).length,1);
 assert.ok(!JSON.stringify(messages).includes('Private message'));assert.ok(!JSON.stringify(messages).includes('Private birthday'));
 await fs.writeFile(clock,'61000');
 await waitFor(async()=>{const s=await persisted();return s.mobilePushOutbox.every(j=>!['ticket','pending'].includes(j.state));},'provider receipts');
 assert.ok((await sent()).some(x=>x.url.endsWith('/getReceipts')));
 assert.equal((await persisted()).mobilePushTargets.some(x=>x.token===bad),false);
 assert.equal((await api('/api/mobile/logout','POST',{},at)).status,200);
 const prior=(await sent()).length;
 await stop();await start();
 assert.equal(await event({reference:ref}),200);
 assert.equal((await persisted()).confirmedTips.length,3);
 // No alert on a replay or new activity after the DJ device logout.
 assert.equal((await api('/api/request/'+A.slug,'POST',{song:'Next',artist:'Fixture'})).status,200);
 await new Promise(r=>setTimeout(r,250));
 assert.equal((await sent()).length,prior);
 assert.equal((await persisted()).mobilePushTargets.some(x=>x.token===ta),false);
 }finally{await stop();await fs.rm(dir,{recursive:true,force:true});}
});
