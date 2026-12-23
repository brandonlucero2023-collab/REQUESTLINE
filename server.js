const moderation=require('./moderation');
const stripeTips = require('./stripe-tip-alerts');
const {handleBusinessCard} = require('./business-card');
const {emailInUse,universalLogin}=require('./universal-account');
const {handleVenueConnect,resolveTableRequest}=require('./venue-connect');
const {bearerToken,stripeCheckoutKey,stripeCheckoutHost,paymentKeys,managedCheckoutOwner,manualCheckoutConflict,publicManualLink,createLoginLimiter}=require('./security');
const loginLimiter=createLoginLimiter();
const deletion=require('./account-deletion');
const deletionIntake=deletion.createDeletionIntake();
const deletionEnabled=()=>process.env.REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED==='true';
const providerDeletionEnabled=()=>process.env.REQUESTDROP_ACCOUNT_DELETION_PROVIDER_CLEANUP_ENABLED==='true';
const {createPhonePush, pushEndpoint, validatedSubscription} = require('./phone-push');
const {handleSchedule}=require('./dj-schedule');
const {normalizeHandle, findByHandle, changeHandle} = require('./dj-handles');
const {createScanStore, bestEffort} = require('./dj-qr-scans');
const {trackPreview} = require('./track-preview');
const {formatNowPlaying} = require('./track-display');
const {searchAbcVenues, listingIdentity, browseCaliforniaVenues} = require('./abc-venues');
const {handleVenues, venueForRequest, listVenues, findVenue, featuredVenues} = require('./venues');
const {handleDirections} = require('./venue-directions');
const {handleVenueLogoAdmin} = require('./venue-logos');
const {handleRecovery, makePasswordHash, verifyPassword, normalizeAccountEmail, findEmailAccount} = require('./account-recovery');
const {appendReplyEvent, passReasons, guestOutcome, quickReplies, guestReactions, requestReplyLifetime} = require('./request-outcomes');
const {smsAvailable, smsLifetime, smsRateWindow, smsNumber, smsRateKey, excludeSmsDetails, sendAcceptedText, sendText} = require('./request-sms');
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=Number(process.env.PORT||3000),FILE=process.env.DATA_FILE||path.join(__dirname,'data.json');
let db={djs:[],requests:[],bookings:[],announcements:[]};try{db=JSON.parse(fs.readFileSync(FILE,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e};db.bookings ||= [];db.announcements ||= [];
const pool=process.env.DATABASE_URL?new (require('pg').Pool)({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:true,ca:[...require('tls').rootCertificates,"-----BEGIN CERTIFICATE-----\nMIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL\nBQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l\ndyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh\nc2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow\nazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD\nYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug\nUm9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW\nQyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q\nDmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2\nGtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi\ncvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4\nO4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt\nNaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX\nuXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt\naUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU\ntVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b\nVW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6\njB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx\nCea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2\nCMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P\no/bKiIz+Fq8=\n-----END CERTIFICATE-----"]},max:2,connectionTimeoutMillis:10000}):null;
const djQrScans = createScanStore({pool, file: FILE + '.dj-qr-counts.json'});
const phonePush = createPhonePush({pool, file: FILE + '.phone-push.json'});
const lastDJText = new Map();

function verifiedDJPhone(dj) {
  return smsNumber(dj.recoveryContacts?.sms);
}

function djTextState(dj) {
  const phone = verifiedDJPhone(dj);
  return {available: smsAvailable, verified: Boolean(phone), enabled: Boolean(phone && dj.requestTextPhone === phone)};
}

function notifyDJByText(dj, kind) {
  const phone = verifiedDJPhone(dj);
  if (!smsAvailable || !phone || dj.requestTextPhone !== phone) return;
  const now = Date.now();
  if (now - (lastDJText.get(dj.id) || 0) < 60000) return;
  lastDJText.set(dj.id, now);
  const title = kind === 'birthday' ? 'New birthday shout-out.' : 'New song request.';
  void sendText(phone, 'REQUESTDROP: ' + title + ' Open your Guest Queue. Reply STOP to opt out.');
}

async function save(state=db){if(pool){await pool.query('UPDATE requestline_private.app_state SET payload=$1::jsonb WHERE id=1',[JSON.stringify(state)]);return;}fs.mkdirSync(path.dirname(FILE),{recursive:true});fs.writeFileSync(FILE+'.tmp',JSON.stringify(state,null,2),{mode:0o600});fs.renameSync(FILE+'.tmp',FILE)}
const token=()=>crypto.randomBytes(24).toString('hex');
const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
const body=async (req, limit=20000)=>{let s='';for await(const b of req){s+=b;if(s.length>limit)throw Error('Payload too large')}return JSON.parse(s||'{}')};
const {findMobileSession,issueMobileSession,revokeMobileSession}=require('./mobile-session');
const mobileEnabled=()=>process.env.REQUESTDROP_MOBILE_ENABLED==='true';
const {registrationEmailAvailable,sendRegistrationCode}=require('./account-recovery');
const registration=require('./native-registration').createRegistration({deliver:sendRegistrationCode});
const registrationEnabled=()=>mobileEnabled()&&process.env.REQUESTDROP_NATIVE_SIGNUP_ENABLED==='true'&&registrationEmailAvailable();
const mobilePush=require('./mobile-push');
const {matchesActiveSong}=require('./request-dedup');
const mobilePushEnabled=()=>mobileEnabled()&&process.env.REQUESTDROP_NATIVE_PUSH_ENABLED==='true'&&Boolean(process.env.REQUESTDROP_EXPO_ACCESS_TOKEN);
const withMobilePush=(state,event)=>mobilePushEnabled()?mobilePush.enqueue(state,event):state;
const mobileSession=req=>mobileEnabled()?findMobileSession(db,bearerToken(req.headers.authorization)):null;
const auth=req=>{const t=bearerToken(req.headers.authorization);return t?(db.djs.find(d=>d.token===t)||mobileSession(req)?.dj):undefined;};

// Stripe Connect is deliberately disabled until the platform credentials and rollout flag are configured.
// Account IDs and generated tip links are stored only on the authenticated DJ's private record.
const stagingOnly=process.env.REQUESTDROP_STAGING_ONLY==='true';
const connectOrigin=stagingOnly?(process.env.REQUESTDROP_STAGING_ORIGIN?require('./mobile/src/release.cjs').validateChannel('closed-test',process.env.REQUESTDROP_STAGING_ORIGIN):'https://staging.invalid'):'https://requestdrop.us';
const connectApiKey = (process.env.STRIPE_SECRET_KEY || process.env.REQUESTLINECONNECT || '').trim();
let connectCredentialVerified = false;
function connectAvailable() {
  return process.env.REQUESTLINE_CONNECT_ENABLED === 'true' && connectCredentialVerified;
}
async function verifyConnectCredential() {
  if (process.env.REQUESTLINE_CONNECT_ENABLED !== 'true') return;
  if (!/^(sk|rk)_live_/.test(connectApiKey)) {
    console.warn('REQUESTDROP Connect: live secret credential missing or invalid format');
    return;
  }
  try {
    const platform = await connectStripe('/v1/account');
    if (platform.id !== 'acct_1UiVbqCCF6otbTXY') {
      console.warn('REQUESTDROP Connect: credential belongs to a different Stripe account');
      return;
    }
    await connectStripe('/v1/accounts?limit=1');
    connectCredentialVerified = true;
    console.log('REQUESTDROP Connect: live Stripe credential verified; account read access confirmed');
  } catch {
    console.warn('REQUESTDROP Connect: credential or Connect account read access could not be verified');
  }
}
async function connectStripe(endpoint, {method='GET', data, account, idempotency}={}) {
  const v2 = endpoint.startsWith('/v2/');
  const headers = {Authorization: 'Bearer ' + connectApiKey, 'Stripe-Version':'2026-11-18.endive'};
  if (account) headers['Stripe-Account'] = account;
  if (idempotency) headers['Idempotency-Key'] = idempotency;
  if (data) headers['Content-Type'] = v2 ? 'application/json' : 'application/x-www-form-urlencoded';
  const response = await fetch('https://api.stripe.com' + endpoint, {method, headers, body:data ? (v2 ? JSON.stringify(data) : new URLSearchParams(data)) : undefined, signal:AbortSignal.timeout(12000)});
  const result = await response.json();
  if (!response.ok) {
    const error = new Error('Stripe could not complete the operation');
    const code = result?.error?.code || result?.error?.type || 'unknown';
    error.stripeCode = /^[a-z0-9_]{1,100}$/.test(code) ? code : 'unknown';
    const operation = endpoint.split('?')[0].replace(/acct_[A-Za-z0-9]+/g,'[account]').replace(/plink_[A-Za-z0-9]+/g,'[link]');
    const requestId = response.headers.get('request-id') || '';
    error.stripeRequestId = /^req_[A-Za-z0-9]+$/.test(requestId) ? requestId : '';
    error.stripeStatus = response.status;
    error.stripeOperation = operation;
    const param = String(result?.error?.param || '');
    const safeParam = /^[A-Za-z0-9_.\[\]-]{1,120}$/.test(param) ? param : '';
    const description = String(result?.error?.message || '');
    error.stripeCategory = /complete your platform profile|signed up for connect|register your platform|activate.*(?:connect|platform)|platform.*(?:not registered|not activated)/i.test(description) ? 'platform_registration' :
      /permission|not authorized|not allowed to access/i.test(description) ? 'permission' :
      /capabilit|controller/i.test(description) ? 'account_configuration' :
      /idempotency/i.test(description) ? 'idempotency' : 'other';
    console.warn('REQUESTDROP Connect API:',method,operation,response.status,error.stripeCode,error.stripeRequestId,safeParam,error.stripeCategory);
    throw error;
  }
  return result;
}
async function updateConnectRecord(d, patch) {
  const next = {...d, ...patch};
  const nextState = {...db, djs:db.djs.map(item=>item.id===d.id ? next : item)};
  await save(nextState);
  db=nextState;
  return next;
}
async function connectStatus(d) {
  if (!connectAvailable()) return {available:false, active:false};
  if (!d.stripeConnectId) return {available:true, active:false};
  const isV1 = d.stripeConnectVersion === 'v1';
  const a=await connectStripe(isV1 ? '/v1/accounts/'+encodeURIComponent(d.stripeConnectId) : '/v2/core/accounts/'+encodeURIComponent(d.stripeConnectId)+'?include%5B%5D=configuration.merchant');
  const ready=isV1
    ? a.charges_enabled===true && a.payouts_enabled===true && a.capabilities?.card_payments==='active'
    : a.configuration?.merchant?.capabilities?.card_payments?.status==='active';
  if (!ready) {
    if (d.stripeConnectReady) await updateConnectRecord(d,{stripeConnectReady:false});
    return {available:true, active:false, started:true};
  }
  if (!d.stripeConnectTipLink) {
    const account=d.stripeConnectId, key='rl-connect-'+d.id;
    const price=await connectStripe('/v1/prices',{method:'POST',account,idempotency:key+'-price-v1',data:{currency:'usd','product_data[name]':'Optional DJ tip','custom_unit_amount[enabled]':'true','custom_unit_amount[minimum]':'100','custom_unit_amount[maximum]':'50000','custom_unit_amount[preset]':'500'}});
    const link=await connectStripe('/v1/payment_links',{method:'POST',account,idempotency:key+'-link-v1',data:{'line_items[0][price]':price.id,'line_items[0][quantity]':'1','after_completion[type]':'redirect','after_completion[redirect][url]':connectOrigin+'/?dj='+encodeURIComponent(d.slug)}});
    const checkout=stripeCheckoutKey(link.url);
    if(!checkout||!link.active||!/^plink_[A-Za-z0-9]+$/.test(link.id||''))throw Error('Invalid payment link');
    const owner=managedCheckoutOwner(checkout,db.djs,legacyTipDJ(),process.env.REQUESTLINE_STRIPE_TIP_URL);
    if(deletion.blockedCheckout(db,checkout)||owner&&(owner.conflict||owner.id!==d.id))throw Error('Payment link ownership conflict');
    d=await updateConnectRecord(d,{stripeConnectTipLink:checkout,stripeConnectTipLinkId:link.id,stripeConnectReady:true});
  } else if (!d.stripeConnectReady) {
    d=await updateConnectRecord(d,{stripeConnectReady:true});
  }
  return {available:true,active:true,started:true};
}

function legacyTipDJ(){
  if((db.retiredPaymentRecipients||[]).some(r=>r.links?.some(l=>l.kind==='legacy'&&(l.paymentLink===process.env.REQUESTLINE_STRIPE_TIP_LINK_ID||l.urlHash&&l.urlHash===deletion.urlHash(process.env.REQUESTLINE_STRIPE_TIP_URL)))))return null;
  const d=findByHandle(db.djs,process.env.REQUESTLINE_STRIPE_TIP_DJ);
  return d&&/^dj\s+enovate$/i.test(String(d.name||'').trim())?d:null;
}
function publicManualTipUrl(d){if(stagingOnly)return '';if(deletion.blockedCheckout(db,d.tipUrl))return '';return publicManualLink(d.tipUrl,d,db.djs,legacyTipDJ(),process.env.REQUESTLINE_STRIPE_TIP_URL);}
function publicTipLinks(d){
  if(stagingOnly)return {};
  const legacy=legacyTipDJ(),legacyUrl=process.env.REQUESTLINE_STRIPE_TIP_URL,links={};
  for(const k of paymentKeys){const v=publicManualLink(d.tipLinks?.[k],d,db.djs,legacy,legacyUrl);if(v&&!deletion.blockedCheckout(db,v)&&(k!=='wallet'||stripeCheckoutKey(v)))links[k]=v;}
  const legacyKey=stripeCheckoutKey(legacyUrl),connectedKey=stripeCheckoutKey(d.stripeConnectTipLink);
  if(legacy?.id===d.id&&legacyKey&&managedCheckoutOwner(legacyKey,db.djs,legacy,legacyUrl)?.id===d.id)links.wallet=legacyKey;
  if(connectAvailable()&&d.stripeConnectReady&&connectedKey&&!deletion.blockedCheckout(db,connectedKey)&&managedCheckoutOwner(connectedKey,db.djs,legacy,legacyUrl)?.id===d.id)links.wallet=connectedKey;
  return links;
}
function trackedRequestTipLink(d) {
  const wallet = stripeCheckoutKey(publicTipLinks(d).wallet);
  if (!wallet) return '';
  if (stripeTips.connectEnabled && d.stripeConnectReady && wallet === stripeCheckoutKey(d.stripeConnectTipLink)) return wallet;
  if (stripeTips.enabled && legacyTipDJ()?.id === d.id && wallet === stripeCheckoutKey(process.env.REQUESTLINE_STRIPE_TIP_URL)) return wallet;
  return '';
}
function requestCheckout(request, dj) {
  const link = dj && trackedRequestTipLink(dj);
  if (!link || !request.tipReference) return '';
  const url = new URL(link);
  url.searchParams.set('client_reference_id', request.tipReference);
  return url.href;
}
function mobileMessageKey(value){
 if(value===undefined)return null;
 return typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)?crypto.createHash('sha256').update(value.toLowerCase()).digest('hex'):false;
}
function attachMessageKey(request,field,key){
 if(key)request[field]=request[field].map((event,index)=>index===request[field].length-1?{...event,mobileMessageKey:key}:event);
 return request;
}
function guestReceipt(request) {
  const closed=moderation.closed(db,request), outcome=guestOutcome(request);
  if(closed)Object.assign(outcome,{replyOpen:false,djReply:'',djReplyEvents:[],reaction:'',message:'This conversation is closed.',...(request.moderationHidden?{title:'Request unavailable'}:{})});
  return {...outcome,moderationAvailable:moderation.config().available,conversationClosed:closed, alreadyRequested:Boolean(request.songAlreadyRequested), tipCheckout: closed?'':requestCheckout(request, db.djs.find(d => d.id === request.djId)),
    tipCents: stripeTips.requestTipTotals(db, request.djId).get(request.id) || 0};
}
function checkedManualPayment(value,d,key){
  if(deletion.blockedCheckout(db,value))return {error:'This former managed payment link cannot be assigned to another profile.'};
  if(!value)return {link:''};
  const stripe=stripeCheckoutKey(value),legacy=legacyTipDJ(),legacyUrl=process.env.REQUESTLINE_STRIPE_TIP_URL;
  if(stripe){
    if(manualCheckoutConflict(stripe,d,db.djs,legacy,legacyUrl))return {error:'This Stripe checkout is already associated with another DJ. Use your own payment link.'};
    if(managedCheckoutOwner(stripe,db.djs,legacy,legacyUrl))return {skip:true};
    return {link:stripe};
  }
  if(key==='wallet'||stripeCheckoutHost(value))return {error:'Enter your own live Stripe Payment Link from buy.stripe.com.'};
  if(!isHttpsLink(value,500)||!publicManualLink(value,d,db.djs,legacy,legacyUrl))return {error:'Enter a valid HTTPS payment link.'};
  return {link:value};
}
function normalizeZelleRecipient(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(trimmed)) return trimmed.toLowerCase();
  if (!/^\+?[0-9 ().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
  return /^\d{10}$/.test(digits) ? '+1'+digits : null;
}
const publicDJ=d=>({id:d.id,name:d.name,slug:d.slug,nowPlaying:formatNowPlaying(d.nowPlaying),tipUrl:publicManualTipUrl(d),tipLinks:publicTipLinks(d),zelleRecipient:stagingOnly?'':d.zelleRecipient || '',zelleRecipientName:!stagingOnly&&d.zelleRecipient ? (d.zelleRecipientName || '') : '',requestsOpen:d.requestsOpen!==false,djStatus:d.requestsOpen!==false?'online':d.djStatus==='live'?'live':'offline',photoUrl:d.photoVersion ? '/profile-photo/'+encodeURIComponent(d.slug)+'/'+d.photoVersion+'.jpg' : '',profile:{realName:d.profile?.realName||'',city:d.profile?.city||'',headline:d.profile?.headline||'',instagram:d.profile?.instagram||'',tiktok:d.profile?.tiktok||'',facebook:d.profile?.facebook||'',youtube:d.profile?.youtube||'',website:d.profile?.website||'',email:d.profile?.email||'',phone:d.profile?.phone||'',bio:d.profile?.bio||''}});
function isHttpsLink(value, maxLength) {
  if (value.length > maxLength) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function escapeContactField(value) {
  return value.replace(/\\/g, '\\\\').replace(/\r\n|[\r\n]/g, '\\n').replace(/([;,])/g, '\\$1');
}

function foldContactLine(line) {
  let result = '';
  let column = 0;
  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    if (column + bytes > 75) {
      result += '\r\n ';
      column = 1;
    }
    result += character;
    column += bytes;
  }
  return result;
}

let lastPlaceLookup = 0;
let lastSuggestionLookup = 0;
const californiaViewport = {
  low: {latitude: 32.5, longitude: -124.5},
  high: {latitude: 42.1, longitude: -114.0}
};

function placeWords(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

function verifiedPlaceMatches(term) {
  const words = placeWords(term).filter(word => !['the', 'and', 'in', 'near', 'california', 'ca', 'usa'].includes(word));
  return words.length ? featuredVenues.filter(place => {
    const searchable = placeWords([place.name, place.address, place.category, place.aliases].join(' '));
    return words.every(word => searchable.some(part => part.startsWith(word)));
  }) : [];
}

function abcMatches(term, musicOnly) {
  const known = new Set(listVenues(db).map(listingIdentity));
  return searchAbcVenues(term, musicOnly).filter(venue => musicOnly || !known.has(listingIdentity(venue)));
}

async function suggestMapPlaces(req, res) {
  const input = await body(req, 2000);
  const term = typeof input?.query === 'string' ? input.query.trim() : '';
  const musicOnly = input?.musicOnly === true;
  if ((!musicOnly && term.length < 3) || term.length > 120) return send(res, 400, {error: 'Enter a venue name or address.'});
  const localPlaces = abcMatches(term, musicOnly);
  if (musicOnly) return send(res, 200, {places: [], localPlaces, provider: 'local'});
  const fallback = verifiedPlaceMatches(term);
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) return send(res, 200, {places: fallback, localPlaces, provider: 'unconfigured'});

  const now = Date.now();
  if (now - lastSuggestionLookup < 400) return send(res, 200, {places: fallback, localPlaces, provider: 'busy'});
  lastSuggestionLookup = now;
  const {latitude, longitude} = input.origin || {};
  const origin = Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? {latitude, longitude} : undefined;
  try {
    const result = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.text,suggestions.placePrediction.distanceMeters'
      },
      body: JSON.stringify({
        input: term,
        languageCode: 'en',
        includedRegionCodes: ['us'],
        locationRestriction: {rectangle: californiaViewport},
        origin
      })
    });
    if (!result.ok) return send(res, 200, {places: fallback, localPlaces, provider: 'unavailable'});
    const {suggestions = []} = await result.json();
    const places = [];
    for (const {placePrediction: place} of suggestions) {
      const name = place?.structuredFormat?.mainText?.text;
      const address = place?.structuredFormat?.secondaryText?.text || place?.text?.text || '';
      // The viewport overlaps neighboring states. Require a California suffix before showing a suggestion.
      if (!name || !place.placeId || !/(?:,\s*California|(?:,|\s)\s*CA)(?:\s+\d{5}(?:-\d{4})?)?(?:,\s*(?:USA|United States))?$/i.test(address)) continue;
      places.push({id: place.placeId, name, address, distance: place.distanceMeters});
    }
    if (origin) places.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
    return send(res, 200, {places: places.length ? places : fallback, localPlaces, provider: places.length ? 'google' : 'local'});
  } catch {
    return send(res, 200, {places: fallback, localPlaces, provider: 'unavailable'});
  }
}

