'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),{once}=require('node:events');
test('production preflight rejects placeholder support and unavailable moderation operator before marking release writable',{timeout:45000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rd-prod-readiness-')),file=path.join(dir,'state.json'),revision='a'.repeat(40);
 await fs.writeFile(file,JSON.stringify({defaultOnlineRolloutV1:true,djs:[],requests:[],announcements:[],bookings:[]}));
 let child;
 async function stop(){if(child&&child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}child=null;}
 t.after(async()=>{await stop();await fs.rm(dir,{recursive:true,force:true});});
 async function preflight(overrides){
  const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));let output='';
  // Synthetic provider settings enable configuration checks only. Intercept
  // all outbound fetches: no traffic may reach real enclaves or providers.
  const preload=path.join(dir,'no-network.cjs');
  await fs.writeFile(preload,"global.fetch=async()=>{throw Error('Provider calls prohibited in readiness fixture')};");
  child=spawn(process.execPath,['--require',preload,'server.js'],{cwd:path.resolve(__dirname,'..'),env:{PATH:process.env.PATH,PORT:String(port),DATA_FILE:file,REQUESTDROP_MOBILE_ENABLED:'true',REQUESTDROP_BACKEND_RELEASE_CHANNEL:'production',REQUESTDROP_BACKEND_RELEASE_REVISION:revision,REQUESTDROP_PRODUCTION_RELEASE_APPROVED:'true',REQUESTDROP_NATIVE_SIGNUP_ENABLED:'true',REQUESTDROP_NATIVE_PUSH_ENABLED:'true',REQUESTDROP_EXPO_ACCESS_TOKEN:'fixture-not-real',BREVO_API_KEY:'fixture-no-network',REQUESTLINE_RECOVERY_BREVO_SENDER:'noreply@example.test',REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true',REQUESTDROP_MODERATION_ENABLED:'true',REQUESTDROP_PRIVACY_ENABLED:'true',REQUESTDROP_PRIVACY_CONTACT_EMAIL:'support@synthetic-not-a-real-inbox.co',REQUESTDROP_PRIVACY_PUBLISHER:'Fixture publisher',REQUESTDROP_PRIVACY_EFFECTIVE_DATE:'2026-12-22',ADMIN_KEY:'fixture-only-operator-credential-1234567890',...overrides},stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
  for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(output);try{const r=await fetch('http://127.0.0.1:'+port+'/api/mobile/release-readiness',{signal:AbortSignal.timeout(300)});const data=await r.json();await stop();return {status:r.status,data};}catch{}await new Promise(r=>setTimeout(r,50));}
  await stop();throw Error('Readiness fixture did not respond '+output);
 }
 const missing=await preflight({ADMIN_KEY:''});assert.equal(missing.status,503);assert.equal(missing.data.communitySafety,false);assert.equal(missing.data.writable,false);
 const placeholder=await preflight({REQUESTDROP_PRIVACY_CONTACT_EMAIL:'support@example.test'});assert.equal(placeholder.status,503);assert.equal(placeholder.data.privacy,false);assert.equal(placeholder.data.writable,false);
 const configured=await preflight({});assert.equal(configured.status,200);assert.equal(configured.data.writable,true);assert.equal(configured.data.syntheticOnly,false);assert.equal(configured.data.push,true);assert.equal(configured.data.signup,true);
 assert.ok(!JSON.stringify(configured.data).includes('fixture'));
});
