'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const id=c=>c.repeat(48);
const A=id('a'),B=id('b'),DA=id('c'),DB=id('d'),SA=id('e'),SB=id('f'),ST=id('1');
async function freePort(){
  const s=net.createServer();s.listen(0,'127.0.0.1');await once(s,'listening');
  const port=s.address().port;await new Promise(r=>s.close(r));return port;
}
test('HTTP smoke: table flow, payment isolation, legacy requests, tablet station, concurrent writes and restart', {timeout:120000},async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rd-table-test-'));
  const file=path.join(dir,'data.json');
  const now=Date.now();
  const postgres=process.env.TABLE_CONNECT_PG_TEST==='1';
  const localDb='postgresql://postgres:fixture-only@127.0.0.1:55432/table_connect_test';
  let pool,preload;
  if(postgres){
    const ca=await fs.readFile('/tmp/rd-pg-cert/server.crt','utf8');
    pool=new (require('pg').Pool)({connectionString:localDb,ssl:{ca,rejectUnauthorized:true}});
    preload=path.join(dir,'pg-test-ca.cjs');
    // Test process only: trust the ephemeral local PostgreSQL certificate.
    await fs.writeFile(preload,`const pg=require(${JSON.stringify(require.resolve('pg'))});const Pool=pg.Pool;pg.Pool=class extends Pool{constructor(o){super({...o,ssl:{...o.ssl,ca:[...(o.ssl?.ca||[]),${JSON.stringify(ca)}]}})}};`);
  }
  await fs.writeFile(file,JSON.stringify({defaultOnlineRolloutV1:true,venues:[{id:A,name:'Test Venue A',address:'100 Test Street, CA'},{id:B,name:'Test Venue B',address:'200 Test Street, CA'}],djs:[{id:DA,name:'DJ A',slug:'dj-a',token:id('2'),requestsOpen:true,tipLinks:{wallet:'https://buy.stripe.com/fixtureA',venmo:'https://venmo.com/u/fixtureA'},stripeConnectId:'acct_fixture_A',stripeConnectTipLink:'https://buy.stripe.com/managedFixtureA'},{id:DB,name:'DJ B',slug:'dj-b',token:id('3'),requestsOpen:true,tipLinks:{wallet:'https://buy.stripe.com/fixtureB'}}],requests:[],bookings:[],announcements:[],venueSets:[{id:SA,venueId:A,djId:DA,start:now-10000,end:now+600000},{id:SB,venueId:B,djId:DB,start:now-10000,end:now+600000}],tableStations:[{id:ST,venueId:A,label:'Tablet 1',enabled:true}]}));
  const port=await freePort();
  let child;
  async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}child=null;}
  async function start(){
    let output='';
    child=spawn(process.execPath,[...(postgres?['--require',preload]:[]),'server.js'],{cwd:path.resolve(__dirname,'..'),env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:file,ADMIN_KEY:'fixture-admin',...(postgres?{DATABASE_URL:localDb}:{})},stdio:['ignore','pipe','pipe']});
    child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
    for(let i=0;i<100;i++){
      if(child.exitCode!==null)throw Error('Test server exited: '+output);
      try{const r=await fetch('http://127.0.0.1:'+port+'/api/dj/dj-a',{signal:AbortSignal.timeout(300)});if(r.ok)return;}catch{}
      await new Promise(r=>setTimeout(r,100));
    }
    throw Error('Test server did not start: '+output);
  }
  async function call(method,url,data,headers={}){
    const r=await fetch('http://127.0.0.1:'+port+url,{method,headers:{'Content-Type':'application/json',...headers},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(5000)});
    return {status:r.status,data:await r.json()};
  }
  try{
    await start();
    const publicA=await call('GET','/api/dj/dj-a');
    const publicB=await call('GET','/api/dj/dj-b');
    assert.equal(publicA.data.dj.tipLinks.wallet,'https://buy.stripe.com/fixtureA');
    assert.equal(publicB.data.dj.tipLinks.wallet,'https://buy.stripe.com/fixtureB');
    assert.ok(!JSON.stringify(publicA.data).includes('acct_fixture_A'));
    assert.ok(!JSON.stringify(publicA.data).includes(id('2')));
    const djBAuth={Authorization:'Bearer '+id('3')};
    assert.equal((await call('PATCH','/api/me',{tipLinks:{wallet:'https://buy.stripe.com/fixtureA'}},djBAuth)).status,400);
    assert.equal((await call('PATCH','/api/me',{tipLinks:{wallet:'https://buy.stripe.com/managedFixtureA'}},djBAuth)).status,400);
    assert.equal((await call('GET','/api/dj/dj-b')).data.dj.tipLinks.wallet,'https://buy.stripe.com/fixtureB');
    const issued=await call('POST','/api/admin/venue-connect',{venueId:A},{'x-admin-key':'fixture-admin'});
    assert.equal(issued.status,201);
    const key={Authorization:'Bearer '+issued.data.key};
    assert.equal((await call('POST','/api/venue-connect',{count:2},key)).status,200);
    const table=(await call('GET','/api/venue-connect',undefined,key)).data.tables[0].id;
    const publicPath='/api/public-table-connect';
    const song={song:'Test song',artist:'Test artist',venueSet:SA,tableConnect:table};
    assert.equal((await call('POST','/api/request/dj-b',{...song,venueSet:SB})).status,409);
    assert.equal((await call('POST','/api/request/dj-a',{...song,venueSet:undefined})).status,409);
    const results=await Promise.all([
      call('POST',publicPath,{table,event:'opens'}),
      call('POST','/api/request/dj-a',song),
      call('POST','/api/request/dj-a',{kind:'birthday',birthdayName:'Guest',message:'Happy birthday',venueSet:SA,tableConnect:table}),
      call('POST','/api/request/dj-b',{song:'Legacy song',artist:'Legacy artist'}),
      call('POST','/api/table-request',{song:'Tablet song',artist:'Tablet artist',venueSet:SA},{'x-table-device':ST})
    ]);
    for(const result of results)assert.equal(result.status,200,JSON.stringify(result));
    const dashboard=(await call('GET','/api/venue-connect',undefined,key)).data;
    assert.equal(dashboard.tables[0].opens,1);assert.equal(dashboard.tables[0].songs,1);assert.equal(dashboard.tables[0].birthdays,1);
    assert.equal((await call('GET','/api/requests',undefined,key)).status,401);
    assert.equal((await call('GET','/api/me',undefined,key)).status,401);
    assert.equal((await call('GET','/api/dj/dj-a')).data.dj.tipLinks.wallet,'https://buy.stripe.com/fixtureA');
    assert.equal((await call('GET','/api/dj/dj-b')).data.dj.tipLinks.wallet,'https://buy.stripe.com/fixtureB');
    const persisted=postgres?(await pool.query('SELECT payload FROM requestline_private.app_state WHERE id=1')).rows[0].payload:JSON.parse(await fs.readFile(file,'utf8'));
    assert.equal(persisted.requests.length,4);
    assert.equal(persisted.requests.filter(r=>r.venueConnectTableId===table).length,2);
    assert.equal(persisted.requests.filter(r=>r.tableStationId).length,1);
    assert.equal(persisted.requests.filter(r=>r.djId===DB).length,1);
    await stop();await start();
    const restored=(await call('GET','/api/venue-connect',undefined,key)).data.tables[0];
    assert.equal(restored.id,table);assert.equal(restored.opens,1);assert.equal(restored.songs,1);assert.equal(restored.birthdays,1);
    assert.equal((await call('PATCH','/api/venue-connect',{tableId:table,enabled:false},key)).status,200);
    assert.equal((await call('GET',publicPath+'?table='+table)).status,404);
    assert.equal((await call('POST','/api/request/dj-a',song)).status,409);
    if(process.env.TABLE_CONNECT_BROWSER_TEST==='1'){
      const {chromium,webkit,devices}=require('/tmp/rd-browser/node_modules/playwright');
      const origin='http://127.0.0.1:'+port;
      const second=dashboard.tables[1].id;
      for(const [engine,device] of [[chromium,'Pixel 7'],[webkit,'iPhone 13']]){
        const browser=await engine.launch({headless:true});
        try{
          const context=await browser.newContext({...devices[device],serviceWorkers:'block'});
          await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
          const guest=await context.newPage();
          const errors=[];guest.on('pageerror',e=>errors.push(e.message));
          await guest.goto(origin+'/table-connect?table='+second);
          await guest.waitForFunction(()=>document.querySelector('#tableNumber').textContent==='TABLE 02');
          assert.equal(await guest.locator('#djTitle').textContent(),'DJ A');
          assert.equal(await guest.locator('#djLink').getAttribute('href'),'/?dj=dj-a&set='+SA+'&table='+second);
          assert.ok(await guest.locator('#djLink').isVisible());
          assert.ok(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
          await guest.goto(origin+'/table-connect?table='+table);
          await guest.waitForFunction(()=>document.querySelector('#guestVenue').textContent==='Table unavailable');
          assert.equal(await guest.locator('#djLink').isVisible(),false);
          assert.equal(errors.length,0,errors.join('\n'));
          await context.close();
          const desktop=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
          await desktop.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
          const ownerPage=await desktop.newPage();
          ownerPage.on('pageerror',e=>errors.push(e.message));
          await ownerPage.goto(origin+'/venue-connect');
          await ownerPage.locator('#access').fill(issued.data.key);
          await ownerPage.locator('#login button').click();
          await ownerPage.locator('#dashboard').waitFor({state:'visible'});
          assert.equal(await ownerPage.locator('.tablecard').count(),2);
          assert.equal(await ownerPage.locator('.tablecard img').count(),1);
          await ownerPage.locator('.tablecard img').evaluate(img=>img.decode());
          await ownerPage.evaluate(()=>{window.print=()=>{window.fixturePrinted=true}});
          await ownerPage.locator('#print').click();
          await ownerPage.waitForFunction(()=>window.fixturePrinted===true);
          await ownerPage.emulateMedia({media:'print'});
          assert.equal(await ownerPage.locator('.disabled-table').isVisible(),false);
          assert.equal(await ownerPage.locator('#setup').isVisible(),false);
          assert.equal(await ownerPage.locator('.tablecard img').isVisible(),true);
          if(engine===chromium){
            const pdf=await ownerPage.pdf({format:'Letter',printBackground:true});
            assert.ok(pdf.length>1000);
          }
          await ownerPage.emulateMedia({media:'screen'});
          await ownerPage.locator('#logout').click();
          assert.equal(await ownerPage.locator('#dashboard').isVisible(),false);
          assert.equal(await ownerPage.locator('#access').inputValue(),'');
          assert.equal(errors.length,0,errors.join('\n'));
          await desktop.close();
          console.log('Browser fixture passed: '+device+' guest, dashboard and print CSS');
        }finally{await browser.close();}
      }
    }
  }finally{await stop();if(pool)await pool.end();await fs.rm(dir,{recursive:true,force:true});}
});
