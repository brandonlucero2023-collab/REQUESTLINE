'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),{once}=require('node:events');
test('native signup/recovery HTTP: provider simulation, existing web login, duplicate protection and revocation',{timeout:30000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rd-native-signup-')),file=path.join(dir,'state.json'),log=path.join(dir,'mail.jsonl'),preload=path.join(dir,'mock.cjs');
 const user='native@example.test',password='Only-synthetic-password!',newPassword='Only-synthetic-new-password!';
 await fs.writeFile(file,JSON.stringify({defaultOnlineRolloutV1:true,djs:[],businessCards:[{slug:'existing-card',loginEmail:'business@example.test'}],requests:[],announcements:[],bookings:[]}));await fs.writeFile(log,'');
 await fs.writeFile(preload,`const fs=require('node:fs');global.fetch=async(url,options)=>{if(String(url)!=='https://api.brevo.com/v3/smtp/email'||options.headers['api-key']!=='fixture-only-key')throw Error('External network prohibited');fs.appendFileSync(${JSON.stringify(log)},JSON.stringify(JSON.parse(options.body))+'\\n');return Response.json({messageId:'fixture'});};`);
 const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));
 const origin='http://127.0.0.1:'+port;let child;
 async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}child=null;}
 t.after(async()=>{await stop();await fs.rm(dir,{recursive:true,force:true});});
 async function start(enabled){let output='';child=spawn(process.execPath,['--require',preload,'server.js'],{cwd:path.resolve(__dirname,'..'),env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:file,REQUESTDROP_MOBILE_ENABLED:'true',REQUESTDROP_NATIVE_SIGNUP_ENABLED:String(enabled),REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true',BREVO_API_KEY:'fixture-only-key',REQUESTLINE_RECOVERY_BREVO_SENDER:'fixture@example.test'},stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(output);try{if((await fetch(origin+'/api/mobile/registration',{signal:AbortSignal.timeout(300)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,50));}throw Error('Startup failed: '+output);}
 async function api(p,body,token){const r=await fetch(origin+p,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(5000)});return {status:r.status,data:await r.json()};}
 async function mail(){return (await fs.readFile(log,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);}
 async function codeAfter(count){for(let i=0;i<100;i++){const sent=await mail();if(sent.length>count)return sent.at(-1).textContent.match(/\b\d{8}\b/)[0];await new Promise(r=>setTimeout(r,30));}throw Error('No simulated email');}
 await start(false);assert.equal((await api('/api/mobile/registration')).data.available,false);assert.equal((await api('/api/mobile/signup/start',{email:user})).status,503);assert.equal((await mail()).length,0);await stop();await start(true);
 assert.equal((await api('/api/mobile/registration')).data.available,true);
 const startResult=await api('/api/mobile/signup/start',{email:'business@example.test'});assert.equal(startResult.status,200);assert.equal((await mail()).length,0);
 assert.equal((await api('/api/mobile/signup/start',{email:user})).data.message,startResult.data.message);
 const code=await codeAfter(0);assert.equal((await mail())[0].to[0].email,user);
 const payload={email:user,code,name:'Native DJ',slug:'native-dj',password};
 assert.equal((await api('/api/mobile/signup/finish',{...payload,code:'00000000'})).status,400);
 assert.equal((await api('/api/mobile/signup/finish',{...payload,slug:'existing-card'})).status,409);
 const done=await api('/api/mobile/signup/finish',payload);assert.equal(done.status,201);assert.equal(done.data.dj.slug,payload.slug);
 const token=done.data.token;assert.equal((await api('/api/mobile/me',undefined,token)).status,200);assert.equal((await api('/api/mobile/signup/finish',payload)).status,400);
 let state=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(state.djs.length,1);assert.equal(state.djs[0].recoveryContacts.email,user);assert.equal(state.djs[0].token,undefined);assert.ok(!JSON.stringify(state).includes(token));assert.ok(!JSON.stringify(state).includes(password));
 assert.equal((await api('/api/signup',{name:'duplicate',slug:'duplicate',email:user,password})).status,409);
 const web=await api('/api/login',{identifier:user,password});assert.equal(web.status,200);assert.notEqual(web.data.token,token);
 assert.equal((await api('/api/recovery/setup',undefined,token)).data.contacts.email,'n•••@example.test');
 assert.equal((await api('/api/recovery/setup',{channel:'email',contact:'business@example.test',password},token)).status,200);
 const conflictCode=await codeAfter(1);assert.equal((await api('/api/recovery/verify-contact',{code:conflictCode},token)).status,409);
 assert.equal((await api('/api/recovery/start',{channel:'email',identifier:user})).status,200);const reset=await codeAfter(2);
 assert.equal((await api('/api/recovery/finish',{channel:'email',identifier:user,code:'00000000',password:newPassword})).status,400);
 assert.equal((await api('/api/recovery/finish',{channel:'email',identifier:user,code:reset,password:newPassword})).status,200);
 assert.equal((await api('/api/mobile/me',undefined,token)).status,401);assert.equal((await api('/api/me',undefined,web.data.token)).status,401);
 assert.equal((await api('/api/mobile/login',{identifier:user,password})).status,401);
 const logged=await api('/api/mobile/login',{identifier:user,password:newPassword});assert.equal(logged.status,200);
 const removed=await api('/api/mobile/account-deletion',{expectedAccountId:logged.data.dj.id,password:newPassword,confirmation:'DELETE',reference:'a'.repeat(48)},logged.data.token);assert.equal(removed.status,200);assert.equal(removed.data.request.status,'completed');
 assert.equal((await api('/api/mobile/me',undefined,logged.data.token)).status,401);
 state=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(state.djs.length,0);assert.equal(state.businessCards.length,1);
});
