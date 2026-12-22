'use strict';
// This staging entrypoint cannot connect to production DB, Stripe, SMS or email.
// It only passes an explicit allowlist of environment variables to the backend.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {makePasswordHash}=require('../account-recovery');
if(process.env.REQUESTDROP_STAGING!=='true')throw Error('Staging must be explicitly enabled.');
const password=process.env.REQUESTDROP_STAGING_PASSWORD;
if(!password||password.length<16||password.length>128)throw Error('Provide a unique synthetic staging password of 16–128 characters via secure configuration.');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rd-native-staging-'));
const salt=crypto.randomBytes(24).toString('hex');
const state={defaultOnlineRolloutV1:true,djs:[{id:crypto.randomBytes(24).toString('hex'),slug:'staging-dj',name:'Staging DJ (test)',salt,passwordHash:makePasswordHash(salt,password),loginEmail:'staging-dj@example.test',accountType:'dj',requestsOpen:true,djStatus:'online',profile:{headline:'Synthetic QA profile'}}],requests:[],bookings:[],announcements:[],businessCards:[]};
const dataFile=path.join(dir,'state.json');fs.writeFileSync(dataFile,JSON.stringify(state),{mode:0o600});
const env={PATH:process.env.PATH,HOME:process.env.HOME,PORT:process.env.PORT||'3000',DATA_FILE:dataFile,REQUESTDROP_MOBILE_ENABLED:'true',REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true'};
// Only enable the separate native push test project when explicitly configured.
if(process.env.REQUESTDROP_STAGING_NATIVE_PUSH==='true'&&process.env.REQUESTDROP_STAGING_EXPO_ACCESS_TOKEN){
 env.REQUESTDROP_NATIVE_PUSH_ENABLED='true';env.REQUESTDROP_EXPO_ACCESS_TOKEN=process.env.REQUESTDROP_STAGING_EXPO_ACCESS_TOKEN;
}
const child=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env,stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('error',()=>{fs.rmSync(dir,{recursive:true,force:true});process.exit(1)});
child.on('exit',code=>{fs.rmSync(dir,{recursive:true,force:true});process.exit(code??0)});
