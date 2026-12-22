module.exports = () => ({
  name:'REQUESTDROP', slug:'requestdrop', version:'0.1.0', scheme:'requestdrop',
  orientation:'default', userInterfaceStyle:'dark', icon:'./assets/icon.png',
  ios:{bundleIdentifier:'us.requestdrop.app', supportsTablet:true, buildNumber:'1'},
  android:{package:'us.requestdrop.app',versionCode:1,blockedPermissions:['android.permission.RECORD_AUDIO']},
  plugins:[['expo-splash-screen',{backgroundColor:'#050306',image:'./assets/icon.png',imageWidth:160}],['expo-camera',{cameraPermission:'Allow REQUESTDROP to scan DJ and venue QR codes.',recordAudioAndroid:false}],'expo-secure-store'],
});
