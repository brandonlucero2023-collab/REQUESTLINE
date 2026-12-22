'use strict';
const form=document.getElementById('deletion'),status=document.getElementById('status'),button=document.getElementById('submit');
form.addEventListener('submit',async event=>{
 event.preventDefault();if(button.disabled)return;button.disabled=true;status.textContent='Submitting…';
 const value=id=>document.getElementById(id).value;
 try{
  const response=await fetch('/api/account/deletion-request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:value('role'),identifier:value('identifier'),password:value('password'),confirmation:value('confirmation')})});
  const data=await response.json();
  if(response.status!==202||data.request?.status!=='pending')throw Error(data.error||'Could not record the request.');
  status.textContent='Request recorded. Reference: '+data.request.id+'. Your account has not yet been deleted.';form.reset();
 }catch(error){status.textContent=error.message||'Could not submit. Please try again.';}
 finally{document.getElementById('password').value='';button.disabled=false;}
});
