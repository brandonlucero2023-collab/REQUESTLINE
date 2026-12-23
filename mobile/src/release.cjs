'use strict';
// Shared build/runtime contract. A store build must be deliberately configured;
// ordinary development/QA remains read-only by default.
const {apiOrigin}=require('./api.cjs');
const CONTRACT='requestdrop-mobile-v1';
const PROD='https://requestdrop.us';
const LIVE=new Set([PROD,'https://www.requestdrop.us','https://requestline-ylof.onrender.com']);
const SHA=/^[a-f0-9]{40}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const RELEASE_CHANNELS=new Set(['closed-test','production']);
function validateChannel(channel,origin){
 if(!RELEASE_CHANNELS.has(channel))throw Error('Select closed-test or production.');
 const normalized=apiOrigin(origin);
 if(channel==='closed-test'&&(LIVE.has(normalized)||new URL(normalized).hostname.endsWith('.invalid')||['localhost','127.0.0.1','[::1]','::1'].includes(new URL(normalized).hostname)))throw Error('Closed testing requires a dedicated non-production HTTPS origin.');
 if(channel==='production'&&normalized!==PROD)throw Error('Production artifact must use the canonical REQUESTDROP origin.');
 return normalized;
}
function releaseConfig(env){
 const channel=env.REQUESTDROP_RELEASE_CHANNEL;
 if(!channel){if(env.EXPO_PUBLIC_RELEASE_CHANNEL)throw Error('Public release channel requires the matching private build channel.');return null;}
 if(env.REQUESTDROP_QA_BUILD==='true')throw Error('QA and store release modes are mutually exclusive.');
 if(env.EXPO_PUBLIC_RELEASE_CHANNEL!==channel||env.EXPO_PUBLIC_MOBILE_WRITE_ENABLED!=='true'||env.REQUESTDROP_RELEASE_BUILD_APPROVED!=='true')throw Error('Store build requires explicit release-channel approval and writable configuration.');
 const origin=validateChannel(channel,env.EXPO_PUBLIC_API_ORIGIN);
 const version=String(env.REQUESTDROP_APP_VERSION||''),build=String(env.REQUESTDROP_BUILD_NUMBER||''),versionCode=Number(build);
 if(!/^\d+\.\d+\.\d+$/.test(version)||!/^\d{1,10}$/.test(build)||!Number.isSafeInteger(versionCode)||versionCode<1||versionCode>2100000000)throw Error('Set valid version and monotonic numeric store build number.');
 if(!SHA.test(env.REQUESTDROP_RELEASE_REVISION||''))throw Error('Set the exact reviewed source revision.');
 const projectId=env.EXPO_PUBLIC_EAS_PROJECT_ID||'';
 if(projectId&&!UUID.test(projectId))throw Error('Expo project ID must be a UUID.');
 if(channel==='production'&&!projectId)throw Error('Production build requires the owner-controlled notification project ID.');
 return {channel,origin,version,build,versionCode,projectId,revision:env.REQUESTDROP_RELEASE_REVISION};
}
function assertReadiness(data,{channel,revision,requireExactRevision=false,push=false}={}){
 if(!data||data.contract!==CONTRACT||data.channel!==channel||data.writable!==true||data.accountDeletion!==true||data.communitySafety!==true)throw Error('The approved API environment is not ready for this release build.');
 if(channel==='closed-test'&&data.syntheticOnly!==true)throw Error('Closed test backend is not isolated from production data and payments.');
 if(requireExactRevision&&data.revision!==revision)throw Error('API revision differs from the reviewed mobile release candidate.');
 if(push&&data.push!==true)throw Error('The selected notification environment is not configured.');
 if(channel==='production'&&(!data.signup||!data.push||!data.privacy||!data.releaseApproved))throw Error('Production readiness gates have not been approved and configured.');
 return true;
}
module.exports={CONTRACT,PROD,LIVE,SHA,UUID,validateChannel,releaseConfig,assertReadiness};
