'use strict';
// Deliberately local-only. No EAS, credential creation, store upload, or deployment.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {createRequire}=require('node:module');
const {releaseConfig,assertReadiness}=require('../src/release.cjs');
const PACKAGE='us.requestdrop.app';
const normalized=v=>String(v||'').replace(/:/g,'').toUpperCase();
const fingerprint=(v,len)=>new RegExp('^[A-F0-9]{'+len+'}$').test(normalized(v));
function manifestConfig(m,target){
 if(!['android','ios'].includes(target))throw Error('Specify android or ios.');
 const closed=m.channel==='closed-test'&&m.approval==='BUILD CLOSED TEST ONLY';
 const appleProduction=target==='ios'&&m.channel==='production'&&m.approval==='BUILD APPLE PRODUCTION ARTIFACT ONLY';
 if(!closed&&!appleProduction)throw Error('Explicit closed-test build approval or separate Apple production-artifact-only approval is required. Android production export remains separately gated.');
 const env={REQUESTDROP_RELEASE_CHANNEL:m.channel,EXPO_PUBLIC_RELEASE_CHANNEL:m.channel,EXPO_PUBLIC_MOBILE_WRITE_ENABLED:'true',REQUESTDROP_RELEASE_BUILD_APPROVED:'true',EXPO_PUBLIC_API_ORIGIN:m.origin,REQUESTDROP_APP_VERSION:m.version,REQUESTDROP_BUILD_NUMBER:String(m.buildNumber),REQUESTDROP_RELEASE_REVISION:m.revision,EXPO_PUBLIC_EAS_PROJECT_ID:m.projectId||''};
 const config=releaseConfig(env);
 if(target==='android'&&(!fingerprint(m.androidUploadCertSha256,64)))throw Error('Provide the owner-confirmed Android upload certificate SHA-256.');
 if(target==='ios'&&(!/^[A-Z0-9]{10}$/.test(m.appleTeamId||'')||!fingerprint(m.appleDistributionCertSha1,40)||!m.appleProfile||typeof m.appleProfile!=='string'||/[\x00-\x1f\x7f]/.test(m.appleProfile)||m.appleProfile.length>200))throw Error('Provide the owner Team ID, distribution certificate SHA-1 and profile name.');
 return {env,config};
}
function removeDebugReleaseSigning(gradle){
 let n=0;
 const result=gradle.replace(/(\brelease\s*\{[\s\S]*?)\bsigningConfig\s+signingConfigs\.debug\b/g,(_,prefix)=>{n++;return prefix+'signingConfig null';});
 if(n!==1)throw Error('Unexpected generated Gradle signing configuration; inspect manually.');
 return result;
}
function run(cmd,args,{cwd,env=process.env,quiet=false}={}){
 const r=spawnSync(cmd,args,{cwd,env,encoding:'utf8',stdio:quiet?['ignore','pipe','pipe']:'inherit',maxBuffer:16*1024*1024});
 if(r.error||r.status!==0)throw Error(cmd+' failed (exit '+(r.status??'unavailable')+'). '+(quiet?'Inspect local credentials/toolchain without sharing secrets.':'See local build output.'));
 return quiet?r.stdout:'';
}
const requireEnv=name=>{if(!process.env[name])throw Error('Set '+name+' securely on the owner build machine.');return process.env[name];};
function ownedFile(name){const file=path.resolve(requireEnv(name));if(!fs.statSync(file).isFile())throw Error(name+' must be an existing file.');return file;}
const readPlist=(file,key)=>run('/usr/libexec/PlistBuddy',['-c','Print '+key,file],{quiet:true}).trim();
function verifyEquals(actual,expected,label){if(String(actual)!==String(expected))throw Error(label+' does not match the release manifest.');}
const xml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
// Pure checks mirror Apple's App Store distribution constraints. The private
// provisioning profile is read from an owner-supplied file; never create, copy
// to the repository, or upload one as part of this tool.
function validateAppleProfile(profile,m,now=Date.now()){
 const ent=profile?.Entitlements||{},sha=normalized(m.appleDistributionCertSha1);
 const validUntil=new Date(profile?.ExpirationDate).getTime();
 if(!/^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/.test(profile?.UUID||'')||!(m.appleProfile===profile.Name||m.appleProfile===profile.UUID))throw Error('Installed provisioning profile does not match manifest name/UUID.');
 if(!Number.isFinite(validUntil)||validUntil<=now)throw Error('Apple provisioning profile expired or has no valid expiration.');
 if(!Array.isArray(profile.TeamIdentifier)||!profile.TeamIdentifier.includes(m.appleTeamId))throw Error('Apple provisioning profile team mismatch.');
 if(ent['application-identifier']!==m.appleTeamId+'.'+PACKAGE||ent['com.apple.developer.team-identifier']!==m.appleTeamId)throw Error('Apple provisioning profile must match explicit app and team.');
 if(ent['get-task-allow']!==false||Object.hasOwn(profile,'ProvisionedDevices')||profile.ProvisionsAllDevices===true)throw Error('Apple profile is not an App Store distribution profile (debug/ad hoc/enterprise not accepted).');
 // Expo notifications generates the APNs entitlement even for closed-test
 // builds without a configured provider project. Require the distribution
 // entitlement so the generated binary can sign consistently.
 if(ent['aps-environment']!=='production')throw Error('Apple distribution profile requires the production APNs entitlement.');
 if(!Array.isArray(profile.DeveloperCertificates)||!profile.DeveloperCertificates.some(bytes=>(Buffer.isBuffer(bytes)||bytes instanceof Uint8Array)&&crypto.createHash('sha1').update(bytes).digest('hex').toUpperCase()===sha))throw Error('Apple provisioning profile does not authorize the selected distribution certificate.');
 return {uuid:profile.UUID,expiresAt:new Date(validUntil).toISOString()};
}
function assertAppleIdentity(output,m){
 const sha=normalized(m.appleDistributionCertSha1);
 if(!String(output).split(/\r?\n/).some(line=>new RegExp('^\\s*\\d+\\)\\s+'+sha+'\\s+"(?:Apple Distribution|iPhone Distribution):[^"]+"\\s*$','i').test(line)))throw Error('Install a valid Apple Distribution private key/certificate that matches the owner manifest in an accessible keychain.');
}
function validateAppleEntitlements(ent,m){
 verifyEquals(ent?.['application-identifier'],m.appleTeamId+'.'+PACKAGE,'Signed application entitlement');
 verifyEquals(ent?.['com.apple.developer.team-identifier'],m.appleTeamId,'Signed team entitlement');
 if(ent['get-task-allow']!==undefined&&ent['get-task-allow']!==false)throw Error('Distribution binary exposes debug entitlement.');
 verifyEquals(ent['aps-environment'],'production','Signed APNs environment');
}
const unquote=s=>String(s||'').replace(/^"|"$/g,'');
function scopeAppleSigning(project,m,profileUUID){
 const targets=project.pbxNativeTargetSection();
 const appTargets=Object.entries(targets).filter(([k,t])=>!k.endsWith('_comment')&&unquote(t?.productType)==='com.apple.product-type.application');
 if(appTargets.length!==1)throw Error('Expected exactly one application target; sign additional extensions separately.');
 const [id,target]=appTargets[0],list=project.pbxXCConfigurationList()[target.buildConfigurationList];
 const configs=project.pbxXCBuildConfigurationSection();
 const release=(list?.buildConfigurations||[]).map(item=>configs[item.value]).filter(c=>c?.name==='Release');
 if(release.length!==1||!release[0].buildSettings)throw Error('Expected a unique application Release configuration.');
 const settings=release[0].buildSettings;
 if(unquote(settings.PRODUCT_BUNDLE_IDENTIFIER)!==PACKAGE)throw Error('Generated app target identifier does not match manifest.');
 // Clear inherited SDK-specific signing overrides for this app only. Passing
 // these flags globally to xcodebuild also applies profiles to CocoaPods
 // framework/library targets, which cannot carry app provisioning profiles.
 for(const key of Object.keys(settings))if(/^(?:"?)(?:CODE_SIGN_STYLE|DEVELOPMENT_TEAM|CODE_SIGN_IDENTITY|PROVISIONING_PROFILE|PROVISIONING_PROFILE_SPECIFIER|CODE_SIGNING_ALLOWED|CODE_SIGNING_REQUIRED)(?:\[.*\])?"?$/.test(key))delete settings[key];
 Object.assign(settings,{CODE_SIGN_STYLE:'Manual',DEVELOPMENT_TEAM:m.appleTeamId,CODE_SIGN_IDENTITY:normalized(m.appleDistributionCertSha1),PROVISIONING_PROFILE_SPECIFIER:profileUUID,CODE_SIGNING_ALLOWED:'YES',CODE_SIGNING_REQUIRED:'YES'});
 return {targetId:id,scheme:unquote(target.name),entitlements:unquote(settings.CODE_SIGN_ENTITLEMENTS)};
}
function assertAppleToolchain(){
 const xcode=run('xcodebuild',['-version'],{quiet:true});
 const sdk=run('xcrun',['--sdk','iphoneos','--show-sdk-version'],{quiet:true}).trim();
 if(Number(xcode.match(/Xcode (\d+)/)?.[1]||0)<26||Number(sdk.match(/^(\d+)(?:\.|$)/)?.[1]||0)<26)throw Error('App Store upload requires Xcode 26 and iOS 26 SDK or later; reconfirm current requirements before export.');
 return {xcode:xcode.trim(),sdk};
}
function inspectInstalledAppleProfile(m,parse){
 assertAppleIdentity(run('security',['find-identity','-v','-p','codesigning'],{quiet:true}),m);
 const selected=ownedFile('REQUESTDROP_IOS_PROVISIONING_PROFILE');
 const bytes=fs.readFileSync(selected),ownerProfile=parse(run('security',['cms','-D','-i',selected],{quiet:true}));
 const evidence=validateAppleProfile(ownerProfile,m);
 // Xcode's profile directory changed in recent versions. Confirm the exact
 // owner-selected bytes are installed (profile name alone can be ambiguous).
 const dirs=['Library/Developer/Xcode/UserData/Provisioning Profiles','Library/MobileDevice/Provisioning Profiles'].map(p=>path.join(os.homedir(),p));
 const installed=dirs.some(dir=>fs.existsSync(dir)&&fs.readdirSync(dir).some(file=>/\.mobileprovision$/i.test(file)&&(()=>{try{return crypto.timingSafeEqual(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,file))).digest(),crypto.createHash('sha256').update(bytes).digest());}catch{return false;}})()));
 if(!installed)throw Error('Install the exact selected App Store provisioning profile on the owner Mac through Xcode before signing.');
 return evidence;
}
function appleExportOptions(m,uuid){
 return '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>destination</key><string>export</string><key>signingStyle</key><string>manual</string><key>teamID</key><string>'+xml(m.appleTeamId)+'</string><key>signingCertificate</key><string>'+normalized(m.appleDistributionCertSha1)+'</string><key>provisioningProfiles</key><dict><key>'+PACKAGE+'</key><string>'+xml(uuid)+'</string></dict><key>manageAppVersionAndBuildNumber</key><false/></dict></plist>';
}
async function main(){
 const [mode,target,manifestPath,outPath]=process.argv.slice(2);
 if(!['--plan','--preflight','--build'].includes(mode)||!manifestPath)throw Error('Usage: node release/build-store.cjs --plan|--preflight|--build android|ios manifest.json [new-output-dir]');
 const m=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
 const {env,config}=manifestConfig(m,target);
 if(mode==='--plan'){console.log(JSON.stringify({target,package:PACKAGE,...config,upload:false},null,2));return;}
 if(mode==='--preflight'&&target!=='ios')throw Error('This local credential preflight is iOS-only.');
 if(mode==='--build'&&!outPath)throw Error('Provide a new output directory outside the repository.');
 const root=path.resolve(__dirname,'../..'),out=outPath?path.resolve(outPath):null;
 const rev=run('git',['rev-parse','HEAD'],{cwd:root,quiet:true}).trim();
 verifyEquals(rev,config.revision,'Source revision');
 if(run('git',['status','--porcelain','--untracked-files=no'],{cwd:root,quiet:true}).trim())throw Error('Tracked source has uncommitted modifications.');
 if(out&&(out===root||out.startsWith(root+path.sep)||fs.existsSync(out)))throw Error('Output directory must be new and outside the checkout.');
 if(target==='ios'&&process.platform!=='darwin')throw Error('iOS distribution requires an owner-controlled Mac with Xcode and signing identity.');
 const appleTools=target==='ios'?assertAppleToolchain():null;
 if(mode==='--preflight'){
  const parse=createRequire(path.join(root,'mobile/package.json'))('plist').parse,profile=inspectInstalledAppleProfile(m,parse);
  console.log(JSON.stringify({target,channel:config.channel,revision:rev,...appleTools,profile,localIdentityAndProfileVerified:true,backendChecked:false,uploaded:false},null,2));return;
 }
 const readiness=await fetch(config.origin+'/api/mobile/release-readiness',{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!readiness.ok)throw Error('Approved API readiness check failed.');
 assertReadiness(await readiness.json(),{channel:config.channel,revision:config.revision,requireExactRevision:true,push:!!config.projectId});
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rd-store-')),src=path.join(temp,'source'),mobile=path.join(src,'mobile');
 try{
  fs.mkdirSync(src);run('git',['archive','--format=tar','-o',path.join(temp,'source.tar'),rev],{cwd:root});run('tar',['-xf',path.join(temp,'source.tar'),'-C',src]);
  // Do not forward provider credentials or signing passwords into npm/Gradle/Expo.
  const buildEnv={...Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(PATH|HOME|USER|LOGNAME|SHELL|TMPDIR|TMP|TEMP|LANG|LC_ALL|JAVA_HOME|ANDROID_HOME|ANDROID_SDK_ROOT|DEVELOPER_DIR|SDKROOT|CI|SystemRoot|USERPROFILE|APPDATA)$/.test(key))),...env,EXPO_NO_TELEMETRY:'1'};
  if(target==='android'&&config.projectId){
   const google=ownedFile('REQUESTDROP_GOOGLE_SERVICES_FILE'),g=JSON.parse(fs.readFileSync(google,'utf8'));
   if(!g.client?.some(c=>c.client_info?.android_client_info?.package_name===PACKAGE))throw Error('Firebase configuration does not contain the release package.');
   buildEnv.GOOGLE_SERVICES_FILE=google;
  }
  run('npm',['ci','--no-audit','--no-fund'],{cwd:mobile,env:buildEnv});
  run('npx',['--no-install','expo','prebuild','--clean','--no-install','--platform',target],{cwd:mobile,env:buildEnv});
  let artifact,artifactDetails={};
  if(target==='android'){
   const keystore=ownedFile('REQUESTDROP_ANDROID_KEYSTORE'),bundletool=ownedFile('REQUESTDROP_BUNDLETOOL_JAR'),alias=requireEnv('REQUESTDROP_ANDROID_KEY_ALIAS');
   if(alias.toLowerCase()==='androiddebugkey'||alias.startsWith('-'))throw Error('Refusing debug or invalid upload alias.');
   const signEnv={...buildEnv,RD_STOREPASS:requireEnv('REQUESTDROP_ANDROID_STOREPASS'),RD_KEYPASS:requireEnv('REQUESTDROP_ANDROID_KEYPASS')};
   const cert=run('keytool',['-J-Duser.language=en','-list','-v','-keystore',keystore,'-alias',alias,'-storepass:env','RD_STOREPASS'],{env:signEnv,quiet:true});
   if(!cert.includes('PrivateKeyEntry')||normalized(cert.match(/SHA256:\s*([A-F0-9:]+)/i)?.[1])!==normalized(m.androidUploadCertSha256))throw Error('Upload certificate or private key does not match the owner manifest.');
   const gradle=path.join(mobile,'android/app/build.gradle');fs.writeFileSync(gradle,removeDebugReleaseSigning(fs.readFileSync(gradle,'utf8')));
   run('./gradlew',[':app:bundleRelease','--no-daemon'],{cwd:path.join(mobile,'android'),env:buildEnv});
   const raw=path.join(mobile,'android/app/build/outputs/bundle/release/app-release.aab');
   if(/META-INF\/[^\n]+\.(SF|RSA|DSA|EC)$/mi.test(run('jar',['tf',raw],{quiet:true})))throw Error('Generated bundle was already signed.');
   artifact=path.join(temp,'REQUESTDROP.aab');
   run('jarsigner',['-keystore',keystore,'-storepass:env','RD_STOREPASS','-keypass:env','RD_KEYPASS','-signedjar',artifact,raw,alias],{env:signEnv,quiet:true});
   if(!/jar verified\./i.test(run('jarsigner',['-J-Duser.language=en','-verify',artifact],{quiet:true})))throw Error('Bundle signature could not be verified.');
   const signed=run('keytool',['-J-Duser.language=en','-printcert','-jarfile',artifact],{quiet:true});
   verifyEquals(normalized(signed.match(/SHA256:\s*([A-F0-9:]+)/i)?.[1]),normalized(m.androidUploadCertSha256),'Signed bundle certificate');
   run('java',['-jar',bundletool,'validate','--bundle='+artifact]);
   const manifest=run('java',['-jar',bundletool,'dump','manifest','--bundle='+artifact],{quiet:true});
   if(!manifest.includes('package="'+PACKAGE+'"')||!manifest.includes('android:versionCode="'+config.build+'"')||!manifest.includes('android:versionName="'+config.version+'"')||/android:debuggable="true"/.test(manifest))throw Error('Final bundle manifest does not match release metadata.');
  }else{
   const ios=path.join(mobile,'ios'),nativeRequire=createRequire(path.join(mobile,'package.json')),parse=nativeRequire('plist').parse,buildPlist=nativeRequire('plist').build;
   const approvedProfile=inspectInstalledAppleProfile(m,parse);
   const projectFiles=fs.readdirSync(ios).filter(x=>x.endsWith('.xcodeproj'));
   if(projectFiles.length!==1)throw Error('Expected exactly one generated iOS project.');
   const projectPath=path.join(ios,projectFiles[0],'project.pbxproj'),project=nativeRequire('xcode').project(projectPath);
   project.parseSync();
   const signing=scopeAppleSigning(project,m,approvedProfile.uuid);
   fs.writeFileSync(projectPath,project.writeSync());
   const entitlements=path.resolve(ios,signing.entitlements);
   if(!signing.entitlements||!entitlements.startsWith(ios+path.sep)||!fs.existsSync(entitlements))throw Error('Missing generated app entitlement plist.');
   const ent=parse(fs.readFileSync(entitlements,'utf8'));
   // Expo's generated entitlement starts with development; the exported app
   // must request production APNs and match its distribution profile.
   ent['aps-environment']='production';
   fs.writeFileSync(entitlements,buildPlist(ent));
   run('pod',['install'],{cwd:ios,env:buildEnv});
   const workspaces=fs.readdirSync(ios).filter(x=>x.endsWith('.xcworkspace'));
   if(workspaces.length!==1)throw Error('Expected exactly one generated Xcode workspace.');
   const archive=path.join(temp,'REQUESTDROP.xcarchive'),exportDir=path.join(temp,'export');
   // Manual signing is scoped to the actual app target, not CocoaPods.
   run('xcodebuild',['-workspace',workspaces[0],'-scheme',signing.scheme,'-configuration','Release','-destination','generic/platform=iOS','-archivePath',archive,'archive'],{cwd:ios,env:buildEnv});
   const plist=path.join(temp,'ExportOptions.plist');
   fs.writeFileSync(plist,appleExportOptions(m,approvedProfile.uuid));
   run('xcodebuild',['-exportArchive','-archivePath',archive,'-exportPath',exportDir,'-exportOptionsPlist',plist],{env:buildEnv});
   const ipas=fs.readdirSync(exportDir).filter(x=>x.endsWith('.ipa'));
   if(ipas.length!==1)throw Error('Expected exactly one exported IPA.');
   artifact=path.join(exportDir,ipas[0]);
   const extract=path.join(temp,'verify');fs.mkdirSync(extract);run('unzip',['-q',artifact,'-d',extract]);
   const payload=path.join(extract,'Payload'),apps=fs.readdirSync(payload).filter(x=>x.endsWith('.app'));
   if(apps.length!==1)throw Error('Expected exactly one application in IPA payload.');
   const app=path.join(payload,apps[0]);
   run('codesign',['--verify','--deep','--strict',app]);
   const info=path.join(app,'Info.plist');
   verifyEquals(readPlist(info,':CFBundleIdentifier'),PACKAGE,'Bundle identifier');
   verifyEquals(readPlist(info,':CFBundleVersion'),config.build,'Build number');
   verifyEquals(readPlist(info,':CFBundleShortVersionString'),config.version,'Version');
   const profile=parse(run('security',['cms','-D','-i',path.join(app,'embedded.mobileprovision')],{quiet:true}));
   verifyEquals(validateAppleProfile(profile,m).uuid,approvedProfile.uuid,'Embedded provisioning profile');
   validateAppleEntitlements(parse(run('codesign',['-d','--entitlements','-',app],{quiet:true})),m);
   run('codesign',['-d','--extract-certificates',app],{cwd:extract,quiet:true});
   const digest=crypto.createHash('sha1').update(fs.readFileSync(path.join(extract,'codesign0'))).digest('hex');
   verifyEquals(normalized(digest),normalized(m.appleDistributionCertSha1),'Distribution signing certificate');
   const privacyManifests=fs.readdirSync(app,{recursive:true}).filter(p=>path.basename(p)==='PrivacyInfo.xcprivacy');
   artifactDetails={apple:{...appleTools,profile:approvedProfile,entitlementsVerified:true,privacyManifests,privacyManifestReviewRequired:true}};

  }
  const outputName='REQUESTDROP-'+config.version+'-'+config.build+'.'+(target==='android'?'aab':'ipa');
  fs.mkdirSync(out,{mode:0o700});fs.copyFileSync(artifact,path.join(out,outputName),fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({package:PACKAGE,target,channel:config.channel,revision:rev,origin:config.origin,version:config.version,build:config.build,artifact:outputName,sha256:crypto.createHash('sha256').update(fs.readFileSync(artifact)).digest('hex'),uploaded:false,...artifactDetails},null,2),{mode:0o600});
  console.log('Verified local artifact: '+path.join(out,outputName)+' (not uploaded).');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={manifestConfig,removeDebugReleaseSigning,validateAppleProfile,assertAppleIdentity,validateAppleEntitlements,scopeAppleSigning,appleExportOptions};
