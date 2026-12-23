'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const revision='a'.repeat(40),origin='https://staging.example.test';
const port=()=>new Promise(resolve=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
async function start(dir){
 const p=await port(),base='http://127.0.0.1:'+p;
 const child=spawn(process.execPath,['scripts/start-mobile-staging.cjs'],{env:{...process.env,PORT:String(p),REQUESTDROP_STAGING:'true',REQUESTDROP_STAGING_PASSWORD:'synthetic-test-password-not-real',REQUESTDROP_STAGING_DIR:dir,REQUESTDROP_STAGING_ORIGIN:origin,REQUESTDROP_STAGING_REVISION:revision,REQUESTDROP_STAGING_NATIVE_PUSH:'false',DATABASE_URL:'postgres://never:never@127.0.0.1:1/never',STRIPE_SECRET_KEY:'sk_live_FAKE_DO_NOT_USE',REQUESTLINE_CONNECT_ENABLED:'true',REQUESTDROP_NATIVE_SIGNUP_ENABLED:'true',REQUESTDROP_NATIVE_PUSH_ENABLED:'true',REQUESTDROP_EXPO_ACCESS_TOKEN:'FAKE_DO_NOT_USE'},stdio:'ignore'});
 try{for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Staging exited early');try{const r=await fetch(base+'/api/mobile/release-readiness');if(r.ok)return {child,base};}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Staging did not become ready');}
 catch(e){child.kill();throw e;}
}
async function stop(child){const exit=once(child,'exit');child.kill('SIGTERM');await exit;}
test('isolated staging strips production credentials, exposes readiness, and persists synthetic fixture',async()=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'rd-staging-test-')),dir=path.join(parent,'state');let child;
 try{
  let run=await start(dir);child=run.child;
  const config=await (await fetch(run.base+'/api/mobile/release-readiness')).json();
  assert.deepEqual(config,{contract:'requestdrop-mobile-v1',channel:'closed-test',revision,syntheticOnly:true,writable:true,accountDeletion:true,communitySafety:true,privacy:true,signup:false,push:false,releaseApproved:false});
  const before=JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')).djs[0].id;
  await stop(child);child=null;
  run=await start(dir);child=run.child;
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')).djs[0].id,before);
  assert.equal((await fetch(run.base+'/privacy')).status,200);
 }finally{if(child)await stop(child);fs.rmSync(parent,{recursive:true,force:true});}
});
