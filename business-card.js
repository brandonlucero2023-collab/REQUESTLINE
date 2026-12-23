'use strict';
const crypto = require('node:crypto');
const moderation=require('./moderation');
const {bearerToken, createLoginLimiter} = require('./security');
const {makePasswordHash, verifyPassword, normalizeAccountEmail} = require('./account-recovery');
const {emailInUse}=require('./universal-account');
const {findByHandle}=require('./dj-handles');
const limiter = createLoginLimiter();
const signupLimiter = createLoginLimiter({max:50});
const slugPattern = /^[a-z0-9-]{3,35}$/;
const clean = (v,n) => typeof v === 'string' ? v.trim().slice(0,n) : '';
const id = () => crypto.randomBytes(24).toString('hex');
const recovery = () => crypto.randomBytes(20).toString('hex');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
function website(value) {
  const input = clean(value,400);
  if (!input) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(input) ? input : 'https://' + input);
    if (!['https:','http:'].includes(url.protocol) || url.username || url.password || !url.hostname) return null;
    return url.href;
  } catch {return null;}
}
function profileFields(input) {
  const name = clean(input.name,100), headline=clean(input.headline,100), bio=clean(input.bio,500);
  const phone=clean(input.phone,40), rawEmail=clean(input.email,254);
  const email=rawEmail ? normalizeAccountEmail(rawEmail) : '';
  const site=website(input.website), social=website(input.social);
  if (!name || email===null || site===null || social===null || (phone && !/^[+0-9(). -]{3,40}$/.test(phone))) return null;
  return {name, headline, bio, phone, email, website:site, social, ownerName:clean(input.ownerName,100), city:clean(input.city,80)};
}
const publicCard = card => ({slug:card.slug,...card.profile,listed:card.listed===true,...(card.photo && card.photoVersion ? {photoUrl:'/api/business-card/photo/'+encodeURIComponent(card.slug)+'/'+card.photoVersion+'.jpg'} : {})});
const escapeVCF = value => String(value || '').replace(/\\/g,'\\\\').replace(/\r?\n|\r/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
const cardUrl = (origin,slug) => new URL('/business-card?card='+encodeURIComponent(slug),origin).href;
async function handleBusinessCard(req,res,url,state,{send,body,saveState,origin,qrBuffer}) {
  const method=req.method, p=url.pathname, prefix='/api/business-card/';
  const cards=state.businessCards || [];
  const write = async card => {
    const next=cards.some(c=>c.slug===card.slug)?cards.map(c=>c.slug===card.slug?card:c):[...cards,card];
    await saveState({...state,businessCards:next});
  };
  if (method==='GET' && p===prefix+'directory') {
    const query=(url.searchParams.get('q')||'').trim().toLowerCase().slice(0,120);
    const words=query.split(/\s+/).filter(Boolean);
    const offset=Math.min(100000,Math.max(0,parseInt(url.searchParams.get('offset'),10)||0));
    const matches=cards.filter(c=>c.listed===true&&!c.moderationHidden).map(c=>{
      const {slug,name,headline,city,ownerName}=publicCard(c);
      return {slug,name,headline:headline||'',city:city||'',ownerName:ownerName||''};
    }).filter(c=>words.every(word=>Object.values(c).join(' ').toLowerCase().includes(word)))
      .sort((a,b)=>a.name.localeCompare(b.name)||a.slug.localeCompare(b.slug));
    return send(res,200,{cards:matches.slice(offset,offset+50),next:offset+50<matches.length?offset+50:null});
  }
  const photoRoute=/^\/api\/business-card\/photo\/([a-z0-9-]{3,35})\/([a-f0-9]{24})\.jpg$/.exec(p);
  if(method==='GET' && photoRoute){
    const card=cards.find(c=>c.slug===photoRoute[1] && c.photoVersion===photoRoute[2]);
    if(!card?.photo||card.moderationHidden)return send(res,404,{error:'Business card photo not found.'});
    const image=Buffer.from(card.photo,'base64');
    res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':image.length,'Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'});
    return res.end(image);
  }
  const route = /^\/api\/business-card\/(card|qr|contact)\/([a-z0-9-]{3,35})$/.exec(p);
  if (method==='GET' && route) {
    const card=cards.find(c=>c.slug===route[2]);
    if (!card||card.moderationHidden) return send(res,404,{error:'Business card not found.'});
    if (route[1]==='card') {
      const token=bearerToken(req.headers.authorization);
      return send(res,200,{card:publicCard(card),canEdit:Boolean(token && token===card.token)});
    }
    if (route[1]==='qr') {
      const png=await (qrBuffer || require('qrcode').toBuffer)(cardUrl(origin,card.slug),{width:400,margin:4,errorCorrectionLevel:'M'});
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=300','Content-Length':png.length});
      return res.end(png);
    }
    const c=publicCard(card), fields=['BEGIN:VCARD','VERSION:3.0','FN:'+escapeVCF(c.name),'N:;'+escapeVCF(c.name)+';;;','URL:'+escapeVCF(cardUrl(origin,c.slug))];
    if(c.phone)fields.push('TEL;TYPE=VOICE:'+escapeVCF(c.phone));
    if(c.email)fields.push('EMAIL;TYPE=INTERNET:'+escapeVCF(c.email));
    fields.push('END:VCARD','');
    res.writeHead(200,{'Content-Type':'text/vcard; charset=utf-8','Content-Disposition':'attachment; filename="requestdrop-'+c.slug+'.vcf"','Cache-Control':'no-store'});
    return res.end(fields.join('\r\n'));
  }
  if (method==='POST' && [prefix+'signup',prefix+'login',prefix+'recover'].includes(p)) {
    const input=await body(req);
    const slug=clean(input?.slug,254).toLowerCase(), password=input?.password, loginEmail=normalizeAccountEmail(input?.email);
    const byEmail=normalizeAccountEmail(slug);
    if (!(slugPattern.test(slug)||(p!==prefix+'signup'&&byEmail)) || typeof password!=='string' || password.length<8 || password.length>128) return send(res,400,{error:'Use a 3–35 character handle and a password of 8–128 characters.'});
    const current=cards.find(c=>byEmail?normalizeAccountEmail(c.loginEmail)===byEmail:c.slug===slug), key='business:'+slug, remote=req.socket?.remoteAddress || 'unknown';
    if(p===prefix+'signup'){
      if(signupLimiter.blocked(remote))return send(res,429,{error:'Too many sign-ups. Try again later.'});
      if(current||findByHandle(state.djs||[],slug))return send(res,409,{error:'That username is already in use.'});
      if(input.email!==undefined&&!loginEmail)return send(res,400,{error:'Enter a valid email address.'});
      if(loginEmail&&emailInUse(state,loginEmail))return send(res,409,{error:'This email is already registered. Sign in instead.'});
      const safety=moderation.consent(input,input.name,input.slug);if(safety)return send(res,safety.status,{error:safety.error});
      const profile=profileFields({name:input.name});
      if(!profile)return send(res,400,{error:'Enter your business or personal name.'});
      signupLimiter.failed(remote);
      const salt=id(), code=recovery(), card={slug,profile,...moderation.acceptance(input),...(loginEmail?{loginEmail}:{}),listed:input.listed===true,salt,passwordHash:makePasswordHash(salt,password),token:id(),recoveryHash:digest(code)};
      await write(card);
      return send(res,201,{token:card.token,card:publicCard(card),recoveryCode:code});
    }
    if(limiter.blocked(key))return send(res,429,{error:'Too many attempts. Try again in 15 minutes.'});
    if(p===prefix+'recover'){
      const code=clean(input.recoveryCode,100).toLowerCase();
      if(!current || !/^[a-f0-9]{40}$/.test(code) || current.recoveryHash!==digest(code)){
        limiter.failed(key);return send(res,401,{error:'Invalid handle or recovery code.'});
      }
      const salt=id(),nextCode=recovery(),card={...current,salt,passwordHash:makePasswordHash(salt,password),token:id(),recoveryHash:digest(nextCode)};
      await write(card);limiter.clear(key);
      return send(res,200,{token:card.token,card:publicCard(card),recoveryCode:nextCode});
    }
    if(!current || !verifyPassword(current,password)){
      limiter.failed(key);return send(res,401,{error:'Invalid handle or password.'});
    }
    const card={...current,token:id()};
    await write(card);limiter.clear(key);
    return send(res,200,{token:card.token,card:publicCard(card)});
  }
  if(p===prefix+'me' || p===prefix+'me/photo' || p===prefix+'logout' || p===prefix+'sign-in-email'){
    const token=bearerToken(req.headers.authorization), current=token && cards.find(c=>c.token===token);
    if(!current)return send(res,401,{error:'Sign in required.'});
    if(method==='GET' && p===prefix+'me')return send(res,200,{card:publicCard(current),loginEmail:current.loginEmail||''});
    if(method==='POST'&&p===prefix+'sign-in-email'){
      const input=await body(req,3000), email=normalizeAccountEmail(input?.email);
      if(!email||typeof input?.password!=='string'||input.password.length>128||!verifyPassword(current,input.password))return send(res,400,{error:'Enter a valid email and your current password.'});
      if(emailInUse(state,email,current))return send(res,409,{error:'This email is already registered.'});
      await write({...current,loginEmail:email});return send(res,200,{loginEmail:email});
    }
    if(method==='PATCH' && p===prefix+'me/photo'){
      const input=await body(req,220000);
      const safety=moderation.consent(input);if(safety)return send(res,safety.status,{error:safety.error});
      if(input?.expectedCardSlug!==current.slug)return send(res,403,{error:'You can only edit your own business card.'});
      const card={...current,...moderation.acceptance(input)};
      if(input.photo===null){
        delete card.photo;
        delete card.photoVersion;
      }else{
        const data=input.photo;
        if(typeof data!=='string'||data.length>200000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return send(res,400,{error:'Choose a JPEG photo up to 150 KB.'});
        const image=Buffer.from(data,'base64');
        if(image.length<5||image.length>150000||image[0]!==0xff||image[1]!==0xd8||image.at(-2)!==0xff||image.at(-1)!==0xd9)return send(res,400,{error:'Invalid JPEG image.'});
        card.photo=data;
        card.photoVersion=crypto.createHash('sha256').update(image).digest('hex').slice(0,24);
      }
      await write(card);
      return send(res,200,{card:publicCard(card)});
    }
    if(method==='PATCH' && p===prefix+'me'){
      const input=await body(req);
      if(input?.expectedCardSlug!==undefined && input.expectedCardSlug!==current.slug)return send(res,403,{error:'You can only edit your own business card.'});
      const safety=moderation.consent(input,input?.name,input?.ownerName,input?.city,input?.headline,input?.bio);if(safety)return send(res,safety.status,{error:safety.error});
      const profile=profileFields(input || {});
      if(!profile)return send(res,400,{error:'Check your name, phone number, public email and website links.'});
      const card={...current,profile,...moderation.acceptance(input),listed:typeof input.listed==="boolean"?input.listed:current.listed===true};await write(card);
      return send(res,200,{card:publicCard(card)});
    }
    if(method==='POST' && p===prefix+'logout'){
      await write({...current,token:null});return send(res,200,{ok:true});
    }
  }
  return send(res,404,{error:'Not found.'});
}
module.exports={handleBusinessCard,profileFields,publicCard,cardUrl};
