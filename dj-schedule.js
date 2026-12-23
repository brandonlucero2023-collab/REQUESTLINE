const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const own=(db,id)=>(db.djSchedule||[]).filter(e=>e.djId===id);
function publicEvents(db,id,now=Date.now()){
  return own(db,id).filter(e=>e.visibility==='public'&&e.end>now).sort((a,b)=>a.start-b.start).slice(0,30).map(e=>({id:e.id,title:e.publicTitle,date:e.date, ...(e.showTime?{start:e.start,end:e.end}:{}),...(e.publicLocation?{location:e.publicLocation}:{})}));
}
function validate(input,old={}){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid booking.');
  const e={...old};
  for(const [k,n] of Object.entries({title:120,location:240,notes:1000,publicTitle:120,publicLocation:240,date:10}))if(Object.hasOwn(input,k))e[k]=clean(input[k],n);
  for(const k of ['start','end','visibility','showTime'])if(Object.hasOwn(input,k))e[k]=input[k];
  if(!e.title||!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.end<=e.start||e.start<0||e.end>4102444800000)throw Error('Enter an event name and valid dates.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(e.date||'')||!Number.isFinite(Date.parse(e.date))||new Date(Date.parse(e.date)).toISOString().slice(0,10)!==e.date)throw Error('Enter a valid event date.');
  if(Math.abs(Date.parse(e.date)-e.start)>129600000)throw Error('Event date does not match start.');
  if(!['private','public'].includes(e.visibility)||typeof e.showTime!=='boolean')throw Error('Choose valid visibility settings.');
  if(e.visibility==='public'&&!e.publicTitle)throw Error('Enter a guest-facing event name before publishing.');
  return e;
}
async function handleSchedule(req,res,p,db,{auth,body,send,token,saveState,findByHandle}){
  const method=req.method;
  const guest=/^\/api\/public-schedule\/([a-z0-9-]{3,35})$/.exec(p);
  if(guest&&method==='GET'){
    const dj=findByHandle(db.djs,guest[1]);
    return dj&&!dj.moderationHidden?send(res,200,{events:publicEvents(db,dj.id)}):send(res,404,{error:'DJ not found'});
  }
  const dj=/^Bearer \S+$/.test(req.headers.authorization||'')?auth(req):null;
  if(!dj||(dj.accountType??'dj')!=='dj')return send(res,401,{error:'Sign in required'});
  if(p==='/api/schedule/calendar-config'&&method==='GET')return send(res,200,{googleClientId:process.env.GOOGLE_CALENDAR_CLIENT_ID||''});
  const events=own(db,dj.id);
  if(p==='/api/schedule'&&method==='GET')return send(res,200,{events:events.sort((a,b)=>a.start-b.start)});
  const row=/^\/api\/schedule\/([a-f0-9]{48})$/.exec(p);
  const existing=row&&events.find(e=>e.id===row[1]);
  if(row&&!existing)return send(res,404,{error:'Booking not found'});
  let next=(db.djSchedule||[]).slice();
  const defaults={visibility:'private',publicTitle:'',publicLocation:'',showTime:false,notes:'',location:''};
  try{
    if(p==='/api/schedule'&&method==='POST'){
      if(events.length>=1000)return send(res,409,{error:'Booking limit reached.'});
      const e=validate(await body(req,12000),defaults);
      next.push({...e,id:token(),djId:dj.id,source:'manual'});
    }else if(p==='/api/schedule/import'&&method==='POST'){
      const {events:items}=await body(req,180000);
      if(!Array.isArray(items)||!items.length||items.length>100)throw Error('Select 1–100 calendar events.');
      let added=0;
      const keys=new Set(events.filter(e=>e.source==='google').map(e=>e.sourceId));
      for(const item of items){
        const sourceId=clean(item?.sourceId,400);
        if(!sourceId)throw Error('Invalid calendar event.');
        if(keys.has(sourceId))continue;
        const e=validate({title:item.title,location:item.location,start:item.start,end:item.end,date:item.date},defaults);
        if(events.length+added>=1000)throw Error('Booking limit reached.');
        next.push({...e,id:token(),djId:dj.id,source:'google',sourceId});
        keys.add(sourceId);added++;
      }
      if(added)await saveState({...db,djSchedule:next});
      return send(res,200,{added,events:next.filter(e=>e.djId===dj.id).sort((a,b)=>a.start-b.start)});
    }else if(existing&&method==='PATCH'){
      const b=await body(req,12000);
      next=next.map(e=>e===existing?validate(b,existing):e);
    }else if(existing&&method==='DELETE')next=next.filter(e=>e!==existing);
    else return send(res,404,{error:'Not found'});
  }catch(e){return send(res,400,{error:e.message});}
  await saveState({...db,djSchedule:next});
  return send(res,200,{events:next.filter(e=>e.djId===dj.id).sort((a,b)=>a.start-b.start)});
}
module.exports={handleSchedule,publicEvents,validate};