function googlePlaceInCalifornia(place) {
  const components = place.addressComponents || [];
  const matches = (type, code) => components.some(part => part.types.includes(type) && part.shortText === code);
  return matches('administrative_area_level_1', 'CA') && matches('country', 'US');
}

async function searchMapPlaces(query, res) {
  const term = (query || '').trim().replace(/\s+/g, ' ');
  if (term.length < 3 || term.length > 120) {
    return send(res, 400, {error: 'Enter a venue name or address between 3 and 120 characters.'});
  }
  const localPlaces = abcMatches(term, false);
  const fallback = verifiedPlaceMatches(term);
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) return send(res, 200, {places: fallback, localPlaces, provider: 'unconfigured'});

  const now = Date.now();
  if (now - lastPlaceLookup < 1000) return send(res, 200, {places: fallback, localPlaces, provider: 'busy'});
  lastPlaceLookup = now;

  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      signal: AbortSignal.timeout(6500),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.addressComponents,places.primaryTypeDisplayName,places.attributions'
      },
      body: JSON.stringify({
        textQuery: term + ', California, USA',
        regionCode: 'US',
        pageSize: 20,
        locationBias: {rectangle: californiaViewport}
      })
    });
    if (!response.ok) {
      console.error('Google Places search returned HTTP ' + response.status);
      return send(res, 200, {places: fallback, localPlaces, provider: 'unavailable'});
    }
    const {places = []} = await response.json();
    const results = places.filter(place => googlePlaceInCalifornia(place) && place.id && place.displayName?.text && place.formattedAddress)
      .map(place => ({
        id: place.id,
        name: place.displayName.text,
        address: place.formattedAddress,
        category: place.primaryTypeDisplayName?.text,
        attributions: place.attributions || []
      }));
    return send(res, 200, {places: results, localPlaces, provider: 'google'});
  } catch {
    return send(res, 200, {places: fallback, localPlaces, provider: 'unavailable'});
  }
}

let lastVenueDetailsLookup = 0;

async function showMapVenue(placeId, res) {
  const registered = listVenues(db).find(venue => venue.googlePlaceId === placeId);
  if (registered) return send(res, 200, {venueId: registered.id});
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) return send(res, 503, {error: 'Google Maps venue profiles are unavailable. You can still browse registered venues.'});
  const now = Date.now();
  if (now - lastVenueDetailsLookup < 400) return send(res, 429, {error: 'Wait a moment and reload this venue.'});
  lastVenueDetailsLookup = now;

  try {
    const response = await fetch('https://places.googleapis.com/v1/places/' + encodeURIComponent(placeId), {
      signal: AbortSignal.timeout(5000),
      headers: {
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'id,displayName,formattedAddress,addressComponents,attributions'
      }
    });
    if (response.status === 404) return send(res, 404, {error: 'This venue could not be found'});
    if (!response.ok) throw new Error('Google Places details failed');
    const place = await response.json();
    if (!googlePlaceInCalifornia(place) || !place.displayName?.text || !place.formattedAddress) {
      return send(res, 404, {error: 'This venue is outside the California directory or has no public address'});
    }
    return send(res, 200, {place: {id: place.id, name: place.displayName.text, address: place.formattedAddress, attributions: place.attributions || []}});
  } catch {
    return send(res, 503, {error: 'Google Maps venue details are temporarily unavailable'});
  }
}

let queue=Promise.resolve();
let nativePushBusy=false;
const nativePushTimer=setInterval(async()=>{
 if(!mobilePushEnabled()||nativePushBusy)return;
 const item=mobilePush.nextJob(db);
 if(!item)return;
 nativePushBusy=true;
 try{
   // Network calls occur outside the request serialization queue. The
   // resulting provider ticket/receipt is settled against the latest state.
   const result=await mobilePush.perform(item.job,item.target,{accessToken:process.env.REQUESTDROP_EXPO_ACCESS_TOKEN});
   const task=queue.then(async()=>{const next=mobilePush.settle(db,item.job,result);if(next!==db){await save(next);db=next;}});
   queue=task.catch(()=>console.warn('Native notification state could not be saved'));
   await queue;
 }finally{nativePushBusy=false;}
},1500);
nativePushTimer.unref();
function djRequestActivity(djId) {
  const totals = stripeTips.requestTipTotals(db, djId);
  const manualTotals = new Map();
  for (const tip of db.manualTips || []) if (tip.djId === djId && tip.requestId) manualTotals.set(tip.requestId,(manualTotals.get(tip.requestId)||0)+tip.cents);
  const requests = db.requests.filter(request => request.djId === djId&&!moderation.hidden(db,request))
    .sort((a, b) => b.created - a.created).map(request => {
      const {tipReference,mobileRequestKey,mobileRequestFingerprint,moderationGuestKey,termsVersion, ...safe} = excludeSmsDetails(request);
      return {...safe, tipCents: totals.get(request.id) || 0, recordedTipCents: manualTotals.get(request.id) || 0};
    });
  const labels = kind => Object.entries(passReasons(kind)).map(([id, [label]]) => ({id, label}));
  return {
    requests,
    moderationAvailable:moderation.config().available,
    tipAlerts: stripeTips.recentTipAlerts(db, djId),
    tipSummary: stripeTips.tipSummary(db, djId),
    quickReplies,
    passReasons: {song: labels('song'), birthday: labels('birthday')}
  };
}

