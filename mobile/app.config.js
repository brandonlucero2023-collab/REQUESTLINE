module.exports = () => ({
  name:'REQUESTDROP', slug:'requestdrop', version:'0.1.0', scheme:'requestdrop',
  orientation:'default', userInterfaceStyle:'dark', icon:'./assets/icon.png',
  ios:{bundleIdentifier:'us.requestdrop.app', supportsTablet:true, buildNumber:'1'},
  android:{package:'us.requestdrop.app',versionCode:1,...(process.env.GOOGLE_SERVICES_FILE?{googleServicesFile:process.env.GOOGLE_SERVICES_FILE}:{}),blockedPermissions:['android.permission.RECORD_AUDIO']},
  ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID?{extra:{eas:{projectId:process.env.EXPO_PUBLIC_EAS_PROJECT_ID}}}:{}),
  plugins:['expo-notifications',['expo-splash-screen',{backgroundColor:'#050306',image:'./assets/icon.png',imageWidth:160}],['expo-camera',{cameraPermission:'Allow REQUESTDROP to scan DJ and venue QR codes.',recordAudioAndroid:false}],'expo-secure-store'],
});
