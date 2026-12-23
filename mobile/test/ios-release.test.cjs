'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const plist=require('plist');
const {manifestConfig,validateAppleProfile,assertAppleIdentity,validateAppleEntitlements,scopeAppleSigning,appleExportOptions}=require('../release/build-store.cjs');
const cert=Buffer.from('synthetic certificate fixture, not a real key');
const sha=crypto.createHash('sha1').update(cert).digest('hex').toUpperCase();
const team='ABCD123456',uuid='12345678-1234-1234-1234-123456789abc';
const app='us.requestdrop.app';
const manifest={channel:'closed-test',approval:'BUILD CLOSED TEST ONLY',origin:'https://staging.example.test',revision:'a'.repeat(40),version:'1.0.0',buildNumber:'1',appleTeamId:team,appleDistributionCertSha1:sha,appleProfile:'REQUESTDROP App Store',projectId:'12345678-1234-1234-1234-123456789abc'};
const ent={'application-identifier':team+'.'+app,'com.apple.developer.team-identifier':team,'get-task-allow':false,'aps-environment':'production'};
function profile(){return {UUID:uuid,Name:manifest.appleProfile,ExpirationDate:new Date('2030-01-01T00:00:00Z'),TeamIdentifier:[team],Entitlements:{...ent},DeveloperCertificates:[cert]};}
const now=Date.parse('2026-12-22T00:00:00Z');

test('owner-approved Apple production artifact uses canonical production and provider-ready metadata; Android remains gated',()=>{
 const production={...manifest,channel:'production',approval:'BUILD APPLE PRODUCTION ARTIFACT ONLY',origin:'https://requestdrop.us'};
 assert.equal(manifestConfig(production,'ios').config.channel,'production');
 for(const v of [{approval:'BUILD CLOSED TEST ONLY'},{origin:'https://staging.example.test'},{projectId:''}])assert.throws(()=>manifestConfig({...production,...v},'ios'));
 assert.throws(()=>manifestConfig({...production,androidUploadCertSha256:'a'.repeat(64)},'android'));
});
test('iOS App Store provisioning profile binds explicit team, app, valid expiry, private identity fingerprint, and production APNs',()=>{
 assert.deepEqual(validateAppleProfile(profile(),manifest,now),{uuid,expiresAt:'2030-01-01T00:00:00.000Z'});
 for(const change of [
  {Name:'different profile'},{UUID:'wrong'},{ExpirationDate:new Date(now)},{TeamIdentifier:['OTHER12345']},{Entitlements:{...ent,'application-identifier':team+'.other'}},{Entitlements:{...ent,'com.apple.developer.team-identifier':'OTHER12345'}},{Entitlements:{...ent,'aps-environment':'development'}},{Entitlements:{...ent,'get-task-allow':true}},{DeveloperCertificates:[Buffer.from('different')]},{ProvisionedDevices:[]},{ProvisionsAllDevices:true}
 ])assert.throws(()=>validateAppleProfile({...profile(),...change},manifest,now));
});
test('valid keychain distribution identity and final app entitlement checks fail closed',()=>{
 const line='  1) '+sha+' "Apple Distribution: Test Owner ('+team+')"';
 assert.doesNotThrow(()=>assertAppleIdentity(line,manifest));
 assert.throws(()=>assertAppleIdentity(line.replace('Apple Distribution','Apple Development'),manifest));
 assert.throws(()=>assertAppleIdentity(line.replace(sha,'0'.repeat(40)),manifest));
 assert.throws(()=>assertAppleIdentity(line+' (CSSMERR_TP_CERT_EXPIRED)',manifest));
 assert.doesNotThrow(()=>validateAppleEntitlements(ent,manifest));
 const { 'get-task-allow': debugging,...entWithoutDebug}=ent;
 assert.doesNotThrow(()=>validateAppleEntitlements(entWithoutDebug,manifest));
 for(const change of [{'get-task-allow':true},{'aps-environment':'development'},{'application-identifier':'other'},{'com.apple.developer.team-identifier':'other'}])assert.throws(()=>validateAppleEntitlements({...ent,...change},manifest));
});
test('release signing applies only to the app target and preserves debug/Pods signing',()=>{
 const appRelease={name:'Release',buildSettings:{PRODUCT_BUNDLE_IDENTIFIER:'"'+app+'"',CODE_SIGN_ENTITLEMENTS:'"REQUESTDROP/REQUESTDROP.entitlements"',CODE_SIGN_IDENTITY:'"Apple Development"','"CODE_SIGN_IDENTITY[sdk=iphoneos*]"':'"Apple Development"',CODE_SIGN_STYLE:'Automatic',SOME_OTHER_SETTING:'YES'}};
 const appDebug={name:'Debug',buildSettings:{CODE_SIGN_STYLE:'Automatic'}};
 const podRelease={name:'Release',buildSettings:{CODE_SIGN_STYLE:'Automatic',PRODUCT_BUNDLE_IDENTIFIER:'framework'}};
 const targets={APP:{name:'"REQUESTDROP"',productType:'"com.apple.product-type.application"',buildConfigurationList:'APP_LIST'},APP_comment:'REQUESTDROP',POD:{name:'Pod',productType:'"com.apple.product-type.framework"',buildConfigurationList:'POD_LIST'}};
 const lists={APP_LIST:{buildConfigurations:[{value:'DEBUG'},{value:'RELEASE'}]},POD_LIST:{buildConfigurations:[{value:'POD_RELEASE'}]}};
 const configs={DEBUG:appDebug,RELEASE:appRelease,POD_RELEASE:podRelease};
 const project={pbxNativeTargetSection:()=>targets,pbxXCConfigurationList:()=>lists,pbxXCBuildConfigurationSection:()=>configs};
 assert.deepEqual(scopeAppleSigning(project,manifest,uuid),{targetId:'APP',scheme:'REQUESTDROP',entitlements:'REQUESTDROP/REQUESTDROP.entitlements'});
 assert.equal(appRelease.buildSettings.PROVISIONING_PROFILE_SPECIFIER,uuid);
 assert.equal(appRelease.buildSettings.CODE_SIGN_IDENTITY,sha);
 assert.equal(appRelease.buildSettings.CODE_SIGN_STYLE,'Manual');
 assert.equal(appRelease.buildSettings['"CODE_SIGN_IDENTITY[sdk=iphoneos*]"'],undefined);
 assert.equal(appRelease.buildSettings.SOME_OTHER_SETTING,'YES');
 assert.deepEqual(appDebug.buildSettings,{CODE_SIGN_STYLE:'Automatic'});
 assert.deepEqual(podRelease.buildSettings,{CODE_SIGN_STYLE:'Automatic',PRODUCT_BUNDLE_IDENTIFIER:'framework'});
 appRelease.buildSettings.PRODUCT_BUNDLE_IDENTIFIER='incorrect';assert.throws(()=>scopeAppleSigning(project,manifest,uuid));
});
test('App Store export option is export-only, manual signing, exact UUID, and does not rewrite build number',()=>{
 const options=plist.parse(appleExportOptions(manifest,uuid));
 assert.deepEqual(options,{method:'app-store-connect',destination:'export',signingStyle:'manual',teamID:team,signingCertificate:sha,provisioningProfiles:{[app]:uuid},manageAppVersionAndBuildNumber:false});
});