async function persistDeletion(result){
 const djId=result.removedDJId;
 if(!djId){await save(result.state);db=result.state;return;}
 if(pool){
   const client=await pool.connect();
   try{
     await client.query('BEGIN');
     await djQrScans.purgeDJ(djId,client);await phonePush.purgeDJ(djId,client);
     await client.query('UPDATE requestline_private.app_state SET payload=$1::jsonb WHERE id=1',[JSON.stringify(result.state)]);
     await client.query('COMMIT');
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
 }else{
   await djQrScans.purgeDJ(djId);await phonePush.purgeDJ(djId);await save(result.state);
 }
 db=result.state;lastDJText.delete(djId);
}
const deletionContext=req=>({remote:req.socket.remoteAddress,legacyDJId:legacyTipDJ()?.id,legacyLinkId:process.env.REQUESTLINE_STRIPE_TIP_LINK_ID,legacyLinkUrl:process.env.REQUESTLINE_STRIPE_TIP_URL});
const tableSeen=new Map();
const tableStation=(req,state)=>{const id=req.headers['x-table-device'];return typeof id==='string'&&/^[a-f0-9]{48}$/.test(id)?(state.tableStations||[]).find(x=>x.id===id&&x.enabled):undefined;};
async function handle(req,res){try{const url=new URL(req.url,'http://localhost'),p=url.pathname,method=req.method;
// Never allow a mobile session to revoke the existing web session or obtain the companion key.
if(!p.startsWith('/api/mobile/') && mobileSession(req) && !( (p==='/api/me'&&method==='PATCH') ||
 (p==='/api/requests'&&method==='GET') ||
 (p==='/api/moderation/action'&&method==='POST') ||
 (p==='/api/recovery/setup'&&['GET','POST'].includes(method)) ||
 (p==='/api/recovery/verify-contact'&&method==='POST') ||
 (/^\/api\/requests\/[a-f0-9]{48}(?:\/quick-reply)?$/.test(p)&&method==='PATCH') ||
 (p==='/api/djs'&&method==='GET') || (p.startsWith('/api/dj/')&&method==='GET') ||
 (p.startsWith('/api/venues')&&method==='GET') ||
 (/^\/api\/venues\/[a-f0-9]{48}\/roster$/.test(p)&&['POST','DELETE'].includes(method)) ||
 (p==='/api/venue-sets'&&method==='GET')
 )) return send(res,403,{error:'This operation is not available in the native DJ session.'});

// Privacy publication is independently gated; never serve an incomplete policy.
if(method==='GET'&&(p==='/privacy-policy'||p==='/privacy')){
 const policy=require('./privacy-policy').renderPolicy(process.env);
 if(!policy)return send(res,404,{error:'Privacy policy is not published here.'});
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'","Referrer-Policy":"no-referrer"});
 return res.end(policy);
}
if(method==='GET'&&p==='/api/privacy-policy/availability')return send(res,200,{available:Boolean(require('./privacy-policy').policyConfig(process.env))});
if(p==='/api/moderation/config'&&method==='GET')return send(res,200,moderation.config());
if(p==='/terms'&&method==='GET'){
 const terms=require('./privacy-policy').renderTerms(process.env,moderation.VERSION,moderation.rules);if(!terms)return send(res,404,{error:'Terms are not published.'});
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});return res.end(terms);
}
if(p==='/support'&&method==='GET'){
 const c=moderation.config();if(!c.available)return send(res,404,{error:'Support is not configured.'});
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});
 return res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>REQUESTDROP Support</title><style>body{font:17px system-ui;max-width:760px;margin:40px auto;padding:20px;background:#100d18;color:#fff}a{color:#ebb2ff}</style><h1>REQUESTDROP Support</h1><p>For help with accounts, requests, payments, privacy or reports, email <a href="mailto:${c.contact}">${c.contact}</a>. Do not share passwords or payment card details.</p><p><a href="/terms">Terms</a> · <a href="/privacy-policy">Privacy policy</a> · <a href="/account-deletion">Delete an account</a> · <a href="/community-rules">Community rules</a></p></html>`);
}
if(p==='/community-rules'&&method==='GET'){
 const c=moderation.config();if(!c.available)return send(res,404,{error:'Community rules are not published.'});
 const esc=x=>String(x).replace(/[&<>\"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[ch]));
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});
 return res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>REQUESTDROP Community Rules</title><style>body{font:17px system-ui;max-width:760px;margin:40px auto;padding:20px;background:#100d18;color:#fff}a{color:#ebb2ff}</style><h1>Community Rules</h1><p>Version ${esc(c.version)}</p><p>${esc(c.rules)}</p><h2>Report and block</h2><p>Use Report or Block on a request or DJ profile. Reports are reviewed by REQUESTDROP. Blocking stops contact for that device; anonymous users may return on a different device. For emergencies contact local emergency services. For safety concerns contact <a href="mailto:${esc(c.contact)}">${esc(c.contact)}</a>.</p><p><a href="/terms">Terms of use</a> · <a href="/privacy-policy">Privacy policy</a> · <a href="/account-deletion">Account deletion</a></p></html>`);
}
if(p==='/moderation-admin'&&method==='GET'){
 if(!moderation.config().available)return send(res,404,{error:'Moderation is not enabled.'});
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return fs.createReadStream(path.join(__dirname,'public','moderation-admin.html')).pipe(res);
}
if(p==='/api/moderation/action'&&method==='POST'){
 const bearer=bearerToken(req.headers.authorization);const actor=auth(req);if(bearer&&!actor)return send(res,401,{error:'Sign in required.'});
 const result=moderation.act(db,await body(req,3000),{actor,source:String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',').pop().trim().slice(0,64)});
 if(result.error)return send(res,result.status,{error:result.error});await save(result.state);db=result.state;return send(res,result.status,{reported:result.reported===true,blocked:result.blocked===true});
}
if(p==='/api/admin/moderation-reports'&&method==='GET'||/^\/api\/admin\/moderation-reports\/[a-f0-9]{48}$/.test(p)&&method==='POST'){
 if(!process.env.ADMIN_KEY||req.headers['x-admin-key']!==process.env.ADMIN_KEY)return send(res,401,{error:'Admin key required'});
 if(!moderation.config().available)return send(res,503,{error:'Moderation is not enabled.'});
 if(method==='GET')return send(res,200,{reports:moderation.adminReports(db)});
 const result=moderation.decide(db,p.split('/').at(-1),await body(req,1200));if(result.error)return send(res,result.status,{error:result.error});await save(result.state);db=result.state;return send(res,200,{ok:true});
}


