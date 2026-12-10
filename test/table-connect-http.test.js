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
test('HTTP smoke: real table flow, legacy requests, tablet station, concurrent writes and restart', {timeout:30000},async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rd-table-test-'));
  const file=path.join(dir,'data.json');
  const now=Date.now();
  await fs.writeFile(file,JSON.stringify({defaultOnlineRolloutV1:true,venues:[{id:A,name:'Test Venue A',address:'100 Test Street, CA'},{id:B,name:'Test Venue B',address:'200 Test Street, CA'}],djs:[{id:DA,name:'DJ A',slug:'dj-a',token:id('2'),requestsOpen:true},{id:DB,name:'DJ B',slug:'dj-b',token:id('3'),requestsOpen:true}],requests:[],bookings:[],announcements:[],venueSets:[{id:SA,venueId:A,djId:DA,start:now-10000,end:now+600000},{id:SB,venueId:B,djId:DB,start:now-10000,end:now+600000}],tableStations:[{id:ST,venueId:A,label:'Tablet 1',enabled:true}]}));
  const port=await freePort();
  let child;
  async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}child=null;}
  async function start(){
    let output='';
    child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:file,ADMIN_KEY:'fixture-admin'},stdio:['ignore','pipe','pipe']});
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
    const persisted=JSON.parse(await fs.readFile(file,'utf8'));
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
  }finally{await stop();await fs.rm(dir,{recursive:true,force:true});}
});
