'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{randomUUID}=require('node:crypto'),{makePasswordHash}=require('../account-recovery');
const id=c=>c.repeat(48);
test('community rules, report and blocking across web/mobile, owner-safe moderation and account deletion',{timeout:75000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rd-moderation-')),file=path.join(dir,'state.json');
 const password='Only-synthetic-password!',salt=id('c'),passwordHash=makePasswordHash(salt,password),now=Date.now();
 const a={id:id('a'),slug:'fixture-dj-a',name:'DJ A',token:id('1'),salt,passwordHash,loginEmail:'a@example.test',requestsOpen:true};
 const b={...a,id:id('b'),slug:'fixture-dj-b',name:'DJ B',token:id('2'),loginEmail:'b@example.test'};
 await fs.writeFile(file,JSON.stringify({defaultOnlineRolloutV1:true,djs:[a,b],businessCards:[{slug:'fixture-business',listed:true,profile:{name:'Business'}}],requests:[],announcements:[],bookings:[],venueSets:[],venueRoster:[]}));
 const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));
 const origin='http://127.0.0.1:'+port;let child;
 async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}child=null;}
 t.after(async()=>{await stop();await fs.rm(dir,{recursive:true,force:true});});
 async function start(enabled,privacy=true){let output='';child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:file,REQUESTDROP_MOBILE_ENABLED:'true',REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true',REQUESTDROP_MODERATION_ENABLED:String(enabled),REQUESTDROP_PRIVACY_ENABLED:String(privacy),REQUESTDROP_PRIVACY_CONTACT_EMAIL:'support@example.test',REQUESTDROP_PRIVACY_PUBLISHER:'REQUESTDROP',REQUESTDROP_PRIVACY_EFFECTIVE_DATE:'2026-12-22',ADMIN_KEY:'fixture-admin-only'},stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(output);try{if((await fetch(origin+'/api/moderation/config',{signal:AbortSignal.timeout(300)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,50));}throw Error('Startup failed: '+output);}
 async function api(p,{method='GET',body,token,admin=false}={}){const r=await fetch(origin+p,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(admin?{'x-admin-key':'fixture-admin-only'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(5000)});return {status:r.status,data:await r.json()};}
 const post=(p,body,token)=>api(p,{method:'POST',body,token});const patch=(p,body,token)=>api(p,{method:'PATCH',body,token});
 const action=(body,token)=>post('/api/moderation/action',body,token);
 await start(true,false);assert.equal((await api('/api/moderation/config')).data.available,false);assert.equal((await post('/api/request/'+a.slug,{song:'Song',artist:'Artist'})).status,503);await stop();
 await start(true);const config=(await api('/api/moderation/config')).data;assert.equal(config.available,true);assert.match(await (await fetch(origin+'/community-rules')).text(),/support@example.test/);assert.match(await (await fetch(origin+'/terms')).text(),/Terms of Use/);assert.match(await (await fetch(origin+'/support')).text(),/support@example.test/);
 const guest=randomUUID(),guest2=randomUUID(),bad=randomUUID(),termsVersion=config.version,request={song:'A song',artist:'Artist',guestKey:guest,termsVersion,clientRequestId:randomUUID()};
 assert.equal((await post('/api/request/'+a.slug,{...request,termsVersion:undefined})).status,400);
 assert.equal((await post('/api/request/'+a.slug,{...request,guestKey:undefined})).status,400);
 assert.equal((await post('/api/request/'+a.slug,{...request,message:'I will kill you'})).status,400);
 const login=await post('/api/mobile/login',{identifier:a.loginEmail,password});assert.equal(login.status,200);const token=login.data.token;
 const one=await post('/api/request/'+a.slug,request);assert.equal(one.status,200);const rid=one.data.id;
 assert.equal((await post('/api/request/'+a.slug,request)).data.id,rid);
 assert.equal((await post('/api/request/'+a.slug,{...request,guestKey:guest2})).status,409);
 const two=await post('/api/request/'+a.slug,{...request,guestKey:guest2,clientRequestId:randomUUID()});assert.equal(two.status,200);
 let queue=await api('/api/requests',{token});assert.equal(queue.data.requests.length,2);assert.equal(queue.data.requests[0].moderationGuestKey,undefined);assert.equal(queue.data.moderationAvailable,true);
 assert.equal((await action({action:'report',targetType:'request',target:rid,category:'harassment'},b.token)).status,403);
 assert.equal((await action({action:'block',targetType:'request',target:rid,guestKey:bad})).status,403);
 assert.equal((await action({action:'report',targetType:'request',target:rid,category:'harassment'},token)).status,200);
 assert.equal((await action({action:'report',targetType:'request',target:rid,category:'harassment'},token)).status,200);
 assert.equal((await api('/api/admin/moderation-reports')).status,401);
 const reports=(await api('/api/admin/moderation-reports',{admin:true})).data.reports;assert.equal(reports.length,1);assert.equal(reports[0].reporter,undefined);assert.equal(reports[0].content.song,'A song');
 assert.equal((await action({action:'block',targetType:'request',target:rid},token)).status,200);
 assert.equal((await post('/api/request/'+a.slug,{...request,clientRequestId:randomUUID()})).status,403);
 const receipt=await api('/api/request-status/'+rid);assert.equal(receipt.data.conversationClosed,true);assert.equal(receipt.data.replyOpen,false);assert.equal(receipt.data.tipCheckout,'');
 assert.equal((await patch('/api/request-status/'+rid,{reaction:'🔥'})).status,403);
 assert.equal((await patch('/api/requests/'+rid+'/quick-reply',{reply:'great-pick'},a.token)).status,403);
 assert.equal((await patch('/api/requests/'+rid,{status:'accepted'},a.token)).status,403);
 queue=await api('/api/requests',{token});assert.equal(queue.data.requests.length,1);assert.equal(queue.data.requests[0].id,two.data.id);
 assert.equal((await post('/api/request/'+b.slug,{...request,clientRequestId:randomUUID()})).status,200);
 assert.equal((await action({action:'block',targetType:'dj',target:b.slug,guestKey:guest2})).status,200);
 assert.equal((await post('/api/request/'+b.slug,{...request,guestKey:guest2,clientRequestId:randomUUID()})).status,403);
 assert.equal((await patch('/api/me',{expectedProfileId:a.id,profile:{bio:'Hello'}},token)).status,400);
 assert.equal((await patch('/api/me',{expectedProfileId:a.id,profile:{bio:'Hello'},termsVersion},token)).status,200);
 assert.equal((await patch('/api/me',{expectedProfileId:a.id,profile:{bio:'I will kill you'},termsVersion},token)).status,400);
 assert.equal((await action({action:'report',targetType:'dj',target:b.slug,guestKey:guest,category:'spam'})).status,200);
 assert.equal((await action({action:'report',targetType:'business',target:'fixture-business',guestKey:guest,category:'spam'})).status,200);
 const list=(await api('/api/admin/moderation-reports',{admin:true})).data.reports;
 for(const row of list.filter(x=>x.type!=='request'))assert.equal((await api('/api/admin/moderation-reports/'+row.id,{method:'POST',admin:true,body:{decision:'hide'}})).status,200);
 assert.equal((await api('/api/dj/'+b.slug)).status,404);assert.equal((await api('/api/public-schedule/'+b.slug)).status,404);assert.equal((await api('/api/djs')).data.djs.some(d=>d.slug===b.slug),false);
 assert.equal((await api('/api/business-card/card/fixture-business')).status,404);assert.equal((await api('/api/business-card/directory')).data.cards.length,0);
 assert.equal((await api('/api/admin/moderation-reports/'+reports[0].id,{method:'POST',admin:true,body:{decision:'hide'}})).status,200);
 let state=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(state.requests.find(r=>r.id===rid).moderationHidden,true);assert.ok(!JSON.stringify(state).includes(guest));assert.ok(!JSON.stringify(state).includes(guest2));
 await stop();await start(true);assert.equal((await post('/api/request/'+a.slug,{...request,clientRequestId:randomUUID()})).status,403);assert.equal((await api('/api/dj/'+b.slug)).status,404);
 if(process.env.MODERATION_BROWSER_TEST==='1'){
  const {chromium,devices}=require(process.env.PLAYWRIGHT_MODULE||'/tmp/rd-browser/node_modules/playwright');
  const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
  try{const context=await browser.newContext({...devices['Pixel 7'],serviceWorkers:'block'});await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
   const page=await context.newPage();let agree=false;let dialogs=0;page.on('dialog',async d=>{dialogs++;if(agree)await d.accept();else await d.dismiss()});
   await page.goto(origin+'/?dj='+a.slug);await page.locator('#guestTitle').filter({hasText:'DJ A'}).waitFor();
   await page.locator('#songChoice').click();await page.locator('#song').fill('Browser track');await page.locator('#artist').fill('Browser artist');await page.locator('#sendSong').click();
   await page.locator('#guestStatus').filter({hasText:'Community rules must be accepted'}).waitFor();assert.equal(dialogs,1);
   agree=true;await page.locator('#sendSong').click();await page.locator('#guestStatus').filter({hasText:'Request sent!'}).waitFor();
   const safety=page.locator('#guestRequestCards details.rd-safety-actions').first();await safety.locator('summary').click();await safety.getByLabel('Reason for report').selectOption('spam');await safety.getByRole('button',{name:'Report',exact:true}).click();await safety.getByText('Report submitted for review.').waitFor();
   await safety.getByRole('button',{name:'Block DJ',exact:true}).click();await safety.getByText('Contact blocked.').waitFor();
   await page.reload();await page.locator('#guestTitle').filter({hasText:'DJ A'}).waitFor();await page.locator('#songChoice').click();await page.locator('#song').fill('Second browser track');await page.locator('#artist').fill('Browser artist');await page.locator('#sendSong').click();await page.locator('#guestStatus').filter({hasText:'Requests between these users are blocked'}).waitFor();
   await page.goto(origin+'/moderation-admin');await page.locator('#key').fill('fixture-admin-only');await page.getByRole('button',{name:'Load reports'}).click();await page.locator('article').filter({hasText:'Browser track'}).waitFor();await context.close();
  }finally{await browser.close();}
 }
 const businessReport=list.find(x=>x.type==='business');assert.equal((await api('/api/admin/moderation-reports/'+businessReport.id,{method:'POST',admin:true,body:{decision:'restore'}})).status,200);assert.equal((await api('/api/business-card/card/fixture-business')).status,200);
 const deletion=await post('/api/mobile/account-deletion',{expectedAccountId:a.id,password,confirmation:'DELETE',reference:id('d')},token);assert.equal(deletion.status,200);
 state=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(state.moderationBlocks.some(r=>r.djId===a.id),false);assert.equal(state.moderationReports.some(r=>r.djId===a.id),false);assert.equal(state.requests.some(r=>r.djId===a.id),false);
});