// Owner-verified permanent deletion, staged behind an independent rollout flag.
if((p==='/account-deletion'||p==='/account-deletion.js')&&method==='GET'){
 if(!deletionEnabled())return send(res,404,{error:'Not found'});
 res.writeHead(200,{'Content-Type':p.endsWith('.js')?'application/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"});
 return fs.createReadStream(path.join(__dirname,'public',p.endsWith('.js')?'account-deletion.js':'account-deletion.html')).pipe(res);
}
if(p==='/api/account/deletion-availability'&&method==='GET')return send(res,200,{available:deletionEnabled()});
if(p==='/api/account/deletion-request'&&method==='POST'){
 if(!deletionEnabled())return send(res,503,{error:'Account deletion is not enabled here.'});
 const result=deletionIntake.submit(db,await body(req,4000),deletionContext(req));
 if(result.error)return send(res,result.status,{error:result.error});
 await persistDeletion(result);
 return send(res,result.status,{request:result.receipt});
}
if(p==='/api/account/deletion-status'&&method==='POST'){
 if(!deletionEnabled())return send(res,503,{error:'Account deletion is not enabled here.'});
 const input=await body(req,1000),receipt=deletion.deletionStatus(db,input?.reference);
 res.setHeader('Cache-Control','no-store');
 return receipt?send(res,200,{request:receipt}):send(res,404,{error:'Deletion receipt not found.'});
}
const providerDeletionRoute=/^\/api\/admin\/account-deletion-requests\/([a-f0-9]{48})\/provider-cleanup$/.exec(p);
if(providerDeletionRoute&&method==='POST'){
 if(!deletionEnabled()||!providerDeletionEnabled())return send(res,503,{error:'Provider cleanup is not enabled.'});
 const secret=process.env.ADMIN_KEY;
 if(!secret||req.headers['x-admin-key']!==secret)return send(res,401,{error:'Admin key required'});
 if(!connectAvailable())return send(res,503,{error:'Provider credentials are not verified.'});
 const input=await body(req,2000);
 if(!input||typeof input!=='object')return send(res,400,{error:'Select the verified provider link.'});
 const result=await deletion.completeProviderCleanup(db,providerDeletionRoute[1],input,{
   readLink:(id,account)=>connectStripe('/v1/payment_links/'+encodeURIComponent(id),{account}),
   disableLink:(id,account,reference)=>connectStripe('/v1/payment_links/'+encodeURIComponent(id),{method:'POST',account,data:{active:'false'},idempotency:'rd-delete-'+reference+'-'+id})
 });
 if(result.error)return send(res,result.status,{error:result.error});
 await save(result.state);db=result.state;return send(res,result.status,{request:result.receipt});
}
if(p==='/api/admin/account-deletion-requests'&&method==='GET'){
 if(!deletionEnabled())return send(res,404,{error:'Not found'});
 const secret=process.env.ADMIN_KEY;
 if(!secret||req.headers['x-admin-key']!==secret)return send(res,401,{error:'Admin key required'});
 return send(res,200,{requests:db.accountDeletionRequests||[],pendingProvider:(db.accountDeletionRequests||[]).filter(r=>r.status==='pending_provider').map(r=>({reference:r.id,links:(db.retiredPaymentRecipients||[]).find(x=>x.id===r.recipientId)?.links||[]}))});
}
if(method==='GET' && p==='/business-card'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  return fs.createReadStream(path.join(__dirname,'public','business-card.html')).pipe(res);
}
if(p.startsWith('/api/business-card/')){
  return await handleBusinessCard(req,res,url,db,{send,body,origin:connectOrigin,async saveState(state){await save(state);db=state;}});
}
if(p==='/venue-connect'||p==='/table-connect'||p.startsWith('/table-connect-qr/')||p==='/api/venue-connect'||p==='/api/public-table-connect'||p==='/api/admin/venue-connect'){
  // All /api/ mutations run through the existing server queue, including SMS expiry.
  return await handleVenueConnect(req,res,url,db,{body,send,findVenue,async saveState(state){await save(state);db=state;}});
}
if(method==='GET' && p==='/table'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
  return fs.createReadStream(path.join(__dirname,'public','table.html')).pipe(res);
}
if(p==='/api/admin/table-stations' || /^\/api\/admin\/table-stations\/[a-f0-9]{48}$/.test(p)){
  if(!process.env.ADMIN_KEY || req.headers['x-admin-key']!==process.env.ADMIN_KEY)return send(res,401,{error:'Admin key required'});
  const stations=db.tableStations||[];
  if(method==='GET'&&p==='/api/admin/table-stations')return send(res,200,{stations:stations.map(station=>({...station,venueName:findVenue(db,station.venueId)?.name||'Unknown venue',lastSeen:tableSeen.get(station.id)||null}))});
  if(method==='POST'&&p==='/api/admin/table-stations'){
    const input=await body(req,2000),label=typeof input.label==='string'?input.label.trim().slice(0,40):'';
    const venue=typeof input.venueId==='string'&&/^[a-f0-9]{48}$/.test(input.venueId)&&findVenue(db,input.venueId);
    if(!venue||!label)return send(res,400,{error:'Choose a venue and table label'});
    if(stations.some(x=>x.venueId===venue.id&&x.label.toLowerCase()===label.toLowerCase()))return send(res,409,{error:'That table is already registered'});
    const station={id:token(),venueId:venue.id,label,enabled:true,created:Date.now()};
    const next={...db,tableStations:[...stations,station]};await save(next);db=next;return send(res,201,{station});
  }
  if(method==='PATCH'){
    const id=p.split('/').pop(),station=stations.find(x=>x.id===id),input=await body(req,2000);
    if(!station)return send(res,404,{error:'Station not found'});
    if(typeof input.enabled!=='boolean')return send(res,400,{error:'Choose enabled or disabled'});
    const next={...db,tableStations:stations.map(x=>x.id===id?{...x,enabled:input.enabled}:x)};await save(next);db=next;return send(res,200,{ok:true});
  }
  return send(res,405,{error:'Method not allowed'});
}
if(method==='GET'&&p==='/api/table-station'){
  const station=tableStation(req,db);
  if(!station)return send(res,403,{error:'Station inactive. Contact venue staff.'});
  const venue=findVenue(db,station.venueId);if(!venue)return send(res,404,{error:'Venue not found'});
  tableSeen.set(station.id,Date.now());
  const now=Date.now(),sets=(db.venueSets||[]).filter(x=>x.venueId===venue.id&&x.end>now&&db.djs.some(d=>d.id===x.djId&&!d.moderationHidden)).sort((a,b)=>a.start-b.start);
  const active=sets.find(x=>x.start<=now)||null,profile=active?publicDJ(db.djs.find(d=>d.id===active.djId)):null;
  const dj=profile?{name:profile.name,slug:profile.slug,photoUrl:profile.photoUrl,nowPlaying:profile.nowPlaying,requestsOpen:profile.requestsOpen}:null;
  return send(res,200,{label:station.label,venue:{id:venue.id,name:venue.name},active:active?{id:active.id,dj:{slug:dj.slug}}:null,dj,upcoming:sets.filter(x=>x.start>now).slice(0,4).map(x=>({start:x.start,dj:{name:db.djs.find(d=>d.id===x.djId).name}}))});
}

if (p === '/api/schedule' || p.startsWith('/api/schedule/') || p.startsWith('/api/public-schedule/')) {
  return await handleSchedule(req,res,p,db,{auth,body,send,token,findByHandle,async saveState(state){await save(state);db=state;}});
}
if (method === 'POST' && ['/api/stripe/tip-webhook','/api/stripe/connect-tip-webhook'].includes(p)) {
  const connected = p === '/api/stripe/connect-tip-webhook';
  if (!(connected ? stripeTips.connectEnabled : stripeTips.enabled)) return send(res, 503, {error: 'Stripe tip confirmations are not configured'});
  let event;
  try {
    event = await stripeTips.readEvent(req, Date.now(), connected);
  } catch {
    return send(res, 400, {error: 'Invalid Stripe event or signature'});
  }
  const tip = stripeTips.confirmedTip(event, connected);
  if (!tip || db.confirmedTips?.some(item => item.id === tip.id)||db.retiredPaymentReceipts?.some(item=>item.id===tip.id)) return send(res, 200, {received: true});
  const retiredTip=connected?tip:{...tip,paymentLink:process.env.REQUESTLINE_STRIPE_TIP_LINK_ID};
  let retired=deletion.retiredLinkMatch(db,retiredTip,connected);
  // Older connected records can lack the ID. Verify the provider URL hash
  // on the signed account before attributing a late payment to a retired ledger.
  if(!retired&&connected){
    const candidates=(db.retiredPaymentRecipients||[]).filter(r=>r.links?.some(l=>l.kind==='connect'&&l.account===tip.account&&!l.paymentLink&&l.urlHash));
    if(candidates.length){
      const link=await connectStripe('/v1/payment_links/'+encodeURIComponent(tip.paymentLink),{account:tip.account});
      const hash=deletion.urlHash(link.url);
      const matches=candidates.filter(r=>r.links.some(l=>l.kind==='connect'&&l.account===tip.account&&!l.paymentLink&&l.urlHash===hash));
      if(matches.length===1)retired=matches[0];
    }
  }
  if(retired){const next=deletion.retainLateTip(db,tip,retired);if(next!==db){await save(next);db=next;}return send(res,200,{received:true});}
  let dj;
  if (connected) {
    const recipients = db.djs.filter(d => d.stripeConnectId === tip.account && d.stripeConnectTipLink);
    // Never guess if historical data maps one Stripe account to multiple DJs.
    if (recipients.length > 1) return send(res, 503, {error:'Tip recipient ownership conflict'});
    dj = recipients[0];
    if (!dj) return send(res, 200, {received:true});
    const checkoutKey=stripeCheckoutKey(dj.stripeConnectTipLink);
    const owner=managedCheckoutOwner(checkoutKey,db.djs,legacyTipDJ(),process.env.REQUESTLINE_STRIPE_TIP_URL);
    if(!checkoutKey||deletion.blockedCheckout(db,checkoutKey)||owner?.conflict||owner?.id!==dj.id)
      return send(res,503,{error:'Tip recipient ownership conflict'});
    if (dj.stripeConnectTipLinkId) {
      if (dj.stripeConnectTipLinkId !== tip.paymentLink) return send(res, 200, {received:true});
    } else {
      // Older connected accounts have a saved URL rather than a payment-link ID.
      const link = await connectStripe('/v1/payment_links/'+encodeURIComponent(tip.paymentLink), {account:tip.account});
      if (link.url !== dj.stripeConnectTipLink) return send(res, 200, {received:true});
    }
  } else {
    dj = legacyTipDJ();
    if (!dj) return send(res, 503, {error: 'Tip recipient not configured'});
  }
  const requestId = stripeTips.linkedRequestId(db, dj.id, tip.reference);
  const nextState = withMobilePush({...db, confirmedTips: [...(db.confirmedTips || []), {id:tip.id, cents:tip.cents, djId:dj.id, created:Date.now(), ...(requestId ? {requestId} : {})}]},{scope:'dj',ref:dj.id,eventId:'tip:'+tip.id,kind:'tip',requestId});
  await save(nextState);
  db = nextState;
  void phonePush.send(dj.id, 'tip', undefined, tip.cents).catch(()=>console.warn('Tip push could not be delivered'));
  return send(res, 200, {received: true});
}
const photoRoute = /^\/profile-photo\/([a-z0-9-]+)\/([a-f0-9]{24})\.jpg$/.exec(p);
if (method === 'GET' && photoRoute) {
  const [, slug, version] = photoRoute;
  const dj = findByHandle(db.djs, slug);
  if (!dj?.photo || dj.moderationHidden || dj.photoVersion !== version) return send(res, 404, {error: 'Profile image not found'});
  const image = Buffer.from(dj.photo, 'base64');
  res.writeHead(200, {
    'Content-Type': 'image/jpeg',
    'Content-Length': image.length,
    'Cache-Control': 'private, no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  return res.end(image);
}
const contactRoute = /^\/contact\/([a-z0-9-]+)\.vcf$/.exec(p);
if (method === 'GET' && contactRoute) {
  const slug = contactRoute[1];
  const dj = findByHandle(db.djs, slug);
  if (!dj||dj.moderationHidden) return send(res, 404, {error: 'DJ not found'});

  const profile = dj.profile || {};
  const name = escapeContactField(profile.realName || dj.name);
  const publicUrl = new URL('/', connectOrigin);
  publicUrl.searchParams.set('dj', dj.slug);
  const fields = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:' + name,
    'N:;' + name + ';;;',
    'URL:' + escapeContactField(publicUrl.href)
  ];
  if (profile.realName && profile.realName !== dj.name) fields.push('NICKNAME:' + escapeContactField(dj.name));
  if (profile.phone) fields.push('TEL;TYPE=VOICE:' + escapeContactField(profile.phone));
  if (profile.email) fields.push('EMAIL;TYPE=INTERNET:' + escapeContactField(profile.email));
  if (dj.photo) fields.push('PHOTO;ENCODING=b;TYPE=JPEG:' + dj.photo);
  fields.push('END:VCARD', '');

  res.writeHead(200, {
    'Content-Type': 'text/vcard; charset=utf-8',
    'Content-Disposition': 'attachment; filename="requestdrop-' + slug + '.vcf"',
    'Cache-Control': 'no-store'
  });
  return res.end(fields.map(foldContactLine).join('\r\n'));
}
// Keep previously saved phone shortcuts usable while widget installation is paused.
if ((method === 'GET' || method === 'HEAD') && p === '/widget.html') {
  const slug = (url.searchParams.get('dj') || '').trim().toLowerCase();
  const dj = /^[a-z0-9-]{3,35}$/.test(slug) ? findByHandle(db.djs, slug) : null;
  res.writeHead(302, {Location: dj ? '/?dj=' + encodeURIComponent(dj.slug) : '/?view=dj', 'Cache-Control': 'no-store'});
  return res.end();
}
const widgetQr = /^\/widget-qr\/([a-z0-9-]{3,35})\.png$/.exec(p);
if (method === 'GET' && widgetQr) {
  const dj = findByHandle(db.djs, widgetQr[1]);
  if (!dj||dj.moderationHidden) return send(res,404,{error:'DJ not found'});
  const target = new URL('/q/' + encodeURIComponent(dj.slug), connectOrigin);
  const png = await require('qrcode').toBuffer(target.href,{width:360,margin:4,errorCorrectionLevel:'M'});
  res.writeHead(200,{'Content-Type':'image/png','Content-Length':png.length,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'});
  return res.end(png);
}
const djQrRoute = /^\/q\/([a-z0-9-]{3,35})$/.exec(p);
if ((method === 'GET' || method === 'HEAD') && djQrRoute) {
  const dj = findByHandle(db.djs, djQrRoute[1]);
  if (!dj||dj.moderationHidden) return send(res, 404, {error: 'DJ not found'});
  const purpose = String(req.headers['sec-purpose'] || req.headers.purpose || '');
  if (method === 'GET' && !/prefetch|preview|prerender/i.test(purpose)) {
    queue=queue.then(()=>db.djs.some(d=>d.id===dj.id)?djQrScans.record(dj.id):undefined).catch(()=>console.warn('Could not record DJ QR open'));
  }
  res.writeHead(302, {Location: '/?dj=' + encodeURIComponent(dj.slug), 'Cache-Control': 'no-store'});
  return res.end();
}
if (method === 'GET' && p.startsWith('/print/')) {
  const slug = p.slice('/print/'.length);
  const venueId = /^venue\/([a-f0-9]{48})$/.exec(slug)?.[1];
  const subject = venueId
    ? findVenue(db, venueId)
    : findByHandle(db.djs, slug);
  if (!subject||!venueId&&subject.moderationHidden) return send(res, 404, {error: venueId ? 'Venue not found' : 'DJ not found'});

  const {buildRequestCard, buildVenueCard} = require('./print-qr');
  const requestUrl = new URL(venueId ? '/venues' : '/', connectOrigin);
  if (venueId) requestUrl.searchParams.set('venue', venueId);
  else requestUrl.pathname = '/q/' + encodeURIComponent(subject.slug);
  const pdf = await (venueId ? buildVenueCard(subject, requestUrl.href, db.venueLogos?.[venueId]) : buildRequestCard(subject, requestUrl.href));
  const filename = venueId
    ? subject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'venue-' + venueId.slice(0, 10)
    : slug;
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'inline; filename="requestdrop-' + filename + '-qr.pdf"',
    'Content-Length': pdf.length,
    'Cache-Control': 'no-store'
  });
  return res.end(pdf);
}
const venueQrId = /^\/venue-qr\/([a-f0-9]{48})\.png$/.exec(p)?.[1];
if (method === 'GET' && venueQrId) {
  if (!findVenue(db, venueQrId)) return send(res, 404, {error: 'Venue not found'});
  const url = new URL('/venues', connectOrigin);
  url.searchParams.set('venue', venueQrId);
  const image = await require('qrcode').toBuffer(url.href, {width: 300, margin: 4, errorCorrectionLevel: 'M'});
  res.writeHead(200, {'Content-Type': 'image/png', 'Content-Length': image.length});
  return res.end(image);
}
if (method === 'GET' && (p === '/venues' || p === '/djs')) {
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
  return fs.createReadStream(path.join(__dirname, 'public', 'venues.html')).pipe(res);
}
const googleVenueId = /^\/api\/map-venue\/([A-Za-z0-9_-]{1,250})$/.exec(p)?.[1];
if (method === 'GET' && googleVenueId) return showMapVenue(googleVenueId, res);
if (method === 'GET' && p === '/api/california-venues') {
  const term = (url.searchParams.get('q') || '').trim();
  const category = url.searchParams.get('category') || 'all';
  const offset = Number(url.searchParams.get('offset') || 0);
  if (term.length > 120 || !['all', 'nightlife', 'entertainment'].includes(category) ||
      !Number.isSafeInteger(offset) || offset < 0) return send(res, 400, {error: 'Invalid venue filters.'});
  return send(res, 200, browseCaliforniaVenues(term, category, offset, listVenues(db)));
}
if (method === 'POST' && p === '/api/place-suggestions') return suggestMapPlaces(req, res);
if (method === 'GET' && p === '/api/place-search') return searchMapPlaces(url.searchParams.get('q'), res);
const directionsVenueId = /^\/api\/venue-directions\/([a-f0-9]{48})$/.exec(p)?.[1];
if (directionsVenueId && (method === 'GET' || method === 'POST')) {
  const venue = findVenue(db, directionsVenueId);
  if (!venue) return send(res, 404, {error: 'Venue not found'});
  return handleDirections(req, res, venue, {send, body});
}
if (p === '/api/venue-history' || p === '/api/venues' || p.startsWith('/api/venues/') || p === '/api/venue-sets' || p.startsWith('/api/venue-sets/')) {
  return handleVenues(req, res, p, db, {
    auth, body, send, token, publicDJ,
    async saveState(state) {
      await save(state);
      db = state;
    }
  });
}
if(method==='GET'&&p==='/plans'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  return fs.createReadStream(path.join(__dirname,'public','plans.html')).pipe(res);
}
if(method==='GET'&&p==='/api/plan-links'){
  function stripeLink(value){
    try{
      const url=new URL(value);
      if(url.origin==='https://buy.stripe.com'&&!url.username&&!url.password&&url.pathname.length>1)return url.href;
    }catch{}
    return null;
  }
  return send(res,200,{
    pro:stripeLink(process.env.REQUESTLINE_PRO_PAYMENT_LINK),
    event:stripeLink(process.env.REQUESTLINE_EVENT_PAYMENT_LINK)
  });
}
if (method === 'GET' && p === '/qr-decoder.js') {
  res.writeHead(200, {'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=86400'});
  return fs.createReadStream(require.resolve('jsqr')).pipe(res);
}

/* REQUESTDROP home-screen web app assets. No offline caching of DJ or guest data. */
if (method === 'GET' && p === '/requestline-push-worker.js') {
  res.writeHead(200, {'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache'});
  return fs.createReadStream(path.join(__dirname, 'public', 'requestline-push-worker.js')).pipe(res);
}

if (method === 'GET' && p === '/requestline.webmanifest') {
  const manifest = {id:'/',name:'REQUESTDROP',short_name:'REQUESTDROP',start_url:'/',scope:'/',display:'standalone',background_color:'#100f18',theme_color:'#100f18',icons:[192,512].map(size=>({src:'/requestline-icon-'+size+'.png?v=requestdrop-v4',sizes:size+'x'+size,type:'image/png',purpose:'any'}))};
  res.writeHead(200,{'Content-Type':'application/manifest+json; charset=utf-8','Cache-Control':'no-cache'});
  return res.end(JSON.stringify(manifest));
}
const installIconMatch = /^\/requestline-icon-(180|192|512)\.png$/.exec(p);
if (method === 'GET' && installIconMatch) {
  const size = Number(installIconMatch[1]);
  const {PNG} = require('pngjs');
  const image = new PNG({width:size,height:size});
  // Violet vinyl/play emblem, drawn at the requested native resolution.
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const u=(x+.5)/size,v=(y+.5)/size,rad=Math.hypot(u-.5,v-.5);
    const glow=Math.max(0,1-Math.hypot(u-.5,v-.45)*1.9);
    let rgb=[Math.round(13+35*glow),Math.round(8+10*glow),Math.round(23+57*glow)];
    if(rad<.33) rgb=[31,19,51];
    if(Math.abs(rad-.33)<.012 || Math.abs(rad-.265)<.003 || Math.abs(rad-.224)<.003) rgb=[157,103,255];
    if(u>=.428 && u<=.665 && Math.abs(v-.5)<(.665-u)*.82) rgb=[225,207,255];
    const offset=(y*size+x)*4;image.data[offset]=rgb[0];image.data[offset+1]=rgb[1];image.data[offset+2]=rgb[2];image.data[offset+3]=255;
  }
  res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=86400'});
  return res.end(PNG.sync.write(image));
}

// Keep old artwork URLs working, but never serve the retired wordmark.
if (method === 'GET' && ['/requestline-wordmark.jpg','/requestline-wordmark.png','/wordmark-mask.png'].includes(p)) {
  res.writeHead(302, {'Location':'/requestline-neon.webp?v=requestdrop-globe-v2','Cache-Control':'no-store'});return res.end();
}
const brandAssets = {
  '/requestline-wordmark.jpg': 'image/jpeg',
  '/requestline-neon.webp': 'image/webp',
  '/requestdrop-header-600.webp': 'image/webp',
  '/requestdrop-header-1086.webp': 'image/webp',
  '/requestdrop-header-2172.webp': 'image/webp',
  '/requestline-wordmark.png': 'image/png',
  '/wordmark-mask.png': 'image/png',
  '/violet-vinyl.webp': 'image/webp',
  '/home-bar-cheers.webp': 'image/webp',
  '/home-dj-booth.webp': 'image/webp',
  '/home-birthday.webp': 'image/webp',
  '/home-song-request.webp': 'image/webp',
  '/violet.css': 'text/css; charset=utf-8',
  '/requestdrop-desktop.css': 'text/css; charset=utf-8',
  '/requestdrop-brand.css': 'text/css; charset=utf-8',
  '/benefits-dj-requests.webp': 'image/webp',
  '/benefits-dj-profile.webp': 'image/webp',
  '/benefits-guest-requests.webp': 'image/webp',
  '/benefits-guest-birthday.webp': 'image/webp',
  '/violet-texture.css': 'text/css; charset=utf-8',
  '/admin-venue-logos.js': 'text/javascript; charset=utf-8',
  '/account-recovery.js': 'text/javascript; charset=utf-8',
  '/moderation-client.js': 'text/javascript; charset=utf-8',
  '/dj-workspace.js': 'text/javascript; charset=utf-8',
  '/dj-welcome-tour.js': 'text/javascript; charset=utf-8',
  '/dj-phone-alerts.js': 'text/javascript; charset=utf-8',
  '/dj-schedule.js': 'text/javascript; charset=utf-8',
  '/companion-setup.js': 'text/javascript; charset=utf-8',
  '/playing-tonight.js': 'text/javascript; charset=utf-8',
  '/home-slides.js': 'text/javascript; charset=utf-8',
  '/guest-favorites.js': 'text/javascript; charset=utf-8',
  '/venues.js': 'text/javascript; charset=utf-8',
  '/venue-qr-scanner.js': 'text/javascript; charset=utf-8',
  '/social/instagram.svg': 'image/svg+xml',
  '/social/tiktok.svg': 'image/svg+xml',
  '/social/facebook.svg': 'image/svg+xml',
  '/social/youtube.svg': 'image/svg+xml'
};
if (method === 'GET' && Object.hasOwn(brandAssets, p)) {
  res.writeHead(200, {'Content-Type': brandAssets[p]});
  return fs.createReadStream(path.join(__dirname, 'public', p.slice(1))).pipe(res);
}
if(method==='GET'&&(p==='/'||p==='/index.html'||p==='/companion.html'||p==='/admin.html')){let file=path.join(__dirname,'public',p==='/companion.html'?'companion.html':p==='/admin.html'?'admin.html':'index.html');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return fs.createReadStream(file).pipe(res)}
if (p.startsWith('/api/recovery/')) {
  return await handleRecovery(req, res, p, db, {
    auth, send, body, token, emailOnly:Boolean(mobileSession(req)),
    async saveState(state) {
      await save(state);
      db = state;
    }
  });
}
// Additive mobile DJ session routes. Disabled unless explicitly configured in staging.
if(p.startsWith('/api/mobile/')){
 if(!mobileEnabled())return send(res,503,{error:'Native DJ access is not enabled on this environment.'});
 if(method==='GET'&&p==='/api/mobile/release-readiness'){
   const {CONTRACT,SHA}=require('./mobile/src/release.cjs');
   const channel=process.env.REQUESTDROP_BACKEND_RELEASE_CHANNEL||'unconfigured',revision=process.env.REQUESTDROP_BACKEND_RELEASE_REVISION||'';
   const policy=require('./privacy-policy').policyConfig(process.env);
   // Public store readiness must not succeed with a synthetic support address
   // or without the operator credential needed to action abuse reports.
   // The isolated closed-test fixture may deliberately use example.test.
   const production=channel==='production';
   const supportDomain=policy?.email.split('@').at(-1);
   const realSupport=Boolean(supportDomain&&!/(^|\.)(?:test|invalid|example|localhost)$/.test(supportDomain)&&!/(^|\.)example\.(?:com|net|org)$/.test(supportDomain));
   const privacy=Boolean(policy)&&(!production||realSupport);
   const operatorConfigured=String(process.env.ADMIN_KEY||'').length>=32;
   const communitySafety=moderation.config().available&&(!production||operatorConfigured);
   const signup=registrationEnabled(),push=mobilePushEnabled(),accountDeletion=deletionEnabled();
   const releaseApproved=channel==='production'&&!stagingOnly&&process.env.REQUESTDROP_PRODUCTION_RELEASE_APPROVED==='true';
   const syntheticOnly=channel==='closed-test'&&stagingOnly&&Boolean(process.env.REQUESTDROP_STAGING_ORIGIN);
   const writable=SHA.test(revision)&&accountDeletion&&communitySafety&&privacy&&(syntheticOnly||(releaseApproved&&signup&&push));
   return send(res,writable?200:503,{contract:CONTRACT,channel,revision:SHA.test(revision)?revision:null,syntheticOnly,writable,accountDeletion,communitySafety,privacy,signup,push,releaseApproved});
 }
 if(method==='GET'&&p==='/api/mobile/registration')return send(res,200,{available:registrationEnabled()});
 if(method==='POST'&&['/api/mobile/signup/start','/api/mobile/signup/finish'].includes(p)){
   if(!registrationEnabled())return send(res,503,{error:'New native accounts are not enabled on this environment.'});
   const input=await body(req,4000);
   if(!input||typeof input!=='object'||Array.isArray(input))return send(res,400,{error:'Invalid registration request.'});
   const source=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',').pop().trim().slice(0,64);
   if(p.endsWith('/start')){const result=await registration.start(db,input,source);return send(res,result.status,result.error?{error:result.error}:{message:result.message});}
   const consent=moderation.consent(input,input.name,input.slug);if(consent)return send(res,consent.status,{error:consent.error});
   const result=registration.finish(db,input,source);
   if(result.error)return send(res,result.status,{error:result.error});
   Object.assign(result.dj,moderation.acceptance(input));const issued=issueMobileSession(result.state,result.dj);await save(issued.state);db=issued.state;result.commit();
   return send(res,201,{token:issued.token,expiresAt:issued.expiresAt,dj:publicDJ(result.dj)});
 }
 if(method==='POST'&&p==='/api/mobile/login'){
   const input=await body(req,3000);
   const identifier=typeof input?.identifier==='string'?input.identifier.trim().toLowerCase():'';
   if(!identifier||identifier.length>254||typeof input.password!=='string'||input.password.length<1||input.password.length>128)return send(res,400,{error:'Enter your email and password.'});
   const email=normalizeAccountEmail(identifier);
   const dj=email?(findEmailAccount(db.djs,email)||db.djs.find(x=>!x.recoveryContacts?.email&&normalizeAccountEmail(x.loginEmail)===email)):findByHandle(db.djs,identifier);
   // Share the existing DJ login limiter across the two endpoints.
   const loginKey=dj?.id||'unknown:'+identifier.slice(0,160);
   if(loginLimiter.blocked(loginKey))return send(res,429,{error:'Too many sign-in attempts. Try again in 15 minutes.'});
   if(!verifyPassword(dj,input.password)){loginLimiter.failed(loginKey);return send(res,401,{error:'Invalid email or password'});}
   const issued=issueMobileSession(db,dj);await save(issued.state);db=issued.state;loginLimiter.clear(loginKey);
   return send(res,200,{token:issued.token,expiresAt:issued.expiresAt,dj:publicDJ(dj)});
 }
 if(method==='POST'&&p==='/api/mobile/request-check'){
   const input=await body(req,2048);
   const dj=typeof input.slug==='string'&&findByHandle(db.djs,input.slug);
   if(!dj||dj.moderationHidden)return send(res,404,{error:'DJ not found'});
   if(typeof input.song!=='string'||typeof input.artist!=='string'||input.song.length>120||input.artist.length>120)return send(res,400,{error:'Enter song and artist.'});
   return send(res,200,{alreadyRequested:matchesActiveSong(db.requests.filter(r=>!moderation.hidden(db,r)),dj.id,input).length>0});
 }
 if(method==='POST'&&p==='/api/mobile/push/guest'){
   if(!mobilePushEnabled())return send(res,503,{error:'Native push is not configured.'});
   const {requestId,token:pushToken,enabled}=await body(req,2048)||{};
   if(!mobilePush.pushToken(pushToken)||typeof enabled!=='boolean')return send(res,400,{error:'Invalid notification registration'});
   const request=typeof requestId==='string'&&/^[a-f0-9]{48}$/.test(requestId)&&db.requests.find(r=>r.id===requestId&&Date.now()-r.created<requestReplyLifetime);
   if(!request||moderation.closed(db,request))return send(res,404,{error:'Request unavailable'});
   const next=mobilePush.setTarget(db,{scope:'guest',ref:request.id,token:pushToken,enabled});await save(next);db=next;
   return send(res,200,{enabled});
 }
 const session=mobileSession(req);
 if(!session)return send(res,401,{error:'Sign in required'});
 if(method==='POST'&&p==='/api/mobile/push/dj'){
   if(!mobilePushEnabled())return send(res,503,{error:'Native push is not configured.'});
   const {token:pushToken,enabled}=await body(req,2048)||{};
   if(!mobilePush.pushToken(pushToken)||typeof enabled!=='boolean')return send(res,400,{error:'Invalid notification registration'});
   const next=mobilePush.setTarget(db,{scope:'dj',ref:session.dj.id,sessionHash:session.session.hash,token:pushToken,enabled});await save(next);db=next;
   return send(res,200,{enabled});
 }
 if(method==='POST'&&p==='/api/mobile/account-deletion'){
   if(!deletionEnabled())return send(res,503,{error:'Account deletion is not enabled here.'});
   const result=deletionIntake.submit(db,await body(req,4000),{...deletionContext(req),authenticatedDJ:session.dj});
   if(result.error)return send(res,result.status,{error:result.error});
   await persistDeletion(result);
   return send(res,result.status,{request:result.receipt});
 }
 if(method==='GET'&&p==='/api/mobile/me')return send(res,200,{dj:publicDJ(session.dj),accountDeletionAvailable:deletionEnabled()});
 if(method==='POST'&&p==='/api/mobile/logout'){
   const revoked=revokeMobileSession(db,bearerToken(req.headers.authorization));const next={...revoked,mobilePushTargets:(revoked.mobilePushTargets||[]).filter(x=>x.sessionHash!==session.session.hash)};await save(next);db=next;
   return send(res,200,{ok:true});
 }
 return send(res,404,{error:'Mobile route not found'});
}
if(method==='POST'&&p==='/api/account/login'){
  return await universalLogin(req,res,db,{body,send,token,publicDJ,async saveState(state){await save(state);db=state;}});
}
if(method==='POST'&&p==='/api/signup'){let b=await body(req);const consent=moderation.consent(b,b.name,b.slug);if(consent)return send(res,consent.status,{error:consent.error});let name=String(b.name||'').trim().slice(0,70),slug=normalizeHandle(b.slug),password=String(b.password||''),loginEmail=normalizeAccountEmail(b.email);if(b.email!==undefined&&!loginEmail)return send(res,400,{error:'Enter a valid email address.'});if(loginEmail&&emailInUse(db,loginEmail))return send(res,409,{error:'This email is already registered. Sign in instead.'});if(!slug)return send(res,400,{error:'Use 3–35 letters, numbers or hyphens, or paste an Instagram profile link with a compatible username.'});if(!name||(password.length<8||password.length>128))return send(res,400,{error:'Enter your name and an 8–128 character password'});if(findByHandle(db.djs,slug)||(db.businessCards||[]).some(c=>String(c.slug).toLowerCase()===slug))return send(res,409,{error:'Username already taken. Please choose another.'});let d={id:token(),accountType:'dj',name,slug,...moderation.acceptance(b),...(loginEmail?{loginEmail}:{}),salt:token(),token:token(),tipUrl:'',requestsOpen:true,djStatus:'online',dashboardTourPending:true};d.passwordHash=makePasswordHash(d.salt,password);const nextState={...db,djs:[...db.djs,d]};await save(nextState);db=nextState;return send(res,200,{token:d.token,dj:publicDJ(d)})}
if (method === 'POST' && p === '/api/login') {
  const input = await body(req);
  const identifier = String(input?.identifier ?? input?.slug ?? '').trim().toLowerCase();
  const email = normalizeAccountEmail(identifier);
  const dj = email ? (findEmailAccount(db.djs, email) || db.djs.find(d=>!d.recoveryContacts?.email&&normalizeAccountEmail(d.loginEmail)===email)) : findByHandle(db.djs, identifier);
  const loginKey=dj?.id||'unknown:'+identifier.slice(0,160);
  if(loginLimiter.blocked(loginKey))return send(res,429,{error:'Too many sign-in attempts. Try again in 15 minutes.'});
  if(!verifyPassword(dj,input?.password)){loginLimiter.failed(loginKey);return send(res,401,{error:'Invalid email or password'});}
  loginLimiter.clear(loginKey);
  const nextDJ = {...dj, token: token()};
  const nextState = {...db, djs: db.djs.map(item => item === dj ? nextDJ : item)};
  await save(nextState);
  db = nextState;
  return send(res, 200, {token: nextDJ.token, dj: publicDJ(nextDJ)});
}
if (method === 'GET' && p === '/api/djs') {
  const djs = db.djs.filter(dj => (dj.accountType ?? 'dj') === 'dj'&&!dj.moderationHidden).map(dj => ({
    name: dj.name,
    slug: dj.slug,
    requestsOpen: dj.requestsOpen !== false,
    djStatus: dj.requestsOpen !== false ? 'online' : dj.djStatus === 'live' ? 'live' : 'offline'
  })).sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
  return send(res, 200, {djs});
}
if (method === 'GET' && /^\/api\/track-preview\/[a-z0-9-]{3,35}$/.test(p)) {
  const dj = findByHandle(db.djs, p.split('/')[3]);
  const track = formatNowPlaying(dj?.moderationHidden?null:dj?.nowPlaying);
  const preview = await trackPreview(track);
  return send(res, 200, {preview, song: track?.song || '', artist: track?.artist || ''});
}
if(method==='GET'&&p.startsWith('/api/dj/')){let slug=decodeURIComponent(p.split('/')[3]||''),d=findByHandle(db.djs, slug);if(!d||d.moderationHidden)return send(res,404,{error:'DJ not found'});return send(res,200,{dj:publicDJ(d),smsAvailable,canEdit:Boolean(d.id && auth(req)?.id===d.id)})}
if(method==='GET'&&p==='/api/announcements')return send(res,200,{announcements:db.announcements.filter(a=>a.published).slice(-20).reverse()});
if(method==='POST'&&p.startsWith('/api/booking/')){let slug=p.split('/')[3],d=findByHandle(db.djs, slug);if(!d||d.moderationHidden)return send(res,404,{error:'DJ not found'});let b=await body(req);if(!String(b.email||'').includes('@')||!String(b.name||'').trim())return send(res,400,{error:'Name and valid email required'});db.bookings.push({id:token(),djId:d.id,name:String(b.name).slice(0,90),email:String(b.email).slice(0,160),phone:String(b.phone||'').slice(0,40),date:String(b.date||'').slice(0,30),details:String(b.details||'').slice(0,800),created:Date.now(),status:'new'});await save();return send(res,200,{ok:true})}
const receiptId = /^\/api\/request-status\/([a-f0-9]{48})$/.exec(p)?.[1];
if (receiptId && ['GET', 'PATCH'].includes(method)) {
  // The random receipt ID grants access to just this request.
  const request = db.requests.find(item => item.id === receiptId);
  if (!request) return send(res, 404, {error: 'Request not found'});
  if (method === 'GET') return send(res, 200, guestReceipt(request));
  if(moderation.closed(db,request))return send(res,403,{error:'This conversation is closed.'});

  const {reaction,clientMessageId} = await body(req);
  const messageKey=mobileMessageKey(clientMessageId);
  if(messageKey===false)return send(res,400,{error:'Invalid reply retry key.'});
  const prior=messageKey&&request.guestReactionEvents?.find(x=>x.mobileMessageKey===messageKey);
  if(prior)return prior.value===reaction?send(res,200,guestReceipt(request)):send(res,409,{error:'Reply retry key has already been used.'});
  if (!guestReactions.includes(reaction)) return send(res, 400, {error: 'Choose an emoji reply.'});
  if (Date.now() - request.created >= requestReplyLifetime) return send(res, 409, {error: 'Quick replies have closed for this request.'});
  const updated = attachMessageKey(appendReplyEvent({...request, reaction}, 'guestReactionEvents', reaction),'guestReactionEvents',messageKey);
  const nextState = withMobilePush({...db, requests: db.requests.map(item => item === request ? updated : item)},{scope:'dj',ref:request.djId,eventId:'guest-reply:'+request.id+':'+updated.guestReactionEvents.at(-1).id,kind:'guest-reply',requestId:request.id});
  await save(nextState);
  db = nextState;
  void phonePush.send(request.djId, 'reply', undefined, undefined, request.id).catch(() => console.warn('Reply push could not be delivered'));
  return send(res, 200, guestReceipt(updated));
}
if (method === 'POST' && (p.startsWith('/api/request/') || p==='/api/table-request')) {
  const input = await body(req);
  let dj,station;
  if(p==='/api/table-request'){
    station=tableStation(req,db);
    if(!station)return send(res,403,{error:'Station inactive. Contact venue staff.'});
    const now=Date.now(),set=(db.venueSets||[]).find(x=>x.id===input.venueSet&&x.venueId===station.venueId&&x.start<=now&&now<x.end);
    if(!set)return send(res,409,{error:'The DJ set has changed. Please try again.'});
    dj=db.djs.find(x=>x.id===set.djId);
    if(db.requests.some(x=>x.tableStationId===crypto.createHash('sha256').update(station.id).digest('hex')&&now-x.created<10000))return send(res,429,{error:'Please wait a few seconds before sending another request.'});
    input.guest=station.label;input.smsOptIn=false;
  }else dj=findByHandle(db.djs,p.split('/')[3]);
  if (!dj||dj.moderationHidden) return send(res, 404, {error: 'DJ not found'});
  const safety=moderation.requestGate(db,dj,input);if(safety.error)return send(res,safety.status,{error:safety.error});
  // A high-entropy idempotency key lets a guest retry an ambiguous network
  // response without enqueueing the same request or re-sending alerts.
  let mobileRequestKey, mobileRequestFingerprint;
  if(!station && input.clientRequestId!==undefined){
    if(typeof input.clientRequestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.clientRequestId))return send(res,400,{error:'Invalid request retry key.'});
    mobileRequestKey=crypto.createHash('sha256').update(input.clientRequestId.toLowerCase()).digest('hex');
    mobileRequestFingerprint=crypto.createHash('sha256').update(JSON.stringify([input.kind,input.song,input.artist,input.birthdayName,input.guest,input.message,input.venueSet,input.smsOptIn,input.smsPhone,...(safety.key?[safety.key]:[])])).digest('hex');
    const existing=db.requests.find(r=>r.djId===dj.id&&r.mobileRequestKey===mobileRequestKey);
    if(existing){
      if(existing.mobileRequestFingerprint!==mobileRequestFingerprint)return send(res,409,{error:'A retry key cannot be reused for a different request.'});
      return send(res,200,{ok:true,id:existing.id,alreadyRequested:Boolean(existing.songAlreadyRequested),tipCheckout:requestCheckout(existing,dj),smsRequested:Boolean(existing.smsPhone)});
    }
  }
  if (dj.requestsOpen === false) return send(res, 403, {error: 'Requests are closed'});
  const message = String(input.message || '').trim().slice(0, 250);
  const request = {id: token(), ...(safety.key?{moderationGuestKey:safety.key,termsVersion:moderation.VERSION}:{}), tipReference: 'rdreq_' + token(), djId: dj.id, message, status: 'pending', created: Date.now(), ...(station?{tableStationId:crypto.createHash('sha256').update(station.id).digest('hex'),tableLabel:station.label}:{})};
  if (input.venueSet !== undefined) {
    const venue = venueForRequest(db, dj, input.venueSet, request.created);
    if (!venue) return send(res, 409, {error: 'That venue set has ended. Scan the venue QR again for the current DJ.'});
    Object.assign(request, {venueId: venue.id, venueName: venue.name, venueSet: input.venueSet});
  }
  if(input.tableConnect!==undefined){
    const table=resolveTableRequest(db,input.tableConnect,dj,input.venueSet,request.created);
    if(!table||station)return send(res,409,{error:'This table or DJ set has changed. Scan the table QR again.'});
    Object.assign(request,{venueConnectTableId:table.id,tableLabel:'Table '+String(table.number).padStart(2,'0')});
  }
  if (input.kind === 'birthday') {
    const birthdayName = String(input.birthdayName || '').trim().slice(0, 80);
    if (!birthdayName || !message) {
      return send(res, 400, {error: 'Enter the birthday name and message'});
    }
    Object.assign(request, {kind: 'birthday', birthdayName});
  } else {
    const song = String(input.song || '').trim().slice(0, 120);
    const artist = String(input.artist || '').trim().slice(0, 120);
    if (!song || !artist) return send(res, 400, {error: 'Song and artist required'});
    Object.assign(request, {song, artist, guest: String(input.guest || '').slice(0, 60)});
    const matches=matchesActiveSong(db.requests.filter(r=>!moderation.hidden(db,r)),dj.id,{song,artist,venueSet:request.venueSet},request.created);
    if(matches.length)Object.assign(request,{songAlreadyRequested:true,songGroupId:matches[0].songGroupId||matches[0].id});
  }
  if (input.smsOptIn === true) {
    if (!smsAvailable) return send(res, 503, {error: 'Text alerts are unavailable. Uncheck the text option to send your request.'});
    const phone = smsNumber(input.smsPhone);
    if (!phone) return send(res, 400, {error: 'Enter a valid US mobile number.'});
    const key = smsRateKey(phone);
    const recent = db.requests.filter(item => item.smsKey === key && request.created - item.created < smsRateWindow);
    if (recent.length >= 3) return send(res, 429, {error: 'This number has reached its text alert limit. Uncheck the text option to send your request.'});
    Object.assign(request, {smsPhone: phone, smsKey: key, smsConsentAt: request.created});
  }

  // Only charge the rate limit for a valid, new request. Existing retry keys
  // were resolved above and never consume this quota twice.
  const quota=moderation.requestQuota(safety.key,String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',').pop().trim());
  if(quota)return send(res,quota.status,{error:quota.error});
  if(mobileRequestKey)Object.assign(request,{mobileRequestKey,mobileRequestFingerprint});
  const nextState = withMobilePush({...db, requests: [...db.requests, request]},{scope:'dj',ref:dj.id,eventId:'request:'+request.id,kind:request.kind==='birthday'?'birthday':'song',requestId:request.id});
  await save(nextState);
  db = nextState;
  notifyDJByText(dj, request.kind);
  void phonePush.send(dj.id, request.kind === 'birthday' ? 'birthday' : 'song', undefined, undefined, request.id)
    .catch(() => console.warn('Could not send a DJ phone alert'));
  return send(res, 200, {ok: true, id: request.id, alreadyRequested:Boolean(request.songAlreadyRequested), tipCheckout: requestCheckout(request, dj), smsRequested: Boolean(request.smsPhone)});
}

