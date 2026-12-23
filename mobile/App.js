import React,{useState,useEffect,useCallback,useRef,createContext,useContext} from 'react';
import {ActivityIndicator,Alert,AppState,FlatList,Image,Linking,Platform,Pressable,ScrollView,Share,StatusBar,StyleSheet,Text,TextInput,View} from 'react-native';
import {NavigationContainer,DarkTheme,useFocusEffect,useIsFocused} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {CameraView,useCameraPermissions} from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
Notifications.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false})});
import {createApi,parseLink,parseDeepLink,routeParams,pathSegment,apiOrigin} from './src/api.cjs';
import {assertReadiness} from './src/release.cjs';
import {storageKeys,createReadinessGate,createRefreshQueue,createPushInbox} from './src/native-runtime.cjs';
const origin=apiOrigin(process.env.EXPO_PUBLIC_API_ORIGIN || 'https://requestdrop.us');
const releaseChannel=process.env.EXPO_PUBLIC_RELEASE_CHANNEL;
const baseApi=createApi(origin);
const keys=storageKeys(origin,releaseChannel);
const ensureEnvironment=createReadinessGate(async()=>{if(releaseChannel)assertReadiness(await baseApi('/api/mobile/release-readiness'),{channel:releaseChannel,push:Boolean(process.env.EXPO_PUBLIC_EAS_PROJECT_ID)});});
let guestKeyPromise;
const deviceGuestKey=()=>guestKeyPromise||(guestKeyPromise=(async()=>{let value=await SecureStore.getItemAsync(keys.guest);if(!value){value=Crypto.randomUUID();await SecureStore.setItemAsync(keys.guest,value);}return value;})().catch(e=>{guestKeyPromise=null;throw e;}));
function acceptRules(c){return new Promise((resolve,reject)=>Alert.alert('Terms and community rules',c.rules,[{text:'Cancel',style:'cancel',onPress:()=>reject(Error('Agree to the community rules before posting.'))},{text:'View rules',onPress:()=>{Linking.openURL(origin+'/terms').catch(showError);reject(Error('Review the rules, then retry.'));}},{text:'Agree',onPress:resolve}],{cancelable:false}));}
async function api(path,options={}){
 await ensureEnvironment();
 const method=options.method||'GET',data=options.body;
 if(!canWrite&&method!=='GET'&&!(method==='POST'&&path==='/api/account/deletion-status'))ensureWrite();
 const guest=method==='POST'&&/^\/api\/request\/[^/]+$/.test(path);
 const consent=guest||method==='POST'&&path==='/api/mobile/signup/finish'||method==='PATCH'&&path==='/api/me'&&['name','slug','profile','photo'].some(k=>Object.hasOwn(data||{},k));
 if(consent){const c=await baseApi('/api/moderation/config');if(c.required){if(!c.available)throw Error('Community safety is temporarily unavailable.');await acceptRules(c);options={...options,body:{...data,termsVersion:c.version,...(guest?{guestKey:await deviceGuestKey()}: {})}};}}
 return baseApi(path,options);
}
const canWrite=process.env.EXPO_PUBLIC_MOBILE_WRITE_ENABLED==='true';
const beta=releaseChannel==='closed-test';
const C={bg:'#050306',panel:'#211027',border:'#64366f',text:'#f9f4ff',muted:'#d3c2dc',accent:'#eb96ff',deep:'#19051e'};
const Stack=createNativeStackNavigator();
const Session=createContext(null);
const tokenKey=keys.session;
const receiptKey=keys.receipt;
const projectId=process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
async function registerDevice(){
 if(!projectId)throw Error('Native notification credentials and project ID are not configured for this build.');
 if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('requests',{name:'REQUESTDROP requests',importance:Notifications.AndroidImportance.HIGH});
 let permission=await Notifications.getPermissionsAsync();
 if(!permission.granted)permission=await Notifications.requestPermissionsAsync();
 if(!permission.granted)throw Error('Enable notifications in your device settings.');
 return (await Notifications.getExpoPushTokenAsync({projectId})).data;
}
function PushPreference({scope,id,token}){
 const key=keys.push(scope,id);
 const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const lock=useRef(false);
 useFocusEffect(useCallback(()=>{let active=true;
  if(!projectId||!canWrite)return;
  lock.current=true;setBusy(true);setNotice('');
  (async()=>{const saved=await SecureStore.getItemAsync(key);if(active)setEnabled(Boolean(saved));
   if(!saved)return;
   if(!(await Notifications.getPermissionsAsync()).granted){if(active)setNotice('Device permission is off. Enable notifications in device settings or turn off the saved alert preference.');return;}
   const device=await registerDevice();
   if(saved!==device)await api('/api/mobile/push/'+scope,{method:'POST',token,body:{token:saved,enabled:false,...(scope==='guest'?{requestId:id}:{})}});
   const response=await api('/api/mobile/push/'+scope,{method:'POST',token,body:{token:device,enabled:true,...(scope==='guest'?{requestId:id}:{})}});
   if(response.enabled===true)await SecureStore.setItemAsync(key,device);
   if(active){setEnabled(response.enabled===true);setNotice(response.enabled===true?'':'Alert preference could not be restored.');}
  })().catch(()=>{if(active)setNotice('Could not restore alerts. Reconnect and try again.');}).finally(()=>{lock.current=false;if(active)setBusy(false)});
  return()=>{active=false};
 },[key,scope,id,token]));
 async function toggle(){if(lock.current)return;lock.current=true;setBusy(true);setNotice('');try{ensureWrite();const saved=await SecureStore.getItemAsync(key);const device=enabled?saved:await registerDevice();
  if(!device)throw Error('No notification token is saved.');
  const result=await api('/api/mobile/push/'+scope,{method:'POST',token,body:{token:device,enabled:!enabled,...(scope==='guest'?{requestId:id}:{})}});
  if(result.enabled){await SecureStore.setItemAsync(key,device);}else await SecureStore.deleteItemAsync(key);
  setEnabled(result.enabled===true);
 }catch(e){showError(e)}finally{setBusy(false);lock.current=false}}

 if(!projectId)return null;
 return <View style={{gap:8}}><Button label={busy?'Updating alerts…':enabled?'Turn off device alerts':'Enable device alerts'} disabled={busy||!canWrite} secondary onPress={toggle}/>{notice?<Text style={styles.muted}>{notice}</Text>:null}</View>;
}

