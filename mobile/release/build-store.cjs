'use strict';
// Deliberately local-only. No EAS, credential creation, store upload, or deployment.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {releaseConfig,assertReadiness}=require('../src/release.cjs');
const PACKAGE='us.requestdrop.app';
const normalized=v=>String(v||'').replace(/:/g,'').toUpperCase();
const fingerprint=(v,len)=>new RegExp('^[A-F0-9]{'+len+'}$').test(normalized(v));
function manifestConfig(m,target){
 if(!['android','ios'].includes(target))throw Error('Specify android or ios.');
 if(m.channel!=='closed-test'||m.approval!=='BUILD CLOSED TEST ONLY')throw Error('Only explicitly approved closed-test artifact builds are supported. Production is a separate gate.');
 const env={REQUESTDROP_RELEASE_CHANNEL:m.channel,EXPO_PUBLIC_RELEASE_CHANNEL:m.channel,EXPO_PUBLIC_MOBILE_WRITE_ENABLED:'true',REQUESTDROP_RELEASE_BUILD_APPROVED:'true',EXPO_PUBLIC_API_ORIGIN:m.origin,REQUESTDROP_APP_VERSION:m.version,REQUESTDROP_BUILD_NUMBER:String(m.buildNumber),REQUESTDROP_RELEASE_REVISION:m.revision,EXPO_PUBLIC_EAS_PROJECT_ID:m.projectId||''};
 const config=releaseConfig(env);
 if(target==='android'&&(!fingerprint(m.androidUploadCertSha256,64)))throw Error('Provide the owner-confirmed Android upload certificate SHA-256.');
 if(target==='ios'&&(!/^[A-Z0-9]{10}$/.test(m.appleTeamId||'')||!fingerprint(m.appleDistributionCertSha1,40)||!m.appleProfile||typeof m.appleProfile!=='string'||/[\r\n]/.test(m.appleProfile)))throw Error('Provide the owner Team ID, distribution certificate SHA-1 and profile name.');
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
async function main(){
 const [mode,target,manifestPath,outPath]=process.argv.slice(2);
 if(!['--plan','--build'].includes(mode)||!manifestPath)throw Error('Usage: node release/build-store.cjs --plan|--build android|ios manifest.json [new-output-dir]');
 const m=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
 const {env,config}=manifestConfig(m,target);
 if(mode==='--plan'){console.log(JSON.stringify({target,package:PACKAGE,...config,upload:false},null,2));return;}
 if(!outPath)throw Error('Provide a new output directory outside the repository.');
 const root=path.resolve(__dirname,'../..'),out=path.resolve(outPath);
 const rev=run('git',['rev-parse','HEAD'],{cwd:root,quiet:true}).trim();
 verifyEquals(rev,config.revision,'Source revision');
 if(run('git',['status','--porcelain','--untracked-files=no'],{cwd:root,quiet:true}).trim())throw Error('Tracked source has uncommitted modifications.');
 if(out===root||out.startsWith(root+path.sep)||fs.existsSync(out))throw Error('Output directory must be new and outside the checkout.');
 if(target==='ios'&&process.platform!=='darwin')throw Error('iOS distribution requires an owner-controlled Mac with Xcode and signing identity.');
 const readiness=await fetch(config.origin+'/api/mobile/release-readiness',{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!readiness.ok)throw Error('Isolated API readiness check failed.');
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
  let artifact;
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
   const ios=path.join(mobile,'ios');
   run('pod',['install'],{cwd:ios,env:buildEnv});
   const workspace=fs.readdirSync(ios).find(x=>x.endsWith('.xcworkspace'));
   if(!workspace)throw Error('Xcode workspace not found.');
   const archive=path.join(temp,'REQUESTDROP.xcarchive'),exportDir=path.join(temp,'export');
   run('xcodebuild',['-workspace',workspace,'-scheme',workspace.replace(/\.xcworkspace$/,''),'-configuration','Release','-destination','generic/platform=iOS','-archivePath',archive,'CODE_SIGN_STYLE=Manual','DEVELOPMENT_TEAM='+m.appleTeamId,'PROVISIONING_PROFILE_SPECIFIER='+m.appleProfile,'CODE_SIGN_IDENTITY='+normalized(m.appleDistributionCertSha1),'archive'],{cwd:ios,env:buildEnv});
   const plist=path.join(temp,'ExportOptions.plist');
   fs.writeFileSync(plist,'<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>destination</key><string>export</string><key>signingStyle</key><string>manual</string><key>teamID</key><string>'+xml(m.appleTeamId)+'</string><key>signingCertificate</key><string>'+normalized(m.appleDistributionCertSha1)+'</string><key>provisioningProfiles</key><dict><key>'+PACKAGE+'</key><string>'+xml(m.appleProfile)+'</string></dict><key>manageAppVersionAndBuildNumber</key><false/></dict></plist>');
   run('xcodebuild',['-exportArchive','-archivePath',archive,'-exportPath',exportDir,'-exportOptionsPlist',plist],{env:buildEnv});
   artifact=path.join(exportDir,fs.readdirSync(exportDir).find(x=>x.endsWith('.ipa'))||'missing.ipa');
   const extract=path.join(temp,'verify');fs.mkdirSync(extract);run('unzip',['-q',artifact,'-d',extract]);
   const payload=path.join(extract,'Payload'),app=path.join(payload,fs.readdirSync(payload).find(x=>x.endsWith('.app'))||'missing.app');
   run('codesign',['--verify','--deep','--strict',app]);
   const info=path.join(app,'Info.plist');
   verifyEquals(readPlist(info,':CFBundleIdentifier'),PACKAGE,'Bundle identifier');
   verifyEquals(readPlist(info,':CFBundleVersion'),config.build,'Build number');
   verifyEquals(readPlist(info,':CFBundleShortVersionString'),config.version,'Version');
   const profile=path.join(temp,'profile.plist');fs.writeFileSync(profile,run('security',['cms','-D','-i',path.join(app,'embedded.mobileprovision')],{quiet:true}));
   verifyEquals(readPlist(profile,':TeamIdentifier:0'),m.appleTeamId,'Team');
   verifyEquals(readPlist(profile,':Entitlements:application-identifier'),m.appleTeamId+'.'+PACKAGE,'Profile identifier');
   verifyEquals(readPlist(profile,':Entitlements:get-task-allow'),'false','Distribution profile debugging');
   if(config.projectId)verifyEquals(readPlist(profile,':Entitlements:aps-environment'),'production','APNs distribution entitlement');
   run('codesign',['-d','--extract-certificates',app],{cwd:extract,quiet:true});
   const digest=crypto.createHash('sha1').update(fs.readFileSync(path.join(extract,'codesign0'))).digest('hex');
   verifyEquals(normalized(digest),normalized(m.appleDistributionCertSha1),'Distribution signing certificate');
  }
  const outputName='REQUESTDROP-'+config.version+'-'+config.build+'.'+(target==='android'?'aab':'ipa');
  fs.mkdirSync(out,{mode:0o700});fs.copyFileSync(artifact,path.join(out,outputName),fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({package:PACKAGE,target,channel:config.channel,revision:rev,origin:config.origin,version:config.version,build:config.build,artifact:outputName,sha256:crypto.createHash('sha256').update(fs.readFileSync(artifact)).digest('hex'),uploaded:false},null,2),{mode:0o600});
  console.log('Verified local artifact: '+path.join(out,outputName)+' (not uploaded).');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={manifestConfig,removeDebugReleaseSigning};