let d=auth(req);if(p.startsWith('/api/me')||p.startsWith('/api/requests')||p==='/api/now-playing'||p.startsWith('/api/bookings')){if(!d)return send(res,401,{error:'Sign in required'});
if(p==='/api/me/logout'&&method==='POST'){
  const next={...d};delete next.token;
  const nextState={...db,djs:db.djs.map(item=>item.id===d.id?next:item)};
  await save(nextState);db=nextState;return send(res,200,{ok:true});
}
if (p === '/api/me/connect/status' && method === 'GET') {
  try { return send(res,200,await connectStatus(d)); }
  catch { return send(res,503,{error:'Could not check payment activation. Please try again.'}); }
}
if (p === '/api/me/connect/activate' && method === 'POST') {
  if(!connectAvailable()) return send(res,503,{error:'Automatic payment activation is not available yet.'});
  try {
    if(!d.stripeConnectId) {
      // Supported Accounts v1 controller model: Stripe collects requirements, fees
      // and negative-balance responsibility; each DJ owns their direct charges.
      // No alternate credentials or retries across API versions on permission errors.
      // Stripe's documented defaults for Accounts v1 give the connected
      // account its full Dashboard, its own fees, and Stripe-collected KYC.
      // Omit optional controller/capability overrides during initial creation.
      const attempt = Number.isSafeInteger(d.stripeConnectProfileRetry) ? d.stripeConnectProfileRetry : 0;
      const a=await connectStripe('/v1/accounts',{method:'POST',idempotency:'rl-connect-'+d.id+'-profile-account-v1-'+attempt,data:{country:'US'}});
      if(!/^acct_[A-Za-z0-9]+$/.test(a.id||'')) throw Error('Invalid account');
      d=await updateConnectRecord(d,{stripeConnectId:a.id,stripeConnectVersion:'v1',stripeConnectReady:false});
    }
    // Pending accounts can resume directly, without a status read blocking onboarding.
    if (d.stripeConnectTipLink) {
      const status=await connectStatus(d);
      if(status.active) return send(res,200,status);
    }
    const returnUrl=connectOrigin+'/?view=dj&tab=tips&connect=return';
    const refreshUrl=connectOrigin+'/?view=dj&tab=tips&connect=refresh';
    const link=d.stripeConnectVersion==='v1'
      ? await connectStripe('/v1/account_links',{method:'POST',data:{account:d.stripeConnectId,type:'account_onboarding','collection_options[fields]':'eventually_due',return_url:returnUrl,refresh_url:refreshUrl}})
      : await connectStripe('/v2/core/account_links',{method:'POST',data:{account:d.stripeConnectId,use_case:{type:'account_onboarding',account_onboarding:{configurations:['merchant'],collection_options:{fields:'eventually_due'},return_url:returnUrl,refresh_url:refreshUrl}}}});
    const next=new URL(link.url);
    // Accounts v2 returns accounts.stripe.com; older hosted onboarding uses connect.stripe.com.
    if(next.protocol!=='https:'||!['accounts.stripe.com','connect.stripe.com'].includes(next.hostname)||next.username||next.password||next.port) {
      console.warn('REQUESTDROP Connect: unexpected hosted onboarding URL origin');
      throw Error('Invalid onboarding link');
    }
    return send(res,200,{url:next.href});
  } catch (error) {
    const code = error.stripeCode || 'unknown';
    if (error.stripeStatus === 400 && error.stripeOperation === '/v1/accounts' && error.stripeCategory === 'platform_registration') {
      // Stripe caches even definitive failures for an idempotency key.
      // Only rotate after a known pre-creation rejection; preserve the key for
      // timeouts, ambiguous errors, and successful account creation.
      const latest = db.djs.find(item=>item.id===d.id);
      if (latest && !latest.stripeConnectId && (latest.stripeConnectProfileRetry || 0) === (d.stripeConnectProfileRetry || 0)) {
        await updateConnectRecord(latest,{stripeConnectProfileRetry:(latest.stripeConnectProfileRetry || 0)+1});
      }
      return send(res,503,{error:'REQUESTDROP must finish its Stripe Connect platform profile before DJs can activate payments. No payment was made.'});
    }
    if (error.stripeStatus === 403 || ['account_create_activation_required','cannot_create_connected_account','cannot_create_new_account_rejected','account_creation_blocked_due_to_suspicious_activity','accounts_v2_access_blocked','account_creation_liability_unacknowledged','account_creation_requirement_collection_unacknowledged','permission_denied'].includes(code)) {
      return send(res,503,{error:'Stripe has blocked account setup. REQUESTDROP support needs to resolve the platform permissions.'+(error.stripeRequestId?' Reference: '+error.stripeRequestId: '')+' No payment was made.'});
    }
    console.warn('REQUESTDROP Connect: onboarding did not open',code);
    const reference = error.stripeRequestId ? ' Reference: '+error.stripeRequestId+'.' : '';
    const explanation = error.stripeCategory === 'platform_registration' ? 'Stripe requires REQUESTDROP to finish Connect platform registration.' :
      error.stripeStatus === 400 ? 'Stripe rejected the account setup details. REQUESTDROP support needs to inspect this request.' :
      'Secure setup could not open. Tap Activate again to resume.';
    return send(res,503,{error:explanation+reference+' No payment was made.'});
  }
}
if (method === 'GET' && p === '/api/me/phone-alerts') {
  let pushRegistered = null;
  try { pushRegistered = await phonePush.hasSubscription(d.id); }
  catch (error) { console.warn('REQUESTDROP: notification registration status unavailable'); }
  return send(res, 200, {text: djTextState(d), pushRegistered});
}
if (method === 'GET' && p === '/api/me/phone-push/key') {
  return send(res, 200, {publicKey: await phonePush.publicKey()});
}
if (method === 'POST' && p === '/api/me/phone-push/subscription') {
  const subscription = validatedSubscription(await body(req, 4096));
  if (!subscription) return send(res, 400, {error: 'This notification subscription is invalid.'});
  await phonePush.subscribe(d.id, subscription);
  return send(res, 200, {enabled: true});
}
if (method === 'DELETE' && p === '/api/me/phone-push/subscription') {
  const endpoint = pushEndpoint((await body(req, 4096)).endpoint);
  if (!endpoint) return send(res, 400, {error: 'Invalid notification endpoint.'});
  await phonePush.unsubscribe(d.id, endpoint);
  return send(res, 200, {enabled: false});
}
if (method === 'POST' && p === '/api/me/phone-push/test') {
  const endpoint = pushEndpoint((await body(req, 4096)).endpoint);
  if (!endpoint) return send(res, 400, {error: 'Invalid notification endpoint.'});
  const accepted = await phonePush.test(d.id, endpoint);
  if (accepted === null) return send(res, 429, {error: 'Wait a few seconds before sending another test.'});
  if (!accepted) return send(res, 502, {error: 'Could not send a test. Turn phone banners off and back on.'});
  return send(res, 200, {accepted: true});
}
if (method === 'PATCH' && p === '/api/me/request-texts') {
  const {enabled} = await body(req, 1024);
  if (typeof enabled !== 'boolean') return send(res, 400, {error: 'Choose whether to receive request texts.'});
  const phone = verifiedDJPhone(d);
  if (enabled && (!smsAvailable || !phone)) return send(res, 409, {error: 'Text alerts require an available texting service and a verified mobile number.'});
  const nextDJ = {...d};
  if (enabled) nextDJ.requestTextPhone = phone;
  else delete nextDJ.requestTextPhone;
  const nextState = {...db, djs: db.djs.map(dj => dj.id === d.id ? nextDJ : dj)};
  await save(nextState);
  db = nextState;
  return send(res, 200, {text: djTextState(nextDJ)});
}
if (method === 'GET' && p === '/api/me/qr-scans') {
  const qrScans = await bestEffort(djQrScans.counts(d.id), null);
  return send(res, 200, {qrScans});
}
if (method === 'PATCH' && p === '/api/me/zelle') {
  const {recipient, recipientName, expectedProfileId} = await body(req,2048);
  if (expectedProfileId !== d.id) return send(res,403,{error:'You can only edit your own payment settings.'});
  const normalized = normalizeZelleRecipient(recipient);
  if (normalized === null) return send(res,400,{error:'Enter a valid Zelle email or U.S. phone number.'});
  const name = typeof recipientName === 'string' ? recipientName.trim().replace(/\s+/g,' ') : '';
  if (normalized && (!name || name.length > 100 || /[\x00-\x1f\x7f]/.test(name))) return send(res,400,{error:'Enter the name shown on your Zelle account (up to 100 characters).'});
  const nextDJ = {...d,zelleRecipient:normalized,zelleRecipientName:normalized?name:''};
  const nextState = {...db,djs:db.djs.map(item=>item.id===d.id?nextDJ:item)};
  await save(nextState); db=nextState;
  return send(res,200,{dj:publicDJ(nextDJ)});
}
if (method === 'POST' && p === '/api/me/manual-tips') {
  const {id,cents,paymentMethod,created,requestId} = await body(req,2048);
  const allowed = ['venmo','cashapp','paypal','applepay','googlepay','cash','zelle','other'];
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || !Number.isSafeInteger(cents) || cents < 1 || cents > 1000000 || !allowed.includes(paymentMethod) || !Number.isSafeInteger(created) || created < 946684800000 || created > Date.now()) return send(res,400,{error:'Enter a valid amount, payment method and past date.'});
  if ((db.manualTips || []).some(t => t.djId === d.id && t.id === id)) return send(res,200,{tipSummary:stripeTips.tipSummary(db,d.id)});
  if (requestId && !db.requests.some(request=>request.id===requestId && request.djId===d.id)) return send(res,404,{error:'Request not found'});
  const nextState = {...db,manualTips:[...(db.manualTips || []),{id,djId:d.id,cents,method:paymentMethod,created,...(requestId?{requestId}:{})}]};
  await save(nextState); db=nextState;
  return send(res,201,{tipSummary:stripeTips.tipSummary(db,d.id)});
}
if (method === 'DELETE' && p === '/api/me/manual-tips') {
  const {id} = await body(req,1024);
  const nextState = {...db,manualTips:(db.manualTips || []).filter(t => !(t.djId === d.id && t.id === id))};
  await save(nextState); db=nextState;
  return send(res,200,{tipSummary:stripeTips.tipSummary(db,d.id)});
}
if (method === 'GET' && p === '/api/me') {
  const profile = {dj: publicDJ(d), bridgeKey: d.bridgeKey || null, manualTipLinks: {...(d.tipLinks || {})}};
  if (d.stripeConnectTipLink) for (const key of Object.keys(profile.manualTipLinks)) if (profile.manualTipLinks[key] === d.stripeConnectTipLink) delete profile.manualTipLinks[key];
  if (url.searchParams.get('dashboard') === '1') {
    profile.activity = djRequestActivity(d.id);
    profile.dashboardTourPending = d.dashboardTourPending === true;
  }
  return send(res, 200, profile);
}
if (method === 'POST' && p === '/api/me/dashboard-tour-complete') {
  if (d.dashboardTourPending === true) {
    const nextDJ = {...d, dashboardTourPending: false};
    const nextState = {...db, djs: db.djs.map(dj => dj.id === d.id ? nextDJ : dj)};
    await save(nextState);
    db = nextState;
  }
  return send(res, 200, {completed: true});
}
if (method === 'PATCH' && p === '/api/me') {
  const updates = await body(req, 220000);
  // Native clients may update profile and availability, not payout configuration.
  if(mobileSession(req)&&(!updates||typeof updates!=='object'||Array.isArray(updates)||Object.keys(updates).some(k=>!['expectedProfileId','name','slug','profile','djStatus','requestsOpen','photo','termsVersion','guestKey'].includes(k))))
    return send(res,403,{error:'This operation is not available in the native DJ session.'});

  if (updates.expectedProfileId !== undefined && updates.expectedProfileId !== d.id) return send(res,403,{error:'You can only edit your own DJ profile.'});
  const nextDJ = {...d};

  if (updates.slug !== undefined) {
    const result = changeHandle(db.djs, d, updates.slug);
    if (result.error) return send(res, result.status, {error: result.error});
    if(result.slug!==d.slug&&(db.businessCards||[]).some(c=>String(c.slug).toLowerCase()===result.slug))return send(res,409,{error:'Username already taken. Please choose another.'});
    Object.assign(nextDJ, result);
  }

  if (updates.name !== undefined) {
    nextDJ.name = String(updates.name).trim().slice(0, 70) || d.name;
  }
  if (updates.djStatus !== undefined) {
    if (!['online','live','offline'].includes(updates.djStatus)) return send(res,400,{error:'Invalid DJ status'});
    nextDJ.djStatus=updates.djStatus;
    nextDJ.requestsOpen=updates.djStatus==='online';
  } else if (typeof updates.requestsOpen === 'boolean') {
    nextDJ.requestsOpen=updates.requestsOpen;
    nextDJ.djStatus=updates.requestsOpen?'online':'offline';
  }

  if (updates.tipUrl !== undefined) {
    const checked=checkedManualPayment(String(updates.tipUrl??'').trim(),d,'other');
    if(checked.error)return send(res,400,{error:checked.error});
    if(!checked.skip)nextDJ.tipUrl=checked.link;
  }

  if (updates.tipLinks !== undefined) {
    if (!updates.tipLinks || typeof updates.tipLinks !== 'object' || Array.isArray(updates.tipLinks)) {
      return send(res, 400, {error: 'Invalid payment links'});
    }
    nextDJ.tipLinks = {...d.tipLinks};
    const paymentFields = {wallet: 'Apple Pay / Google Pay checkout', cashapp: 'Cash App', venmo: 'Venmo', paypal: 'PayPal', other: 'Other payment link'};
    for (const [key, label] of Object.entries(paymentFields)) {
      if (!Object.hasOwn(updates.tipLinks, key)) continue;
      const link = String(updates.tipLinks[key] ?? '').trim();
      const checked=checkedManualPayment(link,d,key);
      if(checked.error)return send(res,400,{error:label+': '+checked.error});
      if(checked.skip)continue;
      if(!checked.link)delete nextDJ.tipLinks[key];
      else nextDJ.tipLinks[key]=checked.link;
    }
  }

  if (updates.photo !== undefined) {
    if (updates.photo === null) {
      delete nextDJ.photo;
      delete nextDJ.photoVersion;
    } else {
      const data = updates.photo;
      if (typeof data !== 'string' || data.length > 200000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
        return send(res, 400, {error: 'Choose a JPEG profile image up to 150 KB'});
      }
      const jpeg = Buffer.from(data, 'base64');
      if (jpeg.length < 5 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg.at(-2) !== 0xff || jpeg.at(-1) !== 0xd9) {
        return send(res, 400, {error: 'Invalid JPEG profile image'});
      }
      nextDJ.photo = data;
      nextDJ.photoVersion = crypto.createHash('sha256').update(jpeg).digest('hex').slice(0, 24);
    }
  }

  if (updates.profile !== undefined) {
    if (!updates.profile || typeof updates.profile !== 'object' || Array.isArray(updates.profile)) {
      return send(res, 400, {error: 'Invalid contact card'});
    }
    nextDJ.profile = {...d.profile};
    if (Object.hasOwn(updates.profile, 'city')) {
      const input = updates.profile.city;
      if (typeof input !== 'string') return send(res, 400, {error: 'Enter a city or leave it blank'});
      const city = input.replace(/\s+/g, ' ').trim();
      if (city.length > 80) return send(res, 400, {error: 'City must be 80 characters or fewer'});
      nextDJ.profile.city = city;
    }
    if (Object.hasOwn(updates.profile, 'realName')) {
      if (typeof updates.profile.realName !== 'string') return send(res, 400, {error: 'Enter a real name or leave it blank'});
      const realName = updates.profile.realName.replace(/\s+/g, ' ').trim();
      if (realName.length > 80) return send(res, 400, {error: 'Real name must be 80 characters or fewer'});
      nextDJ.profile.realName = realName;
    }
    const socialFields = {instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', youtube: 'YouTube', website: 'Website'};
    for (const key of [...Object.keys(socialFields), 'email', 'phone', 'bio', 'headline']) {
      if (!Object.hasOwn(updates.profile, key)) continue;
      const value = String(updates.profile[key] ?? '').trim();
      if (socialFields[key] && value && !isHttpsLink(value, 160)) {
        return send(res, 400, {error: socialFields[key] + ' must be a valid HTTPS link (up to 160 characters)'});
      }
      nextDJ.profile[key] = value.slice(0, key === 'bio' ? 500 : 160);
    }
  }

  if(['name','slug','profile','photo'].some(k=>Object.hasOwn(updates,k))){const safety=moderation.consent(updates,updates.name,updates.slug,...Object.values(updates.profile||{}));if(safety)return send(res,safety.status,{error:safety.error});Object.assign(nextDJ,moderation.acceptance(updates));}
  const nextState = {...db, djs: db.djs.map(dj => dj.id === d.id ? nextDJ : dj)};
  await save(nextState);
  db = nextState;
  const result = {dj: publicDJ(nextDJ)};
  if (updates.tipUrl !== undefined || updates.tipLinks !== undefined) {
    result.manualTipLinks = {...(nextDJ.tipLinks || {})};
    if (nextDJ.stripeConnectTipLink) for (const key of Object.keys(result.manualTipLinks)) if (result.manualTipLinks[key] === nextDJ.stripeConnectTipLink) delete result.manualTipLinks[key];
  }
  return send(res, 200, result);
}
if (method === 'POST' && p === '/api/me/serato-companion') {
  const {zipSync, strToU8} = require('fflate');
  const directory = path.join(__dirname, 'serato-bridge');
  const files = Object.fromEntries(
    [
      'bridge.cjs', 'package.json', 'package-lock.json',
      'Start-REQUESTLINE.command', 'Start-REQUESTLINE.cmd',
      'Enable-REQUESTLINE-Background.command', 'Disable-REQUESTLINE-Background.command'
    ]
      .map(name => {
        const mode = name.endsWith('.command') ? 0o100755 : 0o100644;
        return [name.replace(/-REQUESTLINE(?=[.-])/g, '-REQUESTDROP'), [fs.readFileSync(path.join(directory, name)), {os: 3, attrs: mode << 16}]];
      })
  );
  const bridgeKey = d.bridgeKey || token();
  files['connection.json'] = [strToU8(JSON.stringify({bridgeKey})), {os: 3, attrs: 0o100600 << 16}];
  const archive = zipSync(files);
  if (!d.bridgeKey) {
    d.bridgeKey = bridgeKey;
    await save();
  }
  res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': 'attachment; filename="REQUESTDROP-Serato-Companion.zip"',
    'Cache-Control': 'private, no-store'
  });
  return res.end(archive);
}
if(method==='POST'&&p==='/api/me/bridge-key'){d.bridgeKey=token();await save();return send(res,200,{bridgeKey:d.bridgeKey})}
if(method==='GET'&&p==='/api/bookings')return send(res,200,{bookings:db.bookings.filter(x=>x.djId===d.id).sort((a,b)=>b.created-a.created)});
if (method === 'GET' && p === '/api/requests') {
  const activity = djRequestActivity(d.id);
  const qrScans = await bestEffort(djQrScans.counts(d.id), null);
  return send(res, 200, {...activity, qrScans});
}
const replyRequestId = /^\/api\/requests\/([a-f0-9]{48})\/quick-reply$/.exec(p)?.[1];
if (method === 'PATCH' && replyRequestId) {
  const request = db.requests.find(item => item.id === replyRequestId && item.djId === d.id);
  if (!request) return send(res, 404, {error: 'Request not found'});
  if(moderation.closed(db,request))return send(res,403,{error:'This conversation is closed.'});
  const {reply,clientMessageId} = await body(req);
  const messageKey=mobileMessageKey(clientMessageId);
  if(messageKey===false)return send(res,400,{error:'Invalid reply retry key.'});
  const prior=messageKey&&request.djReplyEvents?.find(x=>x.mobileMessageKey===messageKey);
  if(prior)return prior.value===reply?send(res,200,{ok:true}):send(res,409,{error:'Reply retry key has already been used.'});
  if (typeof reply !== 'string' || !Object.hasOwn(quickReplies, reply) ||
      (reply === 'mic-soon' && request.kind !== 'birthday')) {
    return send(res, 400, {error: 'Choose a quick reply for this request.'});
  }
  if (Date.now() - request.created >= requestReplyLifetime) return send(res, 409, {error: 'Quick replies have closed for this request.'});
  const updated = attachMessageKey(appendReplyEvent({...request, quickReply: reply}, 'djReplyEvents', reply),'djReplyEvents',messageKey);
  const nextState = withMobilePush({...db, requests: db.requests.map(item => item === request ? updated : item)},{scope:'guest',ref:request.id,eventId:'dj-reply:'+request.id+':'+updated.djReplyEvents.at(-1).id,kind:'dj-reply',requestId:request.id});
  await save(nextState);
  db = nextState;
  return send(res, 200, {ok: true});
}
if (method === 'PATCH' && p.startsWith('/api/requests/')) {
  const request = db.requests.find(item => item.id === p.split('/')[3] && item.djId === d.id);
  if (!request) return send(res, 404, {error: 'Request not found'});
  if(moderation.closed(db,request))return send(res,403,{error:'This conversation is closed.'});
  const {status, passReason} = await body(req);
  if (!['pending', 'accepted', 'played', 'skipped'].includes(status)) return send(res, 400, {error: 'Invalid status'});
  if (status === 'skipped' && (typeof passReason !== 'string' || !Object.hasOwn(passReasons(request.kind), passReason))) {
    return send(res, 400, {error: 'Choose a reason for passing on this request.'});
  }
  const updated = {...request, status};
  if (status === 'skipped') updated.passReason = passReason;
  else delete updated.passReason;
  const notify = status === 'accepted' && request.smsPhone && !request.smsStatus;
  if (notify) {
    delete updated.smsPhone;
    updated.smsStatus = 'unconfirmed';
  }
  const updatedState = {...db, requests: db.requests.map(item => item === request ? updated : item)};
  const nextState = status!==request.status&&status!=='pending'?withMobilePush(updatedState,{scope:'guest',ref:request.id,eventId:'status:'+request.id+':'+token(),kind:status==='skipped'?'declined':status,requestId:request.id}):updatedState;
  // Save the acceptance and consume the phone number before starting the one-time send.
  await save(nextState);
  db = nextState;
  if (!notify) return send(res, 200, {ok: true});
  if (smsAvailable && Date.now() - request.created < smsLifetime) {
    const result = await sendAcceptedText(request.smsPhone, request.kind);
    if (result === 'submitted') {
      const notified = {...updated, smsStatus: result};
      const confirmed = {...db, requests: db.requests.map(item => item === updated ? notified : item)};
      await save(confirmed);
      db = confirmed;
      return send(res, 200, {ok: true, smsStatus: result});
    }
  }
  return send(res, 200, {ok: true, smsStatus: updated.smsStatus});
}
if(method==='POST'&&p==='/api/now-playing'){let b=await body(req);d.nowPlaying={song:String(b.song||'').slice(0,240),artist:String(b.artist||'').slice(0,120),updated:Date.now(),source:'companion/manual'};await save();return send(res,200,{ok:true})}}
if (p === '/api/admin/venue-logos' || p.startsWith('/api/admin/venue-logos/')) {
  const secret = process.env.ADMIN_KEY;
  if (!secret || req.headers['x-admin-key'] !== secret) return send(res, 401, {error: 'Admin key required'});
  return await handleVenueLogoAdmin(req, res, url, db, {
    body, send,
    async saveState(state) {
      await save(state);
      db = state;
    }
  });
}
if(p.startsWith('/api/admin/')){const secret=process.env.ADMIN_KEY;if(!secret||req.headers['x-admin-key']!==secret)return send(res,401,{error:'Admin key required'});if(method==='GET'&&p==='/api/admin/overview')return send(res,200,{djs:db.djs.map(publicDJ),bookings:db.bookings,announcements:db.announcements});if(method==='POST'&&p==='/api/admin/announcements'){let b=await body(req),title=String(b.title||'').trim().slice(0,120),message=String(b.message||'').trim().slice(0,1000);if(!title||!message)return send(res,400,{error:'Title and message required'});let a={id:token(),title,message,published:true,created:Date.now()};db.announcements.push(a);await save();return send(res,200,{announcement:a})}if(method==='DELETE'&&p.startsWith('/api/admin/announcements/')){db.announcements=db.announcements.filter(a=>a.id!==p.split('/')[4]);await save();return send(res,200,{ok:true})}}
if(method==='POST'&&p==='/api/bridge/now-playing'){
 const b=await body(req),d=db.djs.find(x=>x.bridgeKey&&x.bridgeKey===String(req.headers['x-bridge-key']||''));
 if(!d)return send(res,401,{error:'Invalid bridge key'});
 if(!b||typeof b!=='object'||Array.isArray(b)||[b.song,b.artist].some(v=>v!==undefined&&v!==null&&typeof v!=='string'))return send(res,400,{error:'Invalid now-playing metadata.'});
 const song=String(b.song||'').slice(0,240),artist=String(b.artist||'').slice(0,120);
 // The companion publishes metadata directly, without interactive terms consent.
 // Apply the same narrow UGC screening rather than allowing an unmoderated path.
 if(moderation.enabled()&&moderation.objectionable(song,artist))return send(res,400,{error:'This metadata appears to violate the community rules.'});
 d.nowPlaying={song,artist,updated:Date.now(),source:b.heartbeat===true?'serato-live':'companion'};await save();return send(res,200,{ok:true});
}
return send(res,404,{error:'Not found'});
}catch(e){if(pool){console.error('Request failed');try{db=(await pool.query('SELECT payload FROM requestline_private.app_state WHERE id=1')).rows[0].payload}catch{process.exit(1)}return send(res,503,{error:'Temporary server error; please retry'})}return send(res,400,{error:e.message||'Request failed'})}}
// Expire stored phone numbers from requests the DJ has not accepted in time.
async function expireRequestSms() {
  const cutoff = Date.now() - smsLifetime;
  if (!db.requests.some(request => request.created <= cutoff && (request.smsPhone || request.smsKey))) return;
  const requests = db.requests.map(request => request.created <= cutoff && (request.smsPhone || request.smsKey)
    ? excludeSmsDetails(request) : request);
  const nextState = {...db, requests};
  await save(nextState);
  db = nextState;
}
setInterval(() => {
  queue = queue.then(expireRequestSms).catch(() => console.error('Could not expire request SMS details'));
}, smsRateWindow).unref();
const server=http.createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security','max-age=31536000');
  let p;try{p=new URL(req.url,'http://localhost').pathname;}catch{return send(res,400,{error:'Invalid request'});}
  // Both public domains use this same authentication backend.
  // Digital Asset Links lets supported password managers suggest existing
  // credentials without copying passwords or transferring session tokens.
  if(req.method==='GET' && p==='/.well-known/assetlinks.json'){
    const sites=['https://requestdrop.us','https://requestline-ylof.onrender.com'];
    const host=String(req.headers.host||'').toLowerCase().replace(/:443$/,'');
    if(!sites.some(site=>new URL(site).host===host))return send(res,404,{error:'Not found'});
    return send(res,200,sites.map(site=>({
      relation:['delegate_permission/common.get_login_creds'],
      target:{namespace:'web',site}
    })));
  }
  // Redirect legacy human-facing links while keeping installed clients,
  // API calls, payment webhooks, table stations and password association intact.
  const legacyHost=String(req.headers.host||'').toLowerCase().replace(/:443$/,'')==='requestline-ylof.onrender.com';
  const publicPage=['/','/index.html','/venues','/djs','/plans','/business-card','/widget.html','/companion.html','/admin.html','/account-deletion','/privacy-policy','/privacy','/community-rules','/terms','/support','/table-connect','/venue-connect'].includes(p) || /^\/q\/[a-z0-9-]{3,35}$/.test(p) || p.startsWith('/print/') || /^\/contact\/[a-z0-9-]+\.vcf$/.test(p);
  if(legacyHost && publicPage && (req.method==='GET'||req.method==='HEAD')){
    const incoming=new URL(req.url,'http://localhost');
    const destination=new URL('https://requestdrop.us');
    destination.pathname=incoming.pathname;
    destination.search=incoming.search;
    res.writeHead(302,{Location:destination.href,'Cache-Control':'no-store'});
    return res.end();
  }
  const readOnlyMap=(req.method==='GET'&&(p==='/api/place-search'||p.startsWith('/api/track-preview/')||p.startsWith('/api/map-venue/')))||(req.method==='POST'&&p==='/api/place-suggestions')||p.startsWith('/api/venue-directions/');
  if(!p.startsWith('/api/')||readOnlyMap)return handle(req,res);
  queue=queue.then(()=>handle(req,res)).catch(()=>{if(!res.headersSent)send(res,503,{error:'Temporary server error'});});
});
server.headersTimeout=15000;
server.requestTimeout=30000;
async function start(){if(pool){await pool.query('CREATE SCHEMA IF NOT EXISTS requestline_private');await pool.query('CREATE TABLE IF NOT EXISTS requestline_private.app_state (id integer PRIMARY KEY CHECK(id=1), payload jsonb NOT NULL)');await pool.query('REVOKE ALL ON SCHEMA requestline_private FROM PUBLIC, anon, authenticated');await pool.query('REVOKE ALL ON TABLE requestline_private.app_state FROM PUBLIC, anon, authenticated');await pool.query('INSERT INTO requestline_private.app_state(id,payload) VALUES(1,$1::jsonb) ON CONFLICT(id) DO NOTHING',[JSON.stringify(db)]);db=(await pool.query('SELECT payload FROM requestline_private.app_state WHERE id=1')).rows[0].payload;console.log('PostgreSQL storage connected');}
  // One-time rollout: open requests for existing DJ accounts. Do not reset
  // manually chosen Offline or DJing Live statuses on subsequent restarts.
  if (!db.defaultOnlineRolloutV1) {
    const nextState = {...db, defaultOnlineRolloutV1:true, djs:db.djs.map(dj =>
      (dj.accountType ?? 'dj') === 'dj'&&!dj.moderationHidden ? {...dj, requestsOpen:true, djStatus:'online'} : dj)};
    await save(nextState);
    db = nextState;
    console.log('Default-online DJ rollout applied');
  }
  server.listen(PORT,()=>{console.log('REQUESTDROP running');void verifyConnectCredential();});}start().catch(e=>{const code=String(e.code||'UNKNOWN');const safe=/^[A-Z0-9_]{1,60}$/.test(code)?code:'UNKNOWN';console.error('Database startup failed. Diagnostic code: '+safe);process.exit(1)});