const money=cents=>'$'+((Number.isSafeInteger(cents)?cents:0)/100).toFixed(2);
const slugPath=slug=>'/api/dj/'+pathSegment(slug,'handle');
const receiptPath=id=>'/api/request-status/'+pathSegment(id,'id');
const statusLabel=state=>({pending:'Pending',accepted:'Accepted',played:'Played',skipped:'Declined',online:'Accepting requests',live:'DJing live · requests paused',offline:'Offline'}[state]||'Unknown');
const showError=e=>Alert.alert('REQUESTDROP',e.message||'Something went wrong.');
const ensureWrite=()=>{if(!canWrite)throw Error('Changes are disabled in this build. Use an approved staging configuration for write testing.');};
const nativeShare=message=>Share.share({message});
function Button({label,onPress,secondary=false,disabled=false}){
 return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={()=>{Haptics.selectionAsync().catch(()=>{});onPress();}} style={({pressed})=>[styles.button,secondary&&styles.secondary,disabled&&styles.disabled,pressed&&styles.pressed]}><Text style={[styles.buttonText,secondary&&styles.secondaryText]}>{label}</Text></Pressable>;
}
function Input({label,...props}){return <View style={styles.field}><Text style={styles.caption}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={C.muted} style={styles.input} {...props}/></View>;}
function Screen({children}){return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>{children}</ScrollView>;}
function Panel({children}){return <View style={styles.panel}>{children}</View>;}
function Head({title,subtitle}){return <View style={styles.heading}><Text style={styles.title} accessibilityRole="header">{title}</Text>{subtitle?<Text style={styles.muted}>{subtitle}</Text>:null}</View>;}
function Brand(){return <Image accessibilityLabel="REQUESTDROP" style={styles.brand} resizeMode="contain" source={require('./assets/requestdrop-header.webp')}/>;}
function Feedback({loading,error,retry}){return loading?<ActivityIndicator accessibilityLabel="Loading" color={C.accent}/>:error?<Panel><Text style={styles.text}>{error}</Text><Button label="Try again" onPress={retry} secondary/></Panel>:null;}
function useLoad(loader,interval=0){
 const [state,set]=useState({loading:true,data:null,error:null,loader:null});const refreshRef=useRef(null);
 useFocusEffect(useCallback(()=>{
  const queue=createRefreshQueue(loader,{onData:data=>set({loading:false,data,error:null,loader}),onError:e=>set(previous=>({loading:false,data:previous.loader===loader&&e.status!==401?previous.data:null,error:e.message,loader}))});
  refreshRef.current=queue.refresh;queue.refresh();
  const foreground=()=>!['background','inactive'].includes(AppState.currentState);
  const timer=interval?setInterval(()=>{if(foreground())queue.refresh(false)},interval):null;
  const subscription=AppState.addEventListener('change',next=>{if(next==='active')queue.refresh();});
  return()=>{queue.dispose();subscription.remove();if(timer)clearInterval(timer);refreshRef.current=null;};
 },[loader,interval]));
 const current=state.loader===loader?state:{loading:true,data:null,error:null};
 return {...current,refresh:()=>refreshRef.current?.()};
}
function Home({navigation}){
 const {session}=useContext(Session);
 const [hasReceipt,setHasReceipt]=useState(false),[privacyAvailable,setPrivacyAvailable]=useState(false);
 useEffect(()=>{let active=true;api('/api/privacy-policy/availability').then(d=>{if(active)setPrivacyAvailable(d.available===true)}).catch(()=>{});return()=>{active=false}},[]);
 useFocusEffect(useCallback(()=>{let active=true;SecureStore.getItemAsync(receiptKey).then(x=>{if(active)setHasReceipt(Boolean(x))}).catch(()=>{});return()=>{active=false}},[]));
 return <Screen><Brand/>{beta?<Panel><Text style={styles.text}>Closed test · Use test accounts and requests only. No real payments.</Text></Panel>:null}<Panel><Text style={styles.kicker}>SCAN • REQUEST • PLAY</Text><Head title="What do you want to hear?" subtitle="Connect with your DJ and make the night yours."/><Button label="Scan a DJ or venue QR code" onPress={()=>navigation.navigate('Scan')}/></Panel><Head title="Explore nightlife"/><Button label="Find a DJ" onPress={()=>navigation.navigate('Directory',{kind:'djs'})} secondary/><Button label="Find a venue" onPress={()=>navigation.navigate('Directory',{kind:'venues'})} secondary/><Button label="Find a business" onPress={()=>navigation.navigate('BusinessDirectory')} secondary/>{hasReceipt?<Button label="My latest request" secondary onPress={async()=>{try{const id=await SecureStore.getItemAsync(receiptKey);if(id)navigation.navigate('Receipt',{id});}catch(e){showError(e)}}}/>:null}<Panel><Head title="DJ dashboard" subtitle="Manage your requests, status and digital business card."/><Button label={session?'Open dashboard':'Sign in with existing account'} onPress={()=>navigation.navigate(session?'Dashboard':'SignIn')}/>{!session?<Button label="Check account deletion" secondary onPress={()=>navigation.navigate('AccountDeletion')}/>:null}</Panel>{(privacyAvailable||releaseChannel)?<><Button label="Privacy policy" secondary onPress={()=>Linking.openURL(origin+'/privacy-policy').catch(showError)}/><Button label="Support" secondary onPress={()=>Linking.openURL(origin+'/support').catch(showError)}/><Button label="Terms and community rules" secondary onPress={()=>Linking.openURL(origin+'/terms').catch(showError)}/></>:null}</Screen>;
}
function Directory({route,navigation}){
 const kind=route.params.kind;
 const [query,setQuery]=useState('');
 const load=useCallback(signal=>api('/api/'+kind,{signal}),[kind]);
 const list=useLoad(load,30000);
 const filtered=(list.data?.[kind]||[]).filter(x=>(x.name+' '+(x.address||'')+' '+(x.slug||'')).toLowerCase().includes(query.trim().toLowerCase()));
 return <View style={styles.listFrame}><Head title={kind==='djs'?'Find a DJ':'Find a venue'} subtitle={kind==='djs'?'Discover DJs and their availability.':'Discover venues and resident DJs.'}/><Input label="Search" value={query} onChangeText={setQuery} placeholder="Search by name"/><Feedback {...list} retry={list.refresh}/><FlatList data={filtered} keyExtractor={x=>kind==='djs'?x.slug:x.id} keyboardShouldPersistTaps="handled" refreshing={list.loading} onRefresh={list.refresh} contentContainerStyle={styles.listContent} ListEmptyComponent={!list.loading&&!list.error?<Text style={styles.muted}>No matching results.</Text>:null} renderItem={({item})=><Pressable accessibilityRole="button" style={styles.panel} onPress={()=>kind==='djs'?navigation.navigate('DJ',{slug:item.slug}):navigation.navigate('Venue',{id:item.id})}><Text style={styles.itemTitle}>{item.name}</Text><Text style={styles.muted}>{kind==='djs'?statusLabel(item.djStatus):item.address}</Text></Pressable>}/></View>
}
function Scan({navigation}){
 const [permission,requestPermission]=useCameraPermissions();const focused=useIsFocused();const locked=useRef(false);const [error,setError]=useState('');
 useFocusEffect(useCallback(()=>{locked.current=false;return()=>{locked.current=true}},[]));
 if(!permission)return <Screen><ActivityIndicator color={C.accent}/></Screen>;
 if(!permission.granted)return <Screen><Head title="Scan QR" subtitle="Camera access is used only to read REQUESTDROP QR codes."/><Button label="Allow camera" onPress={permission.canAskAgain?()=>requestPermission().catch(showError):()=>Linking.openSettings().catch(showError)}/><Button label="Find a DJ instead" onPress={()=>navigation.navigate('Directory',{kind:'djs'})} secondary/></Screen>;
 if(!focused)return null;
 return <View style={styles.cameraFrame}><CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{barcodeTypes:['qr']}} onMountError={()=>setError('Camera unavailable. Go back and use Find a DJ or Find a venue.')} onBarcodeScanned={({data})=>{if(locked.current)return;const target=parseLink(data,origin);if(!target){setError('This QR is not a recognized REQUESTDROP DJ, venue, or business card link.');return;}locked.current=true;Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});navigation.replace(target.type,routeParams(target));}}/><View pointerEvents="none" style={styles.scanTarget}/><View style={styles.scanCaption}><Text style={styles.text}>{error||'Align the QR code in the frame'}</Text></View></View>;
}
const reasonLabels={harassment:'Harassment or bullying',hate:'Hateful abuse',threat:'Threat or violence',sexual:'Sexual or exploitative content',spam:'Spam or scam',impersonation:'Impersonation',other:'Other safety concern'};
function CommunityTerms(){const [available,setAvailable]=useState(false);useEffect(()=>{let active=true;api('/api/moderation/config').then(c=>{if(active)setAvailable(c.available===true)}).catch(()=>{});return()=>{active=false}},[]);return available?<Button label="Read terms and community rules" secondary onPress={()=>Linking.openURL(origin+'/terms').catch(showError)}/>:null;}
function SafetyActions({type,target,token,available,canBlock=true,blockLabel='Block',onBlock}){
 const [enabled,setEnabled]=useState(available===true),[expanded,setExpanded]=useState(false),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');const lock=useRef(false);
 useEffect(()=>{let active=true;if(available!==undefined){setEnabled(available===true);return;}api('/api/moderation/config').then(c=>{if(active)setEnabled(c.available===true)}).catch(()=>{});return()=>{active=false}},[available]);
 async function submit(action){if(lock.current)return;lock.current=true;setBusy(true);try{ensureWrite();const data=await api('/api/moderation/action',{method:'POST',token,body:{action,targetType:type,target,...(!token?{guestKey:await deviceGuestKey()}:{}),...(action==='report'?{category:reason}:{})}});setNotice(data.reported?'Report submitted for review.':'Contact blocked.');if(data.blocked)onBlock?.();setExpanded(false);}catch(e){showError(e)}finally{setBusy(false);lock.current=false;}}
 function block(){Alert.alert('Block contact?','This closes the conversation and prevents future contact from this guest device where possible. It does not change payment records.',[{text:'Cancel',style:'cancel'},{text:'Block',style:'destructive',onPress:()=>submit('block')}]);}
 if(!enabled)return null;
 return <View style={{gap:8}}><Button label={expanded?'Close safety options':'Safety · report'+(canBlock?' or block':'')} secondary onPress={()=>setExpanded(v=>!v)} disabled={busy}/>{expanded?<><Button label="Read community rules" secondary onPress={()=>Linking.openURL(origin+'/community-rules').catch(showError)}/><Button label="Terms of use" secondary onPress={()=>Linking.openURL(origin+'/terms').catch(showError)}/><Text style={styles.muted}>Choose a report reason:</Text>{Object.entries(reasonLabels).map(([id,label])=><Button key={id} label={(reason===id?'✓ ':'')+label} secondary onPress={()=>setReason(id)} disabled={busy}/>)}<Button label="Submit report" disabled={!reason||busy||!canWrite} onPress={()=>submit('report')}/>{canBlock?<Button label={blockLabel} secondary disabled={busy||!canWrite} onPress={block}/>:null}</>:null}{notice?<Text accessibilityLiveRegion="polite" style={styles.muted}>{notice}</Text>:null}</View>;
}
function DJ({route,navigation}){
 const {slug,venueSet}=route.params;
 const load=useCallback(signal=>api(slugPath(slug),{signal}),[slug]);
 const result=useLoad(load,10000);const dj=result.data?.dj;
 return <Screen><Feedback {...result} retry={result.refresh}/>{dj?<><Panel>{dj.photoUrl?.startsWith('/profile-photo/')?<Image style={styles.avatar} source={{uri:origin+dj.photoUrl}} accessibilityLabel={dj.name}/>:null}<Head title={dj.name} subtitle={dj.profile?.headline||'DJ profile'}/><Text style={styles.kicker}>{statusLabel(dj.djStatus)}</Text>{dj.profile?.city?<Text style={styles.muted}>{dj.profile.city}</Text>:null}{dj.profile?.bio?<Text style={styles.text}>{dj.profile.bio}</Text>:null}<Button label="Request a song" disabled={!dj.requestsOpen||!canWrite} onPress={()=>navigation.navigate('NewRequest',{slug,kind:'song',venueSet})}/><Button label="Birthday shout-out" disabled={!dj.requestsOpen||!canWrite} onPress={()=>navigation.navigate('NewRequest',{slug,kind:'birthday',venueSet})} secondary/><Button label="Share DJ profile" onPress={()=>nativeShare(origin+'/q/'+slug).catch(showError)} secondary/><SafetyActions type="dj" target={slug} blockLabel="Block DJ" onBlock={()=>navigation.goBack()}/></Panel><Panel><Head title="Now playing"/>{dj.nowPlaying?.song?<><Text style={styles.itemTitle}>{dj.nowPlaying.song}</Text><Text style={styles.muted}>{dj.nowPlaying.artist}</Text><Text style={styles.caption}>{Date.now()-dj.nowPlaying.updated<180000?'Recently updated':'Last reported track — connection not confirmed'}</Text></>:<Text style={styles.muted}>No track reported.</Text>}</Panel><Panel><Head title="Digital business card"/>{dj.profile?.realName?<Text style={styles.text}>{dj.profile.realName}</Text>:null}{['email','phone','instagram','tiktok','facebook','youtube','website'].filter(k=>dj.profile?.[k]).map(k=><Text key={k} selectable style={styles.muted}>{k}: {dj.profile[k]}</Text>)}</Panel></>:null}</Screen>
}
function Venue({route,navigation}){
 const id=route.params.id;const load=useCallback(signal=>api('/api/venues/'+pathSegment(id,'id'),{signal}),[id]);const result=useLoad(load,15000);const d=result.data;
 const openDj=(dj,venueSet)=>navigation.navigate('DJ',{slug:dj.slug,venueSet});
 return <Screen><Feedback {...result} retry={result.refresh}/>{d?<><Panel><Head title={d.venue.name} subtitle={d.venue.address}/><Button label="Directions" secondary onPress={()=>Linking.openURL('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(d.venue.name+' '+d.venue.address)).catch(showError)}/><Button label="Share venue" secondary onPress={()=>nativeShare(origin+'/venues?venue='+id).catch(showError)}/></Panel><Head title="Playing now"/>{d.active?<Button label={d.active.dj.name} onPress={()=>openDj(d.active.dj,d.active.id)}/>:<Text style={styles.muted}>No active set reported.</Text>}<Head title="Resident DJs"/>{d.roster.map(x=><Button key={x.slug} label={x.name} secondary onPress={()=>openDj(x)}/>)}<Head title="Upcoming sets"/>{d.upcoming.map(set=><Panel key={set.id}><Text style={styles.itemTitle}>{set.dj.name}</Text><Text style={styles.muted}>{new Date(set.start).toLocaleString()}</Text></Panel>)}</>:null}</Screen>;
}
function NewRequest({route,navigation}){
 const {slug,kind,venueSet}=route.params;const [song,setSong]=useState(''),[artist,setArtist]=useState(''),[birthday,setBirthday]=useState(''),[message,setMessage]=useState(''),[guest,setGuest]=useState(''),[busy,setBusy]=useState(false);const sending=useRef(false);const retry=useRef(null);const [already,setAlready]=useState(false);
 useEffect(()=>{setAlready(false);if(kind!=='song'||!canWrite||!song.trim()||!artist.trim())return;const controller=new AbortController();let active=true;const timer=setTimeout(()=>{api('/api/mobile/request-check',{method:'POST',signal:controller.signal,body:{slug,song,artist,venueSet}}).then(r=>{if(active)setAlready(r.alreadyRequested===true)}).catch(()=>{});},800);return()=>{active=false;clearTimeout(timer);controller.abort();}},[song,artist,slug,kind,venueSet]);
 const submit=async()=>{if(sending.current)return;try{ensureWrite();if(kind==='birthday'?(!birthday.trim()||!message.trim()):(!song.trim()||!artist.trim()))throw Error('Complete the required fields.');sending.current=true;setBusy(true);const payload={kind,song,artist,birthdayName:birthday,message,guest,...(venueSet?{venueSet}:{})};const fingerprint=JSON.stringify(payload);if(retry.current?.fingerprint!==fingerprint)retry.current={fingerprint,id:Crypto.randomUUID()};const data=await api('/api/request/'+pathSegment(slug,'handle'),{method:'POST',body:{...payload,clientRequestId:retry.current.id}});pathSegment(data.id,'id');try{await SecureStore.setItemAsync(receiptKey,data.id);}catch{Alert.alert('Request sent','The request was sent but could not be saved on this device.');}navigation.replace('Receipt',{id:data.id});}catch(e){showError(e);}finally{sending.current=false;setBusy(false);}};
 return <Screen><Head title={kind==='birthday'?'Birthday shout-out':'Request a song'} subtitle={'To @'+slug}/><CommunityTerms/>{kind==='birthday'?<Input label="Birthday name" value={birthday} onChangeText={setBirthday} maxLength={80}/>:<><Input label="Song" value={song} onChangeText={setSong} maxLength={120}/><Input label="Artist" value={artist} onChangeText={setArtist} maxLength={120}/><Input label="Your name (optional)" value={guest} onChangeText={setGuest} maxLength={60}/></>}<Input label={kind==='birthday'?'Birthday message':'Message (optional)'} value={message} onChangeText={setMessage} multiline maxLength={250}/>{already?<Panel><Text style={styles.kicker}>This song has already been requested.</Text><Text style={styles.muted}>You can still add your own request and receive your own updates.</Text></Panel>:null}<Button label={busy?'Sending…':already?'Add my request':'Send request'} disabled={busy||!canWrite} onPress={submit}/></Screen>;
}
function Receipt({route}){
 const id=route.params.id;const load=useCallback(signal=>api(receiptPath(id),{signal}),[id]);const list=useLoad(load,5000);const [busy,setBusy]=useState(false);const replyRetry=useRef(null);const replying=useRef(false);
 const react=async reaction=>{if(replying.current)return;replying.current=true;setBusy(true);try{ensureWrite();if(replyRetry.current?.value!==reaction)replyRetry.current={value:reaction,id:Crypto.randomUUID()};await api(receiptPath(id),{method:'PATCH',body:{reaction,clientMessageId:replyRetry.current.id}});replyRetry.current=null;await list.refresh();}catch(e){showError(e);}finally{replying.current=false;setBusy(false);}};
 const d=list.data;
 return <Screen><Feedback {...list} retry={list.refresh}/>{d?<Panel><Head title={d.title} subtitle={statusLabel(d.status)}/>{d.alreadyRequested?<Text style={styles.kicker}>This song has already been requested. Your request was added.</Text>:null}{!d.conversationClosed&&d.replyOpen?<PushPreference scope="guest" id={id}/>:null}{d.message?<Text style={styles.text}>{d.message}</Text>:null}{(d.djReplyEvents||[]).map(r=><Text key={r.id} style={styles.bubble}>{r.text}</Text>)}{d.tipCents>0?<Text style={styles.kicker}>Verified tip: {money(d.tipCents)}</Text>:null}{d.replyOpen?<View style={styles.row}>{['🔥','🙌','💜'].map(x=><Button key={x} label={x} disabled={busy||!canWrite} secondary onPress={()=>react(x)}/>)}</View>:<Text style={styles.muted}>Quick replies are closed.</Text>}<SafetyActions type="request" target={id} available={d.moderationAvailable} blockLabel="Block DJ" onBlock={list.refresh}/></Panel>:null}</Screen>;
}
function SignIn({navigation,route}){
 const {setSession}=useContext(Session);const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false);const sending=useRef(false);
 const [registration,setRegistration]=useState(false),[recovery,setRecovery]=useState(false);
 useEffect(()=>{let active=true;
  api('/api/mobile/registration').then(x=>{if(active)setRegistration(x.available===true)}).catch(()=>{});
  api('/api/recovery/options').then(x=>{if(active)setRecovery(x.channels?.email===true)}).catch(()=>{});
  return()=>{active=false};
 },[]);
 const login=async()=>{if(sending.current)return;try{ensureWrite();sending.current=true;setBusy(true);const d=await api('/api/mobile/login',{method:'POST',body:{identifier:email.trim(),password}});if(!d.token||!d.dj)throw Error('Invalid sign-in response');await SecureStore.setItemAsync(tokenKey,d.token);setPassword('');setSession({token:d.token,dj:d.dj});navigation.replace('Dashboard',route.params?.requestId?{requestId:route.params.requestId}:undefined);}catch(e){showError(e);}finally{sending.current=false;setBusy(false);}};
 return <Screen><Brand/><Head title="Sign in" subtitle="Use your REQUESTDROP DJ account."/><Input label="Email or username" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoCorrect={false}/><Input label="Password" value={password} onChangeText={setPassword} secureTextEntry maxLength={128}/><Button label={busy?'Signing in…':'Sign in'} disabled={busy||!canWrite||!email.trim()||!password} onPress={login}/>{registration?<Button label="Create a DJ account" secondary disabled={busy||!canWrite} onPress={()=>navigation.navigate('Registration')}/>:null}{recovery?<Button label="Forgot password?" secondary disabled={busy||!canWrite} onPress={()=>navigation.navigate('PasswordRecovery')}/>:null}</Screen>
}
function Registration({navigation}){
 const {setSession}=useContext(Session);
 const [email,setEmail]=useState(''),[name,setName]=useState(''),[slug,setSlug]=useState(''),[code,setCode]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[sent,setSent]=useState(false),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);const sending=useRef(false);
 const run=async finish=>{if(sending.current)return;try{ensureWrite();sending.current=true;setBusy(true);
  if(!finish){const d=await api('/api/mobile/signup/start',{method:'POST',body:{email:email.trim()}});setNotice(d.message);setSent(true);setCode('');return;}
  if(password!==confirm)throw Error('Passwords do not match.');
  const d=await api('/api/mobile/signup/finish',{method:'POST',body:{email:email.trim(),name:name.trim(),slug:slug.trim(),password,code:code.trim()}});
  if(!d.token||!d.dj)throw Error('Unexpected account response. Try signing in with your email and password.');
  await SecureStore.setItemAsync(tokenKey,d.token);setPassword('');setConfirm('');setCode('');setSession({token:d.token,dj:d.dj});navigation.replace('Dashboard');
 }catch(e){showError(e)}finally{sending.current=false;setBusy(false)}};
 return <Screen><Brand/><Head title="Create a DJ account" subtitle="Verify your email to use the same account on the app and website."/><CommunityTerms/><Input label="Email" value={email} onChangeText={v=>{setEmail(v);setSent(false);setCode('');setNotice('')}} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!busy} maxLength={254}/><Button label={busy?'Please wait…':sent?'Resend verification code':'Send verification code'} secondary={sent} disabled={busy||!canWrite||!email.trim()} onPress={()=>run(false)}/>{sent?<><Text style={styles.muted}>{notice} The code expires in 10 minutes.</Text><Input label="8-digit verification code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={8} editable={!busy}/><Input label="DJ name" value={name} onChangeText={setName} maxLength={70} editable={!busy}/><Input label="Public username" value={slug} onChangeText={setSlug} autoCapitalize="none" autoCorrect={false} maxLength={35} editable={!busy}/><Input label="Password (at least 8 characters)" value={password} onChangeText={setPassword} secureTextEntry maxLength={128} editable={!busy}/><Input label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry maxLength={128} editable={!busy}/><Button label={busy?'Creating account…':'Finish'} disabled={busy||!canWrite||code.length!==8||!name.trim()||!slug.trim()||password.length<8||password!==confirm} onPress={()=>run(true)}/></>:null}<Button label="Already have an account? Sign in" secondary disabled={busy} onPress={()=>navigation.goBack()}/></Screen>;
}
function PasswordRecovery({navigation}){
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[sent,setSent]=useState(false),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);const sending=useRef(false);
 async function submit(finish){if(sending.current)return;try{ensureWrite();sending.current=true;setBusy(true);
  if(finish&&password!==confirm)throw Error('Passwords do not match.');
  const d=await api('/api/recovery/'+(finish?'finish':'start'),{method:'POST',body:{channel:'email',identifier:email.trim(),...(finish?{code,password}:{})}});
  if(!finish){setSent(true);setCode('');setNotice(d.message);return;}
  setPassword('');setConfirm('');setCode('');Alert.alert('Password reset',d.message,[{text:'Sign in',onPress:()=>navigation.goBack()}]);
 }catch(e){showError(e)}finally{sending.current=false;setBusy(false)}}
 return <Screen><Brand/><Head title="Reset your password" subtitle="Use the verified recovery email saved to your DJ account."/><Input label="Verified email" value={email} onChangeText={v=>{setEmail(v);setSent(false);setCode('');setNotice('')}} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} editable={!busy}/><Button label={busy?'Please wait…':sent?'Resend code':'Send reset code'} disabled={busy||!canWrite||!email.trim()} onPress={()=>submit(false)}/>{sent?<><Text style={styles.muted}>{notice}</Text><Input label="8-digit reset code" value={code} onChangeText={setCode} maxLength={8} keyboardType="number-pad" editable={!busy}/><Input label="New password" value={password} onChangeText={setPassword} secureTextEntry maxLength={128} editable={!busy}/><Input label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry maxLength={128} editable={!busy}/><Button label="Reset password" disabled={busy||!canWrite||code.length!==8||password.length<8||password!==confirm} onPress={()=>submit(true)}/></>:null}<Button label="Return to sign in" secondary disabled={busy} onPress={()=>navigation.goBack()}/></Screen>;
}
function RecoveryEmail({navigation}){
 const {session}=useContext(Session);const token=session?.token;
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[details,setDetails]=useState(null);const sending=useRef(false);
 useEffect(()=>{let active=true;if(token)api('/api/recovery/setup',{token}).then(d=>{if(active)setDetails(d)}).catch(e=>{if(active)setNotice(e.message)});return()=>{active=false}},[token]);
 async function submit(verify){if(sending.current)return;try{ensureWrite();if(!token)throw Error('Sign in required.');sending.current=true;setBusy(true);
  const d=await api('/api/recovery/'+(verify?'verify-contact':'setup'),{method:'POST',token,body:verify?{code}:{channel:'email',contact:email.trim(),password}});
  setNotice(d.message);if(!verify){setCode('');setSent(true);setPassword('');return;}
  setCode('');setPassword('');setSent(false);setEmail('');setDetails(await api('/api/recovery/setup',{token}));
 }catch(e){showError(e)}finally{sending.current=false;setBusy(false)}}
 if(!token)return <Screen><Head title="Recovery email" subtitle="Sign in to manage your recovery contact."/><Button label="Sign in" onPress={()=>navigation.replace('SignIn')}/></Screen>;
 return <Screen><Head title="Recovery email" subtitle="Verify an email you control so you can reset your DJ password."/>{details?.contacts?.email?<Text style={styles.text}>Verified email: {details.contacts.email}</Text>:null}{notice?<Text style={styles.muted}>{notice}</Text>:null}{details?.channels?.email===true?<>{!sent?<><Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" maxLength={254} editable={!busy}/><Input label="Current password" value={password} onChangeText={setPassword} secureTextEntry maxLength={128} editable={!busy}/><Button label={busy?'Sending…':'Send verification code'} disabled={busy||!canWrite||!email.trim()||!password} onPress={()=>submit(false)}/></>:<><Input label="8-digit verification code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={8} editable={!busy}/><Button label="Verify email" disabled={busy||!canWrite||code.length!==8} onPress={()=>submit(true)}/><Button label="Start over" secondary disabled={busy} onPress={()=>{setSent(false);setCode('');setNotice('')}}/></>}</>:details?<Text style={styles.muted}>Email verification is unavailable on this environment.</Text>:!notice?<ActivityIndicator color={C.accent}/>:null}</Screen>;
}
function Dashboard({navigation,route}){
 const {session,setSession}=useContext(Session);const token=session?.token;const [busy,setBusy]=useState(false);
 const load=useCallback(async signal=>{if(!token)throw Error('Sign in required');const me=await api('/api/mobile/me',{token,signal});const activity=await api('/api/requests',{token,signal});return {dj:me.dj,accountDeletionAvailable:me.accountDeletionAvailable===true,...activity};},[token]);const result=useLoad(load,5000);const [filter,setFilter]=useState('pending');const [declining,setDeclining]=useState(null);const [expanded,setExpanded]=useState({});const lock=useRef(false);const replyRetry=useRef(null);
 const mutate=async(path,body)=>{if(lock.current)return;lock.current=true;setBusy(true);try{ensureWrite();let payload=body;if(path.endsWith('/quick-reply')){const fingerprint=path+':'+body.reply;if(replyRetry.current?.fingerprint!==fingerprint)replyRetry.current={fingerprint,id:Crypto.randomUUID()};payload={...body,clientMessageId:replyRetry.current.id};}await api(path,{method:'PATCH',token,body:payload});if(path.endsWith('/quick-reply'))replyRetry.current=null;await result.refresh();}catch(e){showError(e);}finally{lock.current=false;setBusy(false);}};
 async function logout(){
  if(lock.current)return;lock.current=true;setBusy(true);
  try{
   try{await api('/api/mobile/logout',{method:'POST',token});}catch(e){if(e.status!==401)throw e;}
   await SecureStore.deleteItemAsync(tokenKey);setSession(null);navigation.popToTop();
  }catch(e){showError(e);}finally{lock.current=false;setBusy(false);}
 }
 const d=result.data;useEffect(()=>{const target=route.params?.requestId&&d?.requests?.find(r=>r.id===route.params.requestId);if(target){setFilter(target.status);setExpanded(x=>({...x,[target.songGroupId||target.id]:true}));}},[route.params?.requestId,d?.requests?.find(r=>r.id===route.params?.requestId)?.status]);
 if(!session)return <Screen><Button label="Sign in" onPress={()=>navigation.replace('SignIn')}/></Screen>;
 const groups=new Map();for(const r of d?.requests?.filter(x=>x.status===filter)||[]){const key=r.songGroupId||r.id;const existing=groups.get(key)||[];existing.push(r);groups.set(key,existing);}const visible=[...groups.values()].flatMap(group=>group.length===1||expanded[group[0].songGroupId||group[0].id]?group:[]);
 return <Screen><Feedback {...result} retry={result.refresh}/>{d?<><Panel><Head title={d.dj.name} subtitle={statusLabel(d.dj.djStatus)}/><PushPreference scope="dj" id={d.dj.id} token={token}/><View style={styles.row}>{['online','live','offline'].map(s=><Button key={s} label={s==='live'?'DJing live':s==='online'?'Online':'Offline'} secondary={d.dj.djStatus!==s} disabled={busy||!canWrite} onPress={()=>mutate('/api/me',{expectedProfileId:d.dj.id,djStatus:s})}/>)}</View><Button label="Edit digital business card" onPress={()=>navigation.navigate('Profile',{dj:d.dj})} secondary/><Button label="Share profile / QR link" onPress={()=>nativeShare(origin+'/q/'+d.dj.slug).catch(showError)} secondary/></Panel><Panel><Head title="Tips"/><Text style={styles.itemTitle}>{money(d.tipSummary?.verifiedCents)} confirmed checkout</Text><Text style={styles.caption}>Gross receipts, not verified payouts.</Text><Text style={styles.muted}>{money(d.tipSummary?.manualCents)} manually recorded (not verified)</Text>{d.tipSummary?.recent?.map(t=><Text style={styles.caption} key={t.id}>{money(t.cents)} · {t.verified?'Verified':'Unverified'} · {new Date(t.created).toLocaleDateString()}</Text>)}</Panel><Head title="Request queue"/><View style={styles.row}>{['pending','accepted','played','skipped'].map(s=><Button key={s} label={statusLabel(s)} secondary={filter!==s} onPress={()=>setFilter(s)}/>)}</View>{[...groups.entries()].filter(([,group])=>group.length>1).map(([key,group])=><Panel key={key+'-group'}><Text style={styles.itemTitle}>{group[0].song} — {group[0].artist}</Text><Text style={styles.kicker}>{group.length} guests requested this song</Text><Text style={styles.muted}>{money(group.reduce((total,r)=>total+(r.tipCents||0),0))} verified tips across requests</Text><Button label={expanded[key]?'Hide individual requests':'View individual requests'} secondary onPress={()=>setExpanded(x=>({...x,[key]:!x[key]}))}/></Panel>)}{visible.map(r=><Panel key={r.id} ><Text style={styles.itemTitle}>{r.kind==='birthday'?'Birthday: '+r.birthdayName:r.song+' — '+r.artist}</Text>{r.songAlreadyRequested?<Text style={styles.caption}>Also requested by another guest.</Text>:null}{r.message?<Text style={styles.text}>{r.message}</Text>:null}{r.tipCents>0?<Text style={styles.kicker}>{money(r.tipCents)} verified tip</Text>:null}{r.recordedTipCents>0?<Text style={styles.muted}>{money(r.recordedTipCents)} manually recorded</Text>:null}{r.guestReactionEvents?.map(v=><Text style={styles.bubble} key={v.id}>Guest {v.value}</Text>)}<View style={styles.row}><Button label="Accept" disabled={busy||!canWrite} onPress={()=>mutate('/api/requests/'+r.id,{status:'accepted'})}/><Button label="Played" secondary disabled={busy||!canWrite} onPress={()=>mutate('/api/requests/'+r.id,{status:'played'})}/><Button label="Decline" secondary disabled={busy||!canWrite} onPress={()=>setDeclining(declining===r.id?null:r.id)}/></View>{declining===r.id?<View style={styles.row}>{(d.passReasons?.[r.kind==='birthday'?'birthday':'song']||[]).map(reason=><Button key={reason.id} label={reason.label} disabled={busy||!canWrite} secondary onPress={()=>{setDeclining(null);mutate('/api/requests/'+r.id,{status:'skipped',passReason:reason.id})}}/>)}<Button label="Cancel" secondary onPress={()=>setDeclining(null)}/></View>:null}{Date.now()-r.created<86400000?<View style={styles.row}>{Object.entries(d.quickReplies||{}).filter(([k])=>k!=='mic-soon'||r.kind==='birthday').map(([k,label])=><Button key={k} label={label} secondary disabled={busy||!canWrite} onPress={()=>mutate('/api/requests/'+r.id+'/quick-reply',{reply:k})}/>)}</View>:null}<SafetyActions type="request" target={r.id} token={token} available={d.moderationAvailable} blockLabel={r.tableStationId?'Block station':'Block guest'} onBlock={result.refresh}/></Panel>)}{!d.requests.some(x=>x.status===filter)?<Text style={styles.muted}>No {statusLabel(filter).toLowerCase()} requests.</Text>:null}</>:null}<Button label="Recovery email" secondary disabled={!canWrite} onPress={()=>navigation.navigate('RecoveryEmail')}/>{d?.accountDeletionAvailable?<Button label="Account deletion" secondary onPress={()=>navigation.navigate('AccountDeletion')}/>:null}<Button label="Sign out of this device" secondary disabled={busy} onPress={logout}/></Screen>;
}
function AccountDeletion({navigation}){
 const {session,setSession}=useContext(Session);const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState(null),[reference,setReference]=useState('');const lock=useRef(false);
 const receiptKey=keys.deletion;
 useEffect(()=>{SecureStore.getItemAsync(receiptKey).then(value=>{if(value)setReference(value)}).catch(()=>{});},[]);
 async function clearSession(djId){
  setSession(null);await Promise.allSettled([SecureStore.deleteItemAsync(tokenKey),...(djId?[SecureStore.deleteItemAsync(keys.push('dj',djId))]:[])]);
 }
 async function submit(){if(lock.current)return;lock.current=true;setBusy(true);let ref='';try{
  ensureWrite();if(!session)throw Error('Sign in required.');
  ref=Array.from(Crypto.getRandomBytes(24),n=>n.toString(16).padStart(2,'0')).join('');
  setReference(ref);await SecureStore.setItemAsync(receiptKey,ref);
  const result=await api('/api/mobile/account-deletion',{method:'POST',token:session.token,body:{expectedAccountId:session.dj.id,password,confirmation,reference:ref}});
  if(!['completed','pending_provider'].includes(result.request?.status)||result.request?.id!==ref)throw Error('Deletion was not confirmed. Check your private reference.');
  setReceipt(result.request);setConfirmation('');await clearSession(session.dj.id);
 }catch(e){showError(e);}finally{setPassword('');lock.current=false;setBusy(false);}}
 async function check(){
  if(lock.current||!reference)return;lock.current=true;setBusy(true);try{
    const result=await api('/api/account/deletion-status',{method:'POST',body:{reference}});
    if(result.request?.id!==reference)throw Error('Deletion status could not be verified.');
    setReceipt(result.request);
    if(session){try{await api('/api/mobile/me',{token:session.token});}catch(error){if(error.status===401)await clearSession(session.dj.id);}}
    // A previous reference may belong to another account on the device, so
    // do not sign out a current session just because a receipt exists.
  }catch(e){showError(e);}finally{lock.current=false;setBusy(false);}
 }
 const done=receipt?.status==='completed',pending=receipt?.status==='pending_provider';
 return <Screen><Head title={session?'Permanently delete account':done?'Account deletion completed':pending?'Account removed':'Check account deletion'} subtitle={session?'This permanently removes your current REQUESTDROP account, profile, requests and sign-in access. Financial records may be retained as required.':done?'Your REQUESTDROP account has been deleted.':pending?'Your account and sign-in data were removed. Linked payment cleanup remains pending. Check your reference for confirmation.':'This permanently removes the REQUESTDROP account and associated profile, requests and sign-in access. Some financial or independently held provider records may be retained as required.'}/>
 {session?<><Input label="Current password" value={password} onChangeText={setPassword} secureTextEntry maxLength={128}/><Input label="Type DELETE to confirm" value={confirmation} onChangeText={setConfirmation} autoCapitalize="characters" autoCorrect={false}/><Button label={busy?'Submitting…':'Permanently delete account'} disabled={!canWrite||busy||!password||confirmation!=='DELETE'} onPress={submit}/></>:null}
 <Panel>{session&&(done||pending)?<Text style={styles.text}>{done?"Previous deletion completed.":"Previous payment-link cleanup pending."}</Text>:null}<Input label="Private deletion reference" value={reference} onChangeText={setReference} maxLength={48} autoCapitalize="none" autoCorrect={false}/><Button label="Check deletion status" secondary disabled={busy||!/^[a-f0-9]{48}$/.test(reference)} onPress={check}/></Panel>
 <Button label="DJ or business account deletion on the web" secondary onPress={()=>Linking.openURL(origin+'/account-deletion').catch(showError)}/><Button label="Return home" secondary onPress={()=>navigation.popToTop()}/></Screen>;
}
function Profile({route,navigation}){
 const {session}=useContext(Session);const dj=route.params.dj;const [name,setName]=useState(dj.name),[profile,setProfile]=useState({...dj.profile}),[busy,setBusy]=useState(false);
 const save=async()=>{if(busy)return;setBusy(true);try{ensureWrite();if(session?.dj.id!==dj.id)throw Error('Only the profile owner can edit this card.');await api('/api/me',{method:'PATCH',token:session.token,body:{expectedProfileId:dj.id,name,profile}});navigation.goBack();}catch(e){showError(e);}finally{setBusy(false);}};
 return <Screen><Head title="Edit your business card"/><Input label="DJ name" value={name} maxLength={70} onChangeText={setName}/>{['realName','headline','city','bio','email','phone','instagram','tiktok','facebook','youtube','website'].map(k=><Input key={k} label={k} maxLength={k==='bio'?500:160} value={profile[k]||''} onChangeText={v=>setProfile(p=>({...p,[k]:v}))} autoCapitalize={['email','instagram','tiktok','facebook','youtube','website'].includes(k)?'none':'sentences'}/>)}<Button label={busy?'Saving…':'Save profile'} disabled={busy||!canWrite} onPress={save}/></Screen>;
}
function BusinessDirectory({navigation}){
 const load=useCallback(signal=>api('/api/business-card/directory',{signal}),[]);const result=useLoad(load);
 return <Screen><Head title="Business directory"/><Feedback {...result} retry={result.refresh}/>{result.data?.cards?.map(c=><Button key={c.slug} label={c.name} secondary onPress={()=>navigation.navigate('Business',{slug:c.slug})}/>)}</Screen>
}
function Business({route}){
 const slug=route.params.slug;const load=useCallback(signal=>api('/api/business-card/card/'+pathSegment(slug,'handle'),{signal}),[slug]);const result=useLoad(load);
 const c=result.data?.card;return <Screen><Feedback {...result} retry={result.refresh}/>{c?<Panel><Head title={c.name} subtitle={c.headline}/>{['ownerName','city','email','phone','website','bio'].filter(k=>c[k]).map(k=><Text selectable style={styles.text} key={k}>{c[k]}</Text>)}<SafetyActions type="business" target={slug} canBlock={false}/></Panel>:null}</Screen>
}
export default function App(){
 const [session,setSession]=useState(null);const [loaded,setLoaded]=useState(false);
 useEffect(()=>{let active=true;(async()=>{try{const token=await SecureStore.getItemAsync(tokenKey);if(token){try{const me=await api('/api/mobile/me',{token});if(active)setSession({token,dj:me.dj});}catch(e){if(e.status===401)await SecureStore.deleteItemAsync(tokenKey);}}}finally{if(active)setLoaded(true);}})().catch(()=>{if(active)setLoaded(true)});return()=>{active=false}},[]);
 const navigation=useRef(null),sessionRef=useRef(null),inbox=useRef(null),pendingLink=useRef(null);
 sessionRef.current=session;if(!inbox.current)inbox.current=createPushInbox();
 const flushPush=useCallback(()=>{
  if(!navigation.current?.isReady())return false;
  try{const consumed=inbox.current.drain((name,params)=>navigation.current.navigate(name,params),Boolean(sessionRef.current));if(consumed)Notifications.clearLastNotificationResponseAsync().catch(()=>{});return consumed;}catch{return false}
 },[]);
 const openPush=useCallback(response=>{inbox.current.offer(response);return flushPush();},[flushPush]);
 useEffect(()=>{const sub=Notifications.addNotificationResponseReceivedListener(openPush);return()=>sub.remove()},[openPush]);
 const openLink=useCallback(url=>{const t=parseDeepLink(url,origin);if(!t)return;if(!navigation.current?.isReady()){pendingLink.current=t;return;}navigation.current.navigate(t.type,routeParams(t));},[]);
 useEffect(()=>{const sub=Linking.addEventListener('url',e=>openLink(e.url));return()=>sub.remove()},[openLink]);
 const ready=useCallback(()=>{
  flushPush();
  Promise.all([Linking.getInitialURL().catch(()=>null),Notifications.getLastNotificationResponseAsync().catch(()=>null)]).then(([url,response])=>{
   if(response)openPush(response);
   if(!inbox.current.hasDelivered()){
    const target=pendingLink.current||parseDeepLink(url,origin);
    if(target)navigation.current?.navigate(target.type,routeParams(target));
   }
   pendingLink.current=null;
  });
 },[flushPush,openPush]);
 if(!loaded)return <View style={styles.splash}><Brand/><ActivityIndicator color={C.accent}/></View>;
 return <SafeAreaProvider><Session.Provider value={{session,setSession}}><StatusBar barStyle="light-content"/><NavigationContainer ref={navigation} theme={{...DarkTheme,colors:{...DarkTheme.colors,background:C.bg,card:C.bg,text:C.text,border:C.border,primary:C.accent}}} onReady={ready}><Stack.Navigator screenOptions={{headerTintColor:C.text,headerStyle:{backgroundColor:C.bg},headerBackTitle:'Back',contentStyle:{backgroundColor:C.bg}}}><Stack.Screen name="Home" component={Home} options={{headerTitle:'REQUESTDROP'}}/><Stack.Screen name="Directory" component={Directory} options={{title:'Discover'}}/><Stack.Screen name="Scan" component={Scan}/><Stack.Screen name="DJ" component={DJ} options={{title:'DJ profile'}}/><Stack.Screen name="Venue" component={Venue}/><Stack.Screen name="NewRequest" component={NewRequest} options={{title:'Request'}}/><Stack.Screen name="Receipt" component={Receipt} options={{title:'Request status'}}/><Stack.Screen name="SignIn" component={SignIn} options={{title:'Sign in'}}/><Stack.Screen name="Registration" component={Registration} options={{title:'Create account'}}/><Stack.Screen name="PasswordRecovery" component={PasswordRecovery} options={{title:'Password recovery'}}/><Stack.Screen name="RecoveryEmail" component={RecoveryEmail} options={{title:'Recovery email'}}/><Stack.Screen name="Dashboard" component={Dashboard} options={{title:'DJ dashboard'}}/><Stack.Screen name="AccountDeletion" component={AccountDeletion} options={{title:'Account deletion'}}/><Stack.Screen name="Profile" component={Profile} options={{title:'Digital business card'}}/><Stack.Screen name="BusinessDirectory" component={BusinessDirectory} options={{title:'Find a business'}}/><Stack.Screen name="Business" component={Business} options={{title:'Business card'}}/></Stack.Navigator></NavigationContainer></Session.Provider></SafeAreaProvider>;
}
const styles=StyleSheet.create({splash:{flex:1,backgroundColor:C.bg,justifyContent:'center',alignItems:'center'},content:{padding:20,gap:14,paddingBottom:40,width:'100%',maxWidth:680,alignSelf:'center'},listFrame:{flex:1,padding:20,width:'100%',maxWidth:900,alignSelf:'center'},listContent:{gap:12,paddingBottom:25},brand:{height:104,width:'100%',marginBottom:6},panel:{backgroundColor:C.panel,borderWidth:1,borderColor:C.border,borderRadius:22,padding:18,gap:12},heading:{gap:6,marginVertical:5},title:{fontSize:30,fontWeight:'800',color:C.text,letterSpacing:-0.7},itemTitle:{color:C.text,fontSize:19,fontWeight:'700'},text:{color:C.text,fontSize:16,lineHeight:23},muted:{color:C.muted,fontSize:15,lineHeight:21},caption:{color:C.muted,fontSize:13,lineHeight:19},kicker:{color:C.accent,fontWeight:'800',letterSpacing:.4,fontSize:13},button:{minHeight:48,justifyContent:'center',alignItems:'center',backgroundColor:C.accent,borderRadius:14,paddingVertical:12,paddingHorizontal:16},secondary:{backgroundColor:'#120a18',borderWidth:1,borderColor:C.border},pressed:{opacity:.78},disabled:{opacity:.45},buttonText:{color:C.deep,fontSize:15,fontWeight:'800',textAlign:'center'},secondaryText:{color:C.text},field:{gap:6,marginVertical:4},input:{color:C.text,backgroundColor:'#0b060e',borderWidth:1,borderColor:C.border,padding:14,minHeight:48,fontSize:16,borderRadius:12},row:{flexDirection:'row',flexWrap:'wrap',gap:8},avatar:{width:96,height:96,borderRadius:48,alignSelf:'center',borderColor:C.accent,borderWidth:2},bubble:{backgroundColor:'#34113e',color:C.text,padding:12,borderRadius:12,fontSize:16},cameraFrame:{flex:1,justifyContent:'center',alignItems:'center'},scanTarget:{width:'76%',aspectRatio:1,borderRadius:30,borderWidth:4,borderColor:C.accent,maxWidth:350},scanCaption:{position:'absolute',bottom:40,backgroundColor:C.bg,padding:16,borderRadius:12,maxWidth:'92%'}});
