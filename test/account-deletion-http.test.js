'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {makePasswordHash}=require('../account-recovery');
const {generateVAPIDKeys}=require('web-push');
const id=c=>c.repeat(48);
test('actual account erasure persists across restart and removes auxiliary QR and push records without touching other accounts',{timeout:120000},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rd-erasure-')),file=path.join(dir,'state.json');
 const password='Fixture-only-strong-password!',salt=id('e'),hash=makePasswordHash(salt,password);
 const A={id:id('a'),slug:'deletion-a',name:'Delete A',token:id('1'),bridgeKey:id('3'),salt,passwordHash:hash,loginEmail:'delete-a@example.test',requestsOpen:true};
 const B={...A,id:id('b'),slug:'deletion-b',name:'Keep B',token:id('2'),bridgeKey:id('4'),loginEmail:'keep-b@example.test'};
 const business={slug:'business-a',profile:{name:'Fixture Business'},listed:true,token:id('5'),passwordHash:hash,salt,loginEmail:'business@example.test'};
 const connected={...A,id:id('c'),slug:'payment-dj',name:'Payment DJ',token:id('6'),bridgeKey:id('0'),loginEmail:'payment@example.test',stripeConnectId:'acct_fixture',stripeConnectTipLinkId:'plink_fixture',stripeConnectTipLink:'https://buy.stripe.com/fixtureDeleted'};
 const state={defaultOnlineRolloutV1:true,djs:[A,B,connected],businessCards:[business],requests:[{id:id('d'),djId:A.id,kind:'song',song:'Erase me',created:Date.now()}],bookings:[],announcements:[]};
 await fs.writeFile(file,JSON.stringify(state));
 const postgres=process.env.ACCOUNT_DELETION_PG_TEST==='1',uri='postgresql://postgres:fixture-only@127.0.0.1:55432/account_deletion_test';
 let pool,preload,child;
 if(postgres){
   const ca=await fs.readFile('/tmp/rd-pg-cert/server.crt','utf8');
   pool=new (require('pg').Pool)({connectionString:uri,ssl:{ca,rejectUnauthorized:true}});
   preload=path.join(dir,'pg-test-ca.cjs');
   await fs.writeFile(preload,`const pg=require(${JSON.stringify(require.resolve('pg'))});const Pool=pg.Pool;pg.Pool=class extends Pool{constructor(o){super({...o,ssl:{...o.ssl,ca:[...(o.ssl?.ca||[]),${JSON.stringify(ca)}]}})}};`);
 }
 const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));
 const origin='http://127.0.0.1:'+port;const auth=token=>({Authorization:'Bearer '+token});
 const admin={'x-admin-key':'fixture-admin'};
 async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}child=null;}
 async function start(enabled=true){
   let output='';
   child=spawn(process.execPath,[...(postgres?['--require',preload]:[]),'server.js'],{cwd:path.resolve(__dirname,'..'),env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:file,ADMIN_KEY:'fixture-admin',REQUESTDROP_MOBILE_ENABLED:'true',...(enabled?{REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true'}:{}),...(postgres?{DATABASE_URL:uri}:{})},stdio:['ignore','pipe','pipe']});
   child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
   for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(output);try{if((await fetch(origin+'/api/dj/'+B.slug,{signal:AbortSignal.timeout(300)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}
   throw Error('Startup timeout '+output);
 }
 async function call(url,method='GET',data,headers={}){const r=await fetch(origin+url,{method,headers:{'Content-Type':'application/json',...headers},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(10000)});return {status:r.status,data:await r.json()};}
 async function persisted(){return postgres?(await pool.query('SELECT payload FROM requestline_private.app_state WHERE id=1')).rows[0].payload:JSON.parse(await fs.readFile(file,'utf8'));}
 async function auxiliary(){return postgres?{qr:(await pool.query('SELECT dj_id FROM requestline_private.dj_qr_counts ORDER BY dj_id')).rows.map(x=>x.dj_id),push:(await pool.query('SELECT dj_id FROM requestline_private.push_subscriptions ORDER BY dj_id')).rows.map(x=>x.dj_id)}:{qr:Object.keys(JSON.parse(await fs.readFile(file+'.dj-qr-counts.json','utf8'))).sort(),push:JSON.parse(await fs.readFile(file+'.phone-push.json','utf8')).subscriptions.map(x=>x.djId).sort()};}
 try{
   await start(false);
   assert.equal((await call('/api/account/deletion-request','POST',{role:'dj',identifier:A.slug,password,confirmation:'DELETE'})).status,503);
   assert.equal((await fetch(origin+'/account-deletion')).status,404);
   assert.equal((await fetch(origin+'/privacy-policy')).status,404);
   assert.equal((await call('/api/privacy-policy/availability')).data.available,false);
   assert.equal((await persisted()).djs.length,3);
   await stop();await start();
   for(const dj of [A,B]){
    assert.equal((await fetch(origin+'/q/'+dj.slug,{redirect:'manual'})).status,302);
    const key=generateVAPIDKeys().publicKey;
    assert.equal((await call('/api/me/phone-push/subscription','POST',{endpoint:'https://fcm.googleapis.com/fcm/send/fixture-'+dj.slug,keys:{p256dh:key,auth:Buffer.alloc(16,1).toString('base64url')}},auth(dj.token))).status,200);
   }
   assert.deepEqual(await auxiliary(),{qr:[A.id,B.id],push:[A.id,B.id]});
   const mobile=await call('/api/mobile/login','POST',{identifier:A.loginEmail,password});assert.equal(mobile.status,200);
   const ref=id('7'),payload={role:'dj',identifier:A.slug,password,confirmation:'DELETE',reference:ref};
   assert.equal((await call('/api/account/deletion-request','POST',{...payload,password:'wrong'})).status,401);
   assert.equal((await call('/api/account/deletion-request','POST',payload)).status,200);
   assert.deepEqual(await auxiliary(),{qr:[B.id],push:[B.id]});
   assert.equal((await call('/api/bridge/now-playing','POST',{}, {'x-bridge-key':A.bridgeKey})).status,401);
   assert.equal((await call('/api/mobile/me','GET',undefined,auth(mobile.data.token))).status,401);
   assert.equal((await call('/api/request-status/'+id('d'))).status,404);
   assert.equal((await fetch(origin+'/q/'+A.slug,{redirect:'manual'})).status,404);
   assert.equal((await call('/api/account/deletion-status','POST',{reference:ref})).data.request.status,'completed');
   const payment=await call('/api/account/deletion-request','POST',{role:'dj',identifier:connected.slug,password,confirmation:'DELETE',reference:id('8')});
   assert.equal(payment.status,202);assert.equal(payment.data.request.status,'pending_provider');
   assert.equal((await call('/api/admin/account-deletion-requests', 'GET',undefined,admin)).data.pendingProvider.length,1);
   assert.equal((await call('/api/admin/account-deletion-requests/'+id('8')+'/provider-cleanup','POST',{kind:'connect',paymentLink:'plink_fixture'},admin)).status,503);
   assert.equal((await call('/api/me','PATCH',{tipLinks:{wallet:connected.stripeConnectTipLink}},auth(B.token))).status,400);
   if(process.env.ACCOUNT_DELETION_BROWSER_TEST==='1'){
     const {chromium,webkit,devices}=require('/tmp/rd-browser/node_modules/playwright');
     for(const [engine,device] of [[chromium,'Pixel 7'],[webkit,'iPhone 13']]){
       const browser=await engine.launch({headless:true});
       try{
         // Create independent synthetic accounts for each browser.
         const slug='browser-'+device.toLowerCase().replace(/ /g,'-');
         assert.equal((await call('/api/business-card/signup','POST',{slug,password,name:'Browser Fixture'})).status,201);
         const context=await browser.newContext({...devices[device],serviceWorkers:'block'});
         await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
         const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
         await page.goto(origin+'/account-deletion');await page.locator('#role').selectOption('business');await page.locator('#identifier').fill(slug);await page.locator('#password').fill(password);await page.locator('#confirmation').fill('DELETE');await page.locator('#submit').click();
         await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Account deletion completed.'));
         assert.match(await page.locator('#reference').inputValue(),/^[a-f0-9]{48}$/);
         assert.equal(await page.locator('#password').inputValue(),'');
         await page.locator('#check').click();await page.waitForFunction(()=>document.querySelector('#lookupStatus').textContent==='Account deletion completed.');
         assert.equal((await call('/api/business-card/card/'+slug)).status,404);
         assert.equal(errors.length,0,errors.join('\n'));await context.close();
       }finally{await browser.close();}
     }
   }
   assert.equal((await call('/api/account/deletion-request','POST',{role:'business',identifier:business.slug,password,confirmation:'DELETE',reference:id('9')})).status,200);
   assert.equal((await call('/api/business-card/me','GET',undefined,auth(business.token))).status,401);
   assert.equal((await call('/api/business-card/card/'+business.slug)).status,404);
   await stop();await start();
   const after=await persisted();assert.deepEqual(after.djs.map(d=>d.id),[B.id]);assert.deepEqual(after.businessCards,[]);assert.deepEqual(after.requests,[]);assert.deepEqual(after.mobileSessions,[]);
   assert.deepEqual(await auxiliary(),{qr:[B.id],push:[B.id]});
   assert.equal((await call('/api/account/deletion-status','POST',{reference:ref})).data.request.status,'completed');
   assert.equal((await call('/api/dj/'+B.slug)).status,200);
 }finally{await stop();if(pool)await pool.end();await fs.rm(dir,{recursive:true,force:true});}
});
