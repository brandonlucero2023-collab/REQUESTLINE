'use strict';
const form=document.getElementById('deletion'),status=document.getElementById('status'),button=document.getElementById('submit');
const value=id=>document.getElementById(id).value;
function describe(r){return r.status==='completed'?'Account deletion completed.':r.status==='pending_provider'?'REQUESTDROP account and sign-in data removed. Linked payment cleanup is pending. Check this reference for completion.':'Account deletion has not yet been fulfilled.';}
function reference(){return Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');}
async function send(path,body){
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok||!data.request?.id)throw Error(data.error||'Could not confirm deletion.');
 return data.request;
}
form.addEventListener('submit',async event=>{
 event.preventDefault();if(button.disabled)return;
 const ref=reference();document.getElementById('reference').value=ref;button.disabled=true;status.textContent='Submitting… Save this private reference: '+ref;
 try{
  const record=await send('/api/account/deletion-request',{role:value('role'),identifier:value('identifier'),password:value('password'),confirmation:value('confirmation'),reference:ref});
  status.textContent=describe(record)+' Reference: '+record.id;form.reset();
 }catch(error){status.textContent=(error.message||'Could not submit.')+' If the result is uncertain, check this private reference: '+ref;}
 finally{document.getElementById('password').value='';button.disabled=false;}
});
document.getElementById('lookup').addEventListener('submit',async event=>{
 event.preventDefault();const check=document.getElementById('check'),out=document.getElementById('lookupStatus');if(check.disabled)return;check.disabled=true;
 try{const r=await send('/api/account/deletion-status',{reference:value('reference').trim()});out.textContent=describe(r);}
 catch(e){out.textContent=e.message||'Unable to check status.';}
 finally{check.disabled=false;}
});
