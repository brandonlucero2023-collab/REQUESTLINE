'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const {once}=require('node:events');
async function localPort(){
  const server=net.createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
test('public DJ and business card edit authorization is bound to the authenticated owner', async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'rd-profile-owner-'));
  const dataFile=path.join(folder,'state.json');
  const djA={id:'1'.repeat(48),name:'DJ A',slug:'dj-one',token:'a'.repeat(48),profile:{bio:'Original one'}};
  const djB={id:'2'.repeat(48),name:'DJ B',slug:'dj-two',token:'b'.repeat(48),profile:{bio:'Original two'}};
  const cardA={slug:'business-one',token:'c'.repeat(48),profile:{name:'Business A',bio:'Original card'}};
  const cardB={slug:'business-two',token:'d'.repeat(48),profile:{name:'Business B'}};
  await fs.writeFile(dataFile,JSON.stringify({djs:[djA,djB],businessCards:[cardA,cardB],requests:[],bookings:[],announcements:[],defaultOnlineRolloutV1:true}));
  const port=await localPort();
  const child=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env:{PATH:process.env.PATH, NODE_PATH:process.env.NODE_PATH||'',PORT:String(port),DATA_FILE:dataFile},stdio:['ignore','pipe','pipe']});
  t.after(async()=>{if(child.exitCode===null){child.kill();await once(child,'exit');}await fs.rm(folder,{recursive:true,force:true});});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Local test server startup timed out')),10000);
    child.stdout.on('data',chunk=>{if(String(chunk).includes('REQUESTDROP running')){clearTimeout(timer);resolve();}});
    child.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exited '+code));});
    child.stderr.on('data',chunk=>{if(String(chunk).includes('Error:')){clearTimeout(timer);reject(new Error(String(chunk)));}});
  });
  async function api(route,token,method='GET',body){
    const res=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:res.status,body:await res.json(),cache:res.headers.get('cache-control')};
  }
  const djRoute='/api/dj/'+djA.slug, publicCard='/api/business-card/card/'+cardA.slug;
  for(const token of [undefined,djB.token,cardA.token,'f'.repeat(48)]){
    const result=await api(djRoute,token);assert.equal(result.status,200);assert.equal(result.body.canEdit,false);assert.equal(result.cache,'no-store');
  }
  assert.equal((await api(djRoute,djA.token)).body.canEdit,true);
  assert.equal((await api('/api/me',undefined,'PATCH',{expectedProfileId:djA.id,profile:{bio:'Guest'}})).status,401);
  assert.equal((await api('/api/me',djB.token,'PATCH',{expectedProfileId:djA.id,profile:{bio:'Hijack'}})).status,403);
  assert.equal((await api('/api/me',djA.token,'PATCH',{expectedProfileId:djA.id,profile:{bio:'Updated'}})).status,200);
  assert.equal((await api(djRoute)).body.dj.profile.bio,'Updated');
  assert.equal((await api('/api/dj/'+djB.slug)).body.dj.profile.bio,'Original two');
  for(const token of [undefined,cardB.token,djA.token,'f'.repeat(48)]){
    const result=await api(publicCard,token);assert.equal(result.status,200);assert.equal(result.body.canEdit,false);assert.equal(result.cache,'no-store');
  }
  assert.equal((await api(publicCard,cardA.token)).body.canEdit,true);
  const route='/api/business-card/me';
  assert.equal((await api(route,undefined,'PATCH',{expectedCardSlug:cardA.slug,name:'Guest'})).status,401);
  assert.equal((await api(route,cardB.token,'PATCH',{expectedCardSlug:cardA.slug,name:'Hijack'})).status,403);
  assert.equal((await api(route,cardA.token,'PATCH',{expectedCardSlug:cardA.slug,name:'Business updated'})).status,200);
  assert.equal((await api(publicCard)).body.card.name,'Business updated');
  assert.equal((await api('/api/business-card/card/'+cardB.slug)).body.card.name,'Business B');
  assert.equal((await api('/api/business-card/logout',cardA.token,'POST',{})).status,200);
  assert.equal((await api(publicCard,cardA.token)).body.canEdit,false);
  assert.equal((await api('/api/me/logout',djA.token,'POST',{})).status,200);
  assert.equal((await api(djRoute,djA.token)).body.canEdit,false);
});
