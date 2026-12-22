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
  await fs.writeFile(dataFile,JSON.stringify({djs:[djA,djB],businessCards:[cardA,cardB],requests:[{id:"e".repeat(48),djId:djA.id,kind:"song",song:"Test",artist:"Artist",status:"pending",created:Date.now()}],bookings:[],announcements:[],defaultOnlineRolloutV1:true}));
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
  const payments=await api('/api/me',djA.token,'PATCH',{expectedProfileId:djA.id,tipLinks:{venmo:'https://venmo.com/u/test',cashapp:'https://cash.app/$test'}});
  assert.equal(payments.status,200);
  assert.equal(payments.body.manualTipLinks.venmo,'https://venmo.com/u/test');
  assert.equal(payments.body.manualTipLinks.cashapp,'https://cash.app/$test');
  assert.equal((await api('/api/me',djA.token)).body.manualTipLinks.venmo,payments.body.manualTipLinks.venmo);
  const invalidPayment=await api('/api/me',djA.token,'PATCH',{expectedProfileId:djA.id,tipLinks:{venmo:'invalid'}});
  assert.equal(invalidPayment.status,400);
  assert.equal((await api('/api/me',djA.token)).body.manualTipLinks.venmo,payments.body.manualTipLinks.venmo);
  const zelle='/api/me/zelle', recipient='payment@example.com', recipientName='Test Recipient';
  assert.equal((await api(zelle,undefined,'PATCH',{recipient,expectedProfileId:djA.id})).status,401);
  assert.equal((await api(zelle,djB.token,'PATCH',{recipient,expectedProfileId:djA.id})).status,403);
  assert.equal((await api(zelle,djA.token,'PATCH',{recipient:'not valid',expectedProfileId:djA.id})).status,400);
  assert.equal((await api(zelle,djA.token,'PATCH',{recipient,expectedProfileId:djA.id})).status,400);
  assert.equal((await api(zelle,djA.token,'PATCH',{recipient,recipientName,expectedProfileId:djA.id})).status,200);
  assert.equal((await api(djRoute)).body.dj.zelleRecipient,recipient);
  assert.equal((await api(djRoute)).body.dj.zelleRecipientName,recipientName);
  assert.equal((await api('/api/dj/'+djB.slug)).body.dj.zelleRecipientName,'');
  const id='e'.repeat(48), reply='/api/requests/'+id+'/quick-reply', receipt='/api/request-status/'+id;
  for(let i=0;i<2;i++){
    assert.equal((await api(reply,djA.token,'PATCH',{reply:'great-pick'})).status,200);
    assert.equal((await api(receipt,undefined,'PATCH',{reaction:'🔥'})).status,200);
  }
  assert.deepEqual((await api(receipt)).body.djReplyEvents.map(e=>e.id),[1,2]);
  const tip={id:'12345678-1234-1234-1234-123456789012',cents:500,paymentMethod:'zelle',created:Date.now()-1000,requestId:id};
  assert.equal((await api('/api/me/manual-tips',djB.token,'POST',tip)).status,404);
  assert.equal((await api('/api/me/manual-tips',djA.token,'POST',tip)).status,201);
  assert.equal((await api('/api/me/manual-tips',djA.token,'POST',tip)).status,200);
  const activity=(await api('/api/me?dashboard=1',djA.token)).body.activity;
  assert.deepEqual(activity.requests[0].guestReactionEvents.map(e=>e.id),[1,2]);
  assert.equal(activity.requests[0].recordedTipCents,500);
  assert.equal(activity.requests[0].tipCents,0);
  assert.equal(activity.tipSummary.totalCents,500);
  assert.equal((await api(zelle,djA.token,'PATCH',{recipient:'',expectedProfileId:djA.id})).status,200);
  assert.equal((await api(djRoute)).body.dj.zelleRecipient,'');
  assert.equal((await api(djRoute)).body.dj.zelleRecipientName,'');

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
  const photo='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAADAAMDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwChRRRX2R9Gf//Z', replacement='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAADAAMDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDkqKKK+tPDP//Z';
  const photoRoute='/api/business-card/me/photo';
  const input={expectedCardSlug:cardA.slug,photo};
  assert.equal((await api(photoRoute,undefined,'PATCH',input)).status,401);
  assert.equal((await api(photoRoute,cardB.token,'PATCH',input)).status,403);
  assert.equal((await api(photoRoute,djA.token,'PATCH',input)).status,401);
  assert.equal((await api(photoRoute,cardA.token,'PATCH',{...input,photo:'not-an-image'})).status,400);
  const uploaded=await api(photoRoute,cardA.token,'PATCH',input);
  assert.equal(uploaded.status,200);
  assert.match(uploaded.body.card.photoUrl,/^\/api\/business-card\/photo\/business-one\/[a-f0-9]{24}\.jpg$/);
  assert.equal(uploaded.body.card.photo,undefined);
  const firstUrl=uploaded.body.card.photoUrl;
  const publicPhoto=await fetch('http://127.0.0.1:'+port+firstUrl);
  assert.equal(publicPhoto.status,200);
  assert.equal(publicPhoto.headers.get('content-type'),'image/jpeg');
  assert.deepEqual(Buffer.from(await publicPhoto.arrayBuffer()),Buffer.from(photo,'base64'));
  assert.equal((await api(publicCard)).body.card.photoUrl,firstUrl);
  assert.equal((await api('/api/business-card/card/'+cardB.slug)).body.card.photoUrl,undefined);
  assert.equal((await api(route,cardA.token,'PATCH',{expectedCardSlug:cardA.slug,name:'New name'})).body.card.photoUrl,firstUrl);
  const replaced=await api(photoRoute,cardA.token,'PATCH',{...input,photo:replacement});
  assert.notEqual(replaced.body.card.photoUrl,firstUrl);
  assert.equal((await api(firstUrl)).status,404);
  assert.equal((await api(photoRoute,cardA.token,'PATCH',{...input,photo:null})).body.card.photoUrl,undefined);
  assert.equal((await api(replaced.body.card.photoUrl)).status,404);
  const djPhoto=await api('/api/me',djA.token,'PATCH',{expectedProfileId:djA.id,photo});
  assert.equal(djPhoto.status,200);
  assert.match(djPhoto.body.dj.photoUrl,/^\/profile-photo\/dj-one\//);
  assert.equal((await api('/api/me',djB.token,'PATCH',{expectedProfileId:djA.id,photo})).status,403);
  assert.equal((await api('/api/business-card/logout',cardA.token,'POST',{})).status,200);
  assert.equal((await api(publicCard,cardA.token)).body.canEdit,false);
  assert.equal((await api(photoRoute,cardA.token,'PATCH',input)).status,401);
  assert.equal((await api('/api/me/logout',djA.token,'POST',{})).status,200);
  assert.equal((await api(djRoute,djA.token)).body.canEdit,false);
});
