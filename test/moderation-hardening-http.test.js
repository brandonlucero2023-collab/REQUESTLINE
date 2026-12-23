'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{randomUUID}=require('node:crypto'),{makePasswordHash}=require('../account-recovery');
const id=c=>c.repeat(48);
test('moderated posting rejects JSON type coercion, screens companion metadata and throttles fresh requests without penalizing retries',{timeout:45000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rd-moderation-hardening-')),file=path.join(dir,'state.json');
 const password='Only-fixture-password!',salt=id('c'),dj={id:id('a'),slug:'fixture-dj',name:'Fixture DJ',token:id('1'),bridgeKey:id('b'),salt,passwordHash:makePasswordHash(salt,password),loginEmail:'dj@example.test',requestsOpen:true};
 await fs.writeFile(file,JSON.stringify({defaultOnlineRolloutV1:true,djs:[dj],requests:[],announcements:[],bookings:[]}));
 const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));
 const origin='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:file,REQUESTDROP_MOBILE_ENABLED:'true',REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true',REQUESTDROP_MODERATION_ENABLED:'true',REQUESTDROP_PRIVACY_ENABLED:'true',REQUESTDROP_PRIVACY_CONTACT_EMAIL:'support@example.test',REQUESTDROP_PRIVACY_PUBLISHER:'REQUESTDROP',REQUESTDROP_PRIVACY_EFFECTIVE_DATE:'2026-12-22'},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}await fs.rm(dir,{recursive:true,force:true});});
 async function api(p,{method='GET',body,token,bridgeKey}={}){const r=await fetch(origin+p,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(bridgeKey?{'x-bridge-key':bridgeKey}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(5000)});return {status:r.status,data:await r.json()};}
 let config;for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(output);try{config=await api('/api/moderation/config');if(config.status===200)break;}catch{}await new Promise(r=>setTimeout(r,50));}
 assert.equal(config?.data.available,true,output);
 const termsVersion=config.data.version,guestKey=randomUUID(),request={song:'Fixture song',artist:'Fixture artist',message:'Hello',guestKey,termsVersion,clientRequestId:randomUUID()};
 const post=(path,body,extra={})=>api(path,{method:'POST',body,...extra});
 const requestPath='/api/request/'+dj.slug;
 // Formerly arrays were ignored by the safety filter and coerced to a string for storage.
 for(const body of [{...request,message:['I will kill you']},{...request,song:['I will kill you']},{...request,guest:{name:'not a string'}},{...request,artist:1}])assert.equal((await post(requestPath,body)).status,400);
 const login=await post('/api/mobile/login',{identifier:dj.loginEmail,password});assert.equal(login.status,200);
 const token=login.data.token;
 for(const body of [{name:['I will kill you'],termsVersion},{profile:{bio:['I will kill you']},termsVersion}])assert.equal((await api('/api/me',{method:'PATCH',token,body})).status,400);
 assert.equal((await post('/api/signup',{slug:'bad-fixture',name:['I will kill you'],password,termsVersion})).status,400);
 assert.equal((await post('/api/bridge/now-playing',{song:'Valid title',artist:'Valid artist',heartbeat:true},{bridgeKey:dj.bridgeKey})).status,200);
 assert.equal((await post('/api/bridge/now-playing',{song:['I will kill you'],artist:'Valid artist'},{bridgeKey:dj.bridgeKey})).status,400);
 assert.equal((await post('/api/bridge/now-playing',{song:'I will kill you',artist:'Valid artist'},{bridgeKey:dj.bridgeKey})).status,400);
 assert.equal((await api('/api/dj/'+dj.slug)).data.dj.nowPlaying.song,'Valid title');
 const first=await post(requestPath,request);assert.equal(first.status,200);
 // Duplicate transport retries never consume request quota; valid requests from
 // other guests remain available even with shared venue internet.
 for(let i=0;i<20;i++)assert.equal((await post(requestPath,request)).data.id,first.data.id);
 for(let i=1;i<12;i++)assert.equal((await post(requestPath,{...request,song:'Track '+i,clientRequestId:randomUUID()})).status,200);
 assert.equal((await post(requestPath,{...request,song:'Spam',clientRequestId:randomUUID()})).status,429);
 assert.equal((await post(requestPath,request)).data.id,first.data.id);
 assert.equal((await post(requestPath,{...request,guestKey:randomUUID(),clientRequestId:randomUUID()})).status,200);
 const state=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(state.requests.length,13);assert.equal(state.djs.length,1);assert.equal(state.djs[0].name,'Fixture DJ');assert.ok(!JSON.stringify(state).includes(guestKey));
});
