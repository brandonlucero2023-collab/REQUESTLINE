'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const config=require('../app.config.js');
test('QA identifiers are distinct from distribution identifiers and build refuses writable QA',()=>{
 const previous={...process.env};
 try{
  process.env.REQUESTDROP_QA_BUILD='true';process.env.EXPO_PUBLIC_MOBILE_WRITE_ENABLED='false';
  const qa=config();assert.equal(qa.ios.bundleIdentifier,'us.requestdrop.app.qa');assert.equal(qa.android.package,'us.requestdrop.app.qa');assert.equal(qa.scheme,'requestdrop-qa');
  process.env.EXPO_PUBLIC_MOBILE_WRITE_ENABLED='true';assert.throws(config,/read-only/);
  delete process.env.REQUESTDROP_QA_BUILD;const store=config();assert.equal(store.ios.bundleIdentifier,'us.requestdrop.app');assert.equal(store.android.package,'us.requestdrop.app');
 }finally{for(const k of ['REQUESTDROP_QA_BUILD','EXPO_PUBLIC_MOBILE_WRITE_ENABLED']){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}}
});
