'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {releaseConfig,assertReadiness,CONTRACT}=require('../src/release.cjs');
const {parseLink}=require('../src/api.cjs');
const {manifestConfig,removeDebugReleaseSigning}=require('../release/build-store.cjs');
const revision='a'.repeat(40),origin='https://staging.example.test';
const env={REQUESTDROP_RELEASE_CHANNEL:'closed-test',EXPO_PUBLIC_RELEASE_CHANNEL:'closed-test',EXPO_PUBLIC_MOBILE_WRITE_ENABLED:'true',REQUESTDROP_RELEASE_BUILD_APPROVED:'true',EXPO_PUBLIC_API_ORIGIN:origin,REQUESTDROP_APP_VERSION:'0.2.0',REQUESTDROP_BUILD_NUMBER:'12',REQUESTDROP_RELEASE_REVISION:revision};
test('store config is explicit, beta cannot point to known live or invalid endpoints',()=>{
 assert.equal(releaseConfig({}),null);assert.equal(releaseConfig(env).versionCode,12);
 for(const v of ['https://requestdrop.us','https://www.requestdrop.us','https://requestline-ylof.onrender.com','http://test.example.test','https://localhost','https://placeholder.invalid'])assert.throws(()=>releaseConfig({...env,EXPO_PUBLIC_API_ORIGIN:v}));
 for(const v of [{REQUESTDROP_RELEASE_BUILD_APPROVED:'false'},{REQUESTDROP_QA_BUILD:'true'},{EXPO_PUBLIC_MOBILE_WRITE_ENABLED:'false'},{REQUESTDROP_RELEASE_REVISION:'main'},{REQUESTDROP_BUILD_NUMBER:'0'},{REQUESTDROP_APP_VERSION:'beta'}])assert.throws(()=>releaseConfig({...env,...v}));
 assert.throws(()=>releaseConfig({EXPO_PUBLIC_RELEASE_CHANNEL:'closed-test'}));
});
test('closed release requires isolated writable backend and exact source at export',()=>{
 const ready={contract:CONTRACT,channel:'closed-test',revision,syntheticOnly:true,writable:true,accountDeletion:true,communitySafety:true};
 const options={channel:'closed-test',revision,requireExactRevision:true};
 assert.equal(assertReadiness(ready,options),true);
 for(const change of [{syntheticOnly:false},{writable:false},{communitySafety:false},{accountDeletion:false},{revision:'b'.repeat(40)},{channel:'production'},{contract:'unknown'}])assert.throws(()=>assertReadiness({...ready,...change},options));
 assert.throws(()=>assertReadiness(ready,{...options,push:true}));
});
test('closed-test QR does not open a production DJ profile',()=>{
 assert.deepEqual(parseLink(origin+'/q/staging-dj',origin),{type:'DJ',slug:'staging-dj'});
 assert.equal(parseLink('https://requestdrop.us/q/staging-dj',origin),null);
});
test('store manifest requires explicit approval and owner fingerprints; generated signing is unsigned',()=>{
 const m={channel:'closed-test',origin,version:'0.2.0',buildNumber:12,revision,approval:'BUILD CLOSED TEST ONLY',androidUploadCertSha256:'a'.repeat(64)};
 assert.equal(manifestConfig(m,'android').config.origin,origin);
 assert.throws(()=>manifestConfig({...m,approval:'yes'},'android'));
 assert.throws(()=>manifestConfig({...m,channel:'production'},'android'));
 assert.throws(()=>manifestConfig({...m,androidUploadCertSha256:'debug'},'android'));
 assert.throws(()=>manifestConfig(m,'ios'));
 assert.equal(removeDebugReleaseSigning('debug { signingConfig signingConfigs.debug } release { signingConfig signingConfigs.debug }'),'debug { signingConfig signingConfigs.debug } release { signingConfig null }');
 assert.throws(()=>removeDebugReleaseSigning('release {}'));
});
const appConfig=require('../app.config.js');
test('QA identifiers are distinct from distribution identifiers and build refuses writable QA',()=>{
 const previous={...process.env};
 try{
  process.env.REQUESTDROP_QA_BUILD='true';process.env.EXPO_PUBLIC_MOBILE_WRITE_ENABLED='false';
  const qa=appConfig();assert.equal(qa.ios.bundleIdentifier,'us.requestdrop.app.qa');assert.equal(qa.android.package,'us.requestdrop.app.qa');assert.equal(qa.scheme,'requestdrop-qa');
  process.env.EXPO_PUBLIC_MOBILE_WRITE_ENABLED='true';assert.throws(appConfig,/read-only/);
  delete process.env.REQUESTDROP_QA_BUILD;const store=appConfig();assert.equal(store.ios.bundleIdentifier,'us.requestdrop.app');assert.equal(store.android.package,'us.requestdrop.app');
 }finally{for(const k of ['REQUESTDROP_QA_BUILD','EXPO_PUBLIC_MOBILE_WRITE_ENABLED']){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}}
});
test('closed-test app config preserves the store identifier and explicit release version',()=>{
 const previous={...process.env};
 try{Object.assign(process.env,env);const app=require('../app.config.js')();assert.equal(app.name,'REQUESTDROP Beta');assert.equal(app.android.package,'us.requestdrop.app');assert.equal(app.android.versionCode,12);assert.equal(app.ios.buildNumber,'12');assert.equal(app.version,'0.2.0');}
 finally{for(const key of Object.keys(env)){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
});
