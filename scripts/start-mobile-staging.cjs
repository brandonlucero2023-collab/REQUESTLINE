'use strict';
// No inherited production DB, Stripe, SMS or email credentials.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {makePasswordHash}=require('../account-recovery');
const {validateChannel,SHA}=require('../mobile/src/release.cjs');
const e=process.env;
if(e.REQUESTDROP_STAGING!=='true')throw Error('Staging must be explicitly enabled.');
const password=e.REQUESTDROP_STAGING_PASSWORD;
if(!password||password.length<16||password.length>128)throw Error('Provide a unique synthetic staging password of 16–128 characters via secure configuration.');
const origin=e.REQUESTDROP_STAGING_ORIGIN?validateChannel('closed-test',e.REQUESTDROP_STAGING_ORIGIN):'';
const revision=e.REQUESTDROP_STAGING_REVISION||'';
if(origin&&!SHA.test(revision))throw Error('Set the exact reviewed staging source revision.');
const persistent=Boolean(e.REQUESTDROP_STAGING_DIR);
let dir;
if(persistent){
 if(!path.isAbsolute(e.REQUESTDROP_STAGING_DIR))throw Error('Use an absolute dedicated staging data directory.');
 dir=path.resolve(e.REQUESTDROP_STAGING_DIR);
 const repo=fs.realpathSync(path.join(__dirname,'..'));
 if(dir===repo||dir.startsWith(repo+path.sep)||dir===path.parse(dir).root)throw Error('Staging data must be outside the checkout.');
 if(!fs.existsSync(dir)){fs.mkdirSync(dir,{mode:0o700});fs.writeFileSync(path.join(dir,'.requestdrop-synthetic-v1'),'closed-test\n',{mode:0o600,flag:'wx'});}
 if(fs.realpathSync(dir)!==dir||!fs.statSync(dir).isDirectory()||(fs.statSync(dir).mode&0o077)!==0)throw Error('Use a private, non-symlink staging directory (0700).');
 const marker=path.join(dir,'.requestdrop-synthetic-v1');
 if(!fs.existsSync(marker)||!fs.lstatSync(marker).isFile()||fs.readFileSync(marker,'utf8')!=='closed-test\n')throw Error('Refusing to reuse unmarked data.');
 for(const name of fs.readdirSync(dir)){if(!['.requestdrop-synthetic-v1','state.json','state.json.tmp','state.json.dj-qr-counts.json','state.json.phone-push.json','state.json.dj-qr-counts.json.tmp','state.json.phone-push.json.tmp'].includes(name)||!fs.lstatSync(path.join(dir,name)).isFile())throw Error('Unexpected staging data; refusing to reuse.');}
}else dir=fs.mkdtempSync(path.join(os.tmpdir(),'rd-native-staging-'));
const dataFile=path.join(dir,'state.json');
if(!fs.existsSync(dataFile)){
 const salt=crypto.randomBytes(24).toString('hex');
 const state={defaultOnlineRolloutV1:true,djs:[{id:crypto.randomBytes(24).toString('hex'),slug:'staging-dj',name:'Staging DJ (test)',salt,passwordHash:makePasswordHash(salt,password),loginEmail:'staging-dj@example.test',accountType:'dj',requestsOpen:true,djStatus:'online',profile:{headline:'Synthetic QA profile'}}],requests:[],bookings:[],announcements:[],businessCards:[]};
 fs.writeFileSync(dataFile,JSON.stringify(state),{mode:0o600,flag:'wx'});
}
const env={PATH:e.PATH,HOME:e.HOME,PORT:e.PORT||'3000',DATA_FILE:dataFile,REQUESTDROP_MOBILE_ENABLED:'true',REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true',REQUESTDROP_STAGING_ONLY:'true',REQUESTDROP_BACKEND_RELEASE_CHANNEL:'closed-test',REQUESTDROP_BACKEND_RELEASE_REVISION:revision,REQUESTDROP_STAGING_ORIGIN:origin,REQUESTDROP_MODERATION_ENABLED:'true',REQUESTDROP_PRIVACY_ENABLED:'true',REQUESTDROP_PRIVACY_CONTACT_EMAIL:'support@example.test',REQUESTDROP_PRIVACY_PUBLISHER:'REQUESTDROP (closed test)',REQUESTDROP_PRIVACY_EFFECTIVE_DATE:'2026-12-22'};
if(e.REQUESTDROP_STAGING_ADMIN_KEY?.length>=16)env.ADMIN_KEY=e.REQUESTDROP_STAGING_ADMIN_KEY;
if(e.REQUESTDROP_STAGING_NATIVE_PUSH==='true'&&e.REQUESTDROP_STAGING_EXPO_ACCESS_TOKEN){
 env.REQUESTDROP_NATIVE_PUSH_ENABLED='true';env.REQUESTDROP_EXPO_ACCESS_TOKEN=e.REQUESTDROP_STAGING_EXPO_ACCESS_TOKEN;
}
const child=spawn(process.execPath,[path.join(__dirname,'../server.js')],{env,stdio:'inherit'});
const cleanup=()=>{if(!persistent)fs.rmSync(dir,{recursive:true,force:true});};
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('error',()=>{cleanup();process.exit(1)});
child.on('exit',code=>{cleanup();process.exit(code??0)});
