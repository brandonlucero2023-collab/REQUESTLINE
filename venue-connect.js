'use strict';
const crypto=require('crypto');
const fs=require('fs');
const path=require('path');
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
const idOK=v=>typeof v==='string'&&/^[a-f0-9]{48}$/.test(v);
const code=()=>crypto.randomBytes(24).toString('hex');
const day=()=>new Date().toISOString().slice(0,10);
const cutoff=()=>Date.now()-30*86400000;
const recentDay=k=>Date.parse(k+'T00:00:00Z')>=cutoff()-86400000;
const fields=['menu','order','events','reservations'];
// Bounded, process-local analytics limiter. Counts are approximate, never sales.
// A table/event can save at most once per second; global cap bounds DB writes.
let windowStart=0,windowWrites=0;const lastEvent=new Map();
function allowEvent(id,event,now=Date.now()){
  if(now-windowStart>=60000){windowStart=now;windowWrites=0;lastEvent.clear();}
  const key=id+':'+event;
  if(windowWrites>=120 || (lastEvent.has(key)&&now-lastEvent.get(key)<1000))return false;
  lastEvent.set(key,now);windowWrites++;return true;
}
function secureEqual(a,b){if(typeof a!=='string'||typeof b!=='string'||!b)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function https(value){
  if(typeof value!=='string'||value.length>500)return false;
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}
}
function findTable(db,key){return idOK(key)?(db.venueConnectTables||[]).find(t=>t.id===key&&t.enabled):undefined;}
function owner(req,db){
  const match=/^Bearer ([a-f0-9]{48})$/.exec(String(req.headers.authorization||''));
  const key=match?.[1];
  return idOK(key)?(db.venueConnectOwners||[]).find(o=>o.keyHash===digest(key)):undefined;
}
function activeSet(db,venueId,now=Date.now()){
  return (db.venueSets||[]).filter(s=>s.venueId===venueId&&s.start<=now&&now<s.end&&db.djs.some(d=>d.id===s.djId&&!d.moderationHidden)).sort((a,b)=>a.start-b.start)[0];
}
function resolveTableRequest(db,key,dj,setId,now){
  const t=findTable(db,key);
  if(!t||!dj||!idOK(setId))return null;
  const s=activeSet(db,t.venueId,now);
  return s&&s.id===setId&&s.djId===dj.id?t:null;
}
function summary(db,o){
  return (db.venueConnectTables||[]).filter(t=>t.venueId===o.venueId).sort((a,b)=>a.number-b.number).map(t=>{
    const counts=Object.entries(t.counts||{}).filter(([k])=>recentDay(k)).reduce((acc,[,v])=>({opens:acc.opens+(v.opens||0),clicks:acc.clicks+(v.clicks||0)}),{opens:0,clicks:0});
    const req=(db.requests||[]).filter(r=>r.venueConnectTableId===t.id&&r.created>=cutoff());
    return {id:t.id,number:t.number,enabled:t.enabled,...counts,songs:req.filter(r=>r.kind!=='birthday').length,birthdays:req.filter(r=>r.kind==='birthday').length};
  });
}
async function handleVenueConnect(req,res,url,db,ctx){
  const p=url.pathname,method=req.method,{body,send,findVenue,saveState}=ctx;
  if(method==='GET'&&(p==='/venue-connect'||p==='/table-connect')){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
    fs.createReadStream(path.join(__dirname,'public','venue-connect.html')).pipe(res);return;
  }
  const qr=/^\/table-connect-qr\/([a-f0-9]{48})\.png$/.exec(p);
  if(method==='GET'&&qr){
    if(!findTable(db,qr[1]))return send(res,404,{error:'Table not found'});
    const target=new URL('/table-connect','https://requestdrop.us');
    target.searchParams.set('table',qr[1]);
    const png=await require('qrcode').toBuffer(target.href,{width:400,margin:4,errorCorrectionLevel:'M'});
    res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(png);
  }
  if(p==='/api/admin/venue-connect'&&method==='POST'){
    if(!secureEqual(req.headers['x-admin-key'],process.env.ADMIN_KEY))return send(res,401,{error:'Founder authorization required'});
    const input=await body(req,2000);if(!input||typeof input!=='object'||Array.isArray(input))return send(res,400,{error:'Invalid input'});
    const venue=idOK(input.venueId)&&findVenue(db,input.venueId);
    if(!venue)return send(res,400,{error:'Select an existing venue'});
    const key=code(),old=(db.venueConnectOwners||[]).find(o=>o.venueId===venue.id);
    if(old&&input.rotate!==true)return send(res,409,{error:'Venue already has access. Explicitly select rotate to replace its key.'});
    const o={venueId:venue.id,keyHash:digest(key),links:old?.links||{}};
    await saveState({...db,venueConnectOwners:[...(db.venueConnectOwners||[]).filter(x=>x.venueId!==venue.id),o]});
    return send(res,201,{key,venue:venue.name});
  }
  if(p==='/api/venue-connect'){
    const o=owner(req,db);if(!o)return send(res,401,{error:'Enter your venue access key'});
    const venue=findVenue(db,o.venueId);if(!venue)return send(res,404,{error:'Venue not found'});
    if(method==='GET')return send(res,200,{venue:{name:venue.name,id:venue.id},links:o.links||{},tables:summary(db,o)});
    if(method==='POST'){
      const input=await body(req,6000);if(!input||typeof input!=='object'||Array.isArray(input))return send(res,400,{error:'Invalid input'});
      if(!Number.isInteger(input.count)||input.count<1||input.count>100)return send(res,400,{error:'Choose 1 to 100 numbered tables'});
      const tables=db.venueConnectTables||[],existing=tables.filter(t=>t.venueId===o.venueId);
      const extra=[];
      for(let n=1;n<=input.count;n++)if(!existing.some(t=>t.number===n))extra.push({id:code(),venueId:o.venueId,number:n,enabled:true,counts:{}});
      await saveState({...db,venueConnectTables:[...tables,...extra]});return send(res,200,{ok:true,added:extra.length});
    }
    if(method==='PATCH'){
      const input=await body(req,6000);if(!input||typeof input!=='object'||Array.isArray(input))return send(res,400,{error:'Invalid input'});
      if(input.tableId!==undefined){
        const t=(db.venueConnectTables||[]).find(t=>t.id===input.tableId&&t.venueId===o.venueId);
        if(!t||typeof input.enabled!=='boolean')return send(res,400,{error:'Choose a valid table and status'});
        await saveState({...db,venueConnectTables:db.venueConnectTables.map(x=>x===t?{...x,enabled:input.enabled}:x)});return send(res,200,{ok:true});
      }
      const links={};
      for(const f of fields){const v=input[f];if(v===undefined||v==='')continue;if(!https(v))return send(res,400,{error:'Use valid HTTPS links'});links[f]=v;}
      await saveState({...db,venueConnectOwners:db.venueConnectOwners.map(x=>x===o?{...x,links}:x)});return send(res,200,{ok:true});
    }
    return send(res,405,{error:'Method not allowed'});
  }
  if(p==='/api/public-table-connect'){
    if(method==='GET'){
      const t=findTable(db,url.searchParams.get('table'));if(!t)return send(res,404,{error:'This table is not active'});
      const venue=findVenue(db,t.venueId);if(!venue)return send(res,404,{error:'Venue not found'});
      const s=activeSet(db,t.venueId),d=s&&db.djs.find(x=>x.id===s.djId);
      const o=(db.venueConnectOwners||[]).find(x=>x.venueId===t.venueId);
      return send(res,200,{venue:venue.name,number:t.number,links:o?.links||{},dj:d?{name:d.name,slug:d.slug,set:s.id,requestsOpen:d.requestsOpen!==false}:null});
    }
    if(method==='POST'){
      const input=await body(req,2000);if(!input||typeof input!=='object'||Array.isArray(input))return send(res,400,{error:'Invalid input'});
      const t=findTable(db,input.table);
      if(!t||!['opens','clicks'].includes(input.event))return send(res,400,{error:'Invalid event'});
      const counts=Object.fromEntries(Object.entries(t.counts||{}).filter(([k])=>recentDay(k)));
      const k=day(),entry={...(counts[k]||{})};
      if((entry[input.event]||0)>=10000||!allowEvent(t.id,input.event))return send(res,200,{ok:true,counted:false});
      entry[input.event]=(entry[input.event]||0)+1;counts[k]=entry;
      await saveState({...db,venueConnectTables:db.venueConnectTables.map(x=>x===t?{...x,counts}:x)});return send(res,200,{ok:true});
    }
    return send(res,405,{error:'Method not allowed'});
  }
  return send(res,404,{error:'Not found'});
}
module.exports={handleVenueConnect,resolveTableRequest};
