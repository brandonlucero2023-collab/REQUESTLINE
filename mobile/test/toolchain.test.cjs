'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
test('scoped patched Expo fingerprint minimatch remains compatible',()=>{
 const requireScoped=createRequire(require.resolve('@expo/fingerprint/package.json'));
 const {minimatch}=requireScoped('minimatch');
 assert.equal(minimatch('ios/RequestDrop/Info.plist','**/*.plist'),true);
 assert.equal(minimatch('android/build.gradle','**/*.plist'),false);
 assert.equal(requireScoped('minimatch/package.json').version,'11.0.22');
});
test('scoped patched plist retains native Xcode serialization API',()=>{
 const requireScoped=createRequire(require.resolve('simple-plist'));
 const plist=requireScoped('plist');
 const config={CFBundleName:'RequestDrop',LSRequiresIPhoneOS:true,UIBackgroundModes:['remote-notification']};
 assert.deepEqual(plist.parse(plist.build(config)),config);
 assert.equal(require('../package-lock.json').packages['node_modules/plist'].version,'5.0.1');
 const simple=require('simple-plist');
 assert.equal(typeof simple.readFileSync,'function');
});
