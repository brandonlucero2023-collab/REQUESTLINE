const {releaseConfig}=require('./src/release.cjs');
module.exports = () => {
  const release=releaseConfig(process.env);
  const qa=process.env.REQUESTDROP_QA_BUILD==='true';
  if(qa&&process.env.EXPO_PUBLIC_MOBILE_WRITE_ENABLED==='true')throw Error('Native compilation QA must be read-only.');
  return ({
  name:qa?'REQUESTDROP QA':release?.channel==='closed-test'?'REQUESTDROP Beta':'REQUESTDROP', slug:'requestdrop', version:release?.version||'0.1.0', scheme:qa?'requestdrop-qa':'requestdrop',
  orientation:'default', userInterfaceStyle:'dark', icon:'./assets/icon.png',
  ios:{bundleIdentifier:qa?'us.requestdrop.app.qa':'us.requestdrop.app', supportsTablet:true, buildNumber:release?.build||'1'},
  android:{package:qa?'us.requestdrop.app.qa':'us.requestdrop.app',versionCode:release?.versionCode||1,...(!qa&&process.env.GOOGLE_SERVICES_FILE?{googleServicesFile:process.env.GOOGLE_SERVICES_FILE}:{}),blockedPermissions:['android.permission.RECORD_AUDIO']},
  ...(!qa&&process.env.EXPO_PUBLIC_EAS_PROJECT_ID?{extra:{eas:{projectId:process.env.EXPO_PUBLIC_EAS_PROJECT_ID}}}:{}),
  plugins:['expo-notifications',['expo-splash-screen',{backgroundColor:'#050306',image:'./assets/icon.png',imageWidth:160}],['expo-camera',{cameraPermission:'Allow REQUESTDROP to scan DJ and venue QR codes.',recordAudioAndroid:false}],'expo-secure-store'],
});
};
