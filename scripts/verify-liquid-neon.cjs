'use strict';
// Review-only browser verification. A temporary local state file is the only
// data source; no production credentials, payments, or external requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const net=require('node:net');
const os=require('node:os');
const path=require('node:path');

(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'rd-neon-'));
  const dataFile=path.join(temp,'state.json');
  const dj={id:'1'.repeat(48),token:'a'.repeat(48),slug:'demo-dj',name:'DJ DEMO',accountType:'dj',requestsOpen:true,djStatus:'online',dashboardTourPending:false,profile:{city:'Los Angeles',headline:'Open format DJ',bio:'Example profile for visual verification.'}};
  const venue={id:'2'.repeat(48),name:'Demo Venue',address:'Demo City, CA',category:'Bar'};
  const now=Date.now();
  await fs.writeFile(dataFile,JSON.stringify({djs:[dj],requests:[],bookings:[],announcements:[],businessCards:[],venues:[venue],venueRoster:[{djId:dj.id,venueId:venue.id}],venueSets:[{id:'3'.repeat(48),djId:dj.id,venueId:venue.id,start:now-60000,end:now+3600000}],defaultOnlineRolloutV1:true}));
  const portServer=net.createServer();
  portServer.listen(0,'127.0.0.1');await once(portServer,'listening');
  const port=portServer.address().port;await new Promise(resolve=>portServer.close(resolve));
  const base='http://127.0.0.1:'+port;
  const server=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:dataFile},stdio:['ignore','pipe','pipe']});
  let browser;
  try{
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('Local server did not start')),15000);
      server.stdout.on('data',data=>{if(String(data).includes('REQUESTDROP running')){clearTimeout(timeout);resolve();}});
      server.once('exit',code=>{clearTimeout(timeout);reject(new Error('Local server exited '+code));});
      server.stderr.on('data',data=>{console.error(String(data));});
    });
    const css=await fetch(base+'/liquid-neon.css?v=liquid-neon-v1');
    assert.equal(css.status,200);assert.match(css.headers.get('content-type'),/text\/css/);
    browser=await chromium.launch({headless:true});
    const pages=[['home','/'],['sign-in','/?view=dj'],['profile','/?dj=demo-dj'],['dashboard','/?view=dj'],['venues','/venues'],['plans','/plans'],['business','/business-card'],['table','/table'],['companion','/companion.html'],['admin','/admin.html']];
    for(const width of [390,1440]){
      for(const [name,route] of pages){
        const context=await browser.newContext({viewport:{width,height:width===390?844:1000},reducedMotion:'reduce'});
        try {
          await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
          const page=await context.newPage();
          if(name==='dashboard')await page.addInitScript(token=>localStorage.setItem('rl_token',token),dj.token);
          await page.goto(base+route,{waitUntil:'domcontentloaded'});
          if(name==='dashboard'){
            await page.locator('#dashboard').waitFor({state:'visible'});
            await page.waitForFunction(()=>document.querySelector('#djVenueCheckIn')?.dataset.state==='live');
          }
          if(name==='profile'){
            await page.waitForFunction(()=>document.querySelector('#guestTitle')?.textContent==='DJ DEMO');
            await page.locator('#songChoice').click();
            assert.equal(await page.locator('#songChoice').getAttribute('aria-expanded'),'true');
            await page.locator('#birthdayChoice').click();
            assert.equal(await page.locator('#birthdayChoice').getAttribute('aria-expanded'),'true');
            await page.locator('#birthdayChoice').click();
            await page.waitForFunction(()=>document.querySelector('#guestQrImage')?.naturalWidth>0);
          }
          if(name==='home'){
            await page.locator('#openHomeMenu').click();
            assert.equal(await page.locator('#homeMenu').evaluate(e=>e.open),true);
            await page.keyboard.press('Escape');
          }
          const info=await page.evaluate(()=>({
            theme:document.documentElement.dataset.theme,
            sheet:[...document.styleSheets].some(sheet=>sheet.href?.includes('/liquid-neon.css')&&sheet.cssRules.length>30),
            bodyBackground:getComputedStyle(document.body).backgroundImage,
            live:getComputedStyle(document.documentElement).getPropertyValue('--ln-lime').trim(),
            width:document.documentElement.scrollWidth,
            viewport:innerWidth,
            overflow:[...document.querySelectorAll("body *")].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>innerWidth+1;}).slice(0,10).map(e=>({tag:e.tagName,id:e.id,classes:typeof e.className==="string"?e.className:"",right:Math.round(e.getBoundingClientRect().right)}))
          }));
          assert.equal(info.theme,'liquid-neon',name);
          assert.ok(info.sheet,name+' theme missing');
          assert.ok(info.bodyBackground.includes('radial-gradient'),name+' theme background missing');
          assert.equal(info.live,'#98ff48',name+' green token missing');
          assert.ok(info.width<=info.viewport+1,name+' horizontal overflow '+JSON.stringify(info));
          console.log('PASS '+width+'px: '+name);
        }finally{await context.close();}
      }
    }
  }finally{
    if(browser)await browser.close();
    if(server.exitCode===null){server.kill();await once(server,'exit');}
    await fs.rm(temp,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
