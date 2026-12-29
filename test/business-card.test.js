'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {handleBusinessCard,profileFields}=require('../business-card');
test('business signup, privacy, editing, sharing, recovery, isolation and signout',async()=>{
 let db={djs:[{slug:'studio-dj',token:'a'.repeat(48)}],requests:[{id:'existing'}]};
 async function req(method,path,input,token){
  let output;
  const res={writeHead(status,headers){output={status,headers}},end(body){output.body=body;}};
  const send=(res,status,data)=>{res.writeHead(status,{});res.end(data)};
  await handleBusinessCard({method,headers:token?{authorization:'Bearer '+token}:{},socket:{remoteAddress:'test'}},res,new URL(path,'https://requestdrop.us'),db,{send,body:async()=>input,origin:'https://requestdrop.us',saveState:async state=>{db=state},qrBuffer:async url=>Buffer.from(url)});
  return output;
 }
 const p='/api/business-card/';
 assert.equal((await req('POST',p+'signup',{slug:'studio-dj',name:'Duplicate',password:'long-test-pass'})).status,409);
 const signup=await req('POST',p+'signup',{slug:'studio',name:'Studio A',password:'long-test-pass'});
 assert.equal(signup.status,201);const {token,recoveryCode}=signup.body;
 assert.equal(db.djs.length,1);assert.equal(db.requests.length,1);assert.equal(db.businessCards.length,1);
 assert.notEqual(db.businessCards[0].passwordHash,'long-test-pass');assert.notEqual(db.businessCards[0].recoveryHash,recoveryCode);
 assert.equal((await req('POST',p+'signup',{slug:'studio',name:'Other',password:'long-test-pass'})).status,409);
 assert.equal((await req('GET',p+'me',null,'a'.repeat(48))).status,401);
 assert.equal((await req('PATCH',p+'me',{name:'Hijack'})).status,401);
 assert.equal((await req('PATCH',p+'me',{name:'Studio A',website:'javascript:alert(1)'},token)).status,400);
 const update=await req('PATCH',p+'me',{name:'Studio A',phone:'626-555-0101',email:'studio@example.com',website:'example.com',social:'https://instagram.com/studio',bio:'Creative work'},token);
 assert.equal(update.status,200);
 assert.equal((await req('GET',p+'directory')).body.cards.length,0);
 const listed=await req('PATCH',p+'me',{name:'Studio A',headline:'Photography',city:'Covina',ownerName:'Alex',listed:true,website:'example.com',phone:'626-555-0101'},token);
 assert.equal(listed.body.card.listed,true);
 const found=await req('GET',p+'directory?q=covina%20photo');assert.equal(found.body.cards.length,1);assert.equal(found.body.cards[0].name,'Studio A');assert.equal(found.body.cards[0].phone,undefined);
 assert.equal((await req('GET',p+'directory?q=alex')).body.cards.length,1);
 assert.equal((await req('GET',p+'directory?q=other')).body.cards.length,0);
 const unlisted=await req('PATCH',p+'me',{name:'Studio A',website:'example.com',phone:'626-555-0101',listed:false},token);assert.equal(unlisted.body.card.listed,false);
 assert.equal((await req('GET',p+'directory')).body.cards.length,0);
 const publicView=await req('GET',p+'card/studio');assert.equal(publicView.status,200);assert.equal(publicView.body.card.website,'https://example.com/');
 assert.deepEqual(Object.keys(publicView.body.card).sort(),['bio','email','headline','name','phone','slug','social','website','city','ownerName','listed'].sort());
 assert.equal((await req('GET',p+'qr/studio')).body.toString(),'https://requestdrop.us/business-card?card=studio');
 const vcf=await req('GET',p+'contact/studio');assert.equal(vcf.status,200);assert.match(vcf.body,/TEL;TYPE=VOICE:626-555-0101/);
 assert.equal((await req('POST',p+'login',{slug:'studio',password:'wrong-password'})).status,401);
 const login=await req('POST',p+'login',{slug:'studio',password:'long-test-pass'});assert.equal(login.status,200);
 assert.equal((await req('GET',p+'me',null,token)).status,401);
 const reset=await req('POST',p+'recover',{slug:'studio',password:'new-test-pass',recoveryCode});
 assert.equal(reset.status,200);assert.notEqual(reset.body.recoveryCode,recoveryCode);
 assert.equal((await req('POST',p+'recover',{slug:'studio',password:'new-test-pass',recoveryCode})).status,401);
 assert.equal((await req('POST',p+'logout',{},reset.body.token)).status,200);
 assert.equal((await req('GET',p+'me',null,reset.body.token)).status,401);
 assert.equal((await req('GET',p+'card/studio')).status,200);
 assert.equal(db.djs[0].token,'a'.repeat(48));
});
test('rejects unsafe link schemes and invalid public contact fields',()=>{
 for(const website of ['javascript:alert(1)','data:text/html,spam','https://u:p@example.com'])assert.equal(profileFields({name:'A',website}),null);
 assert.equal(profileFields({name:'A',email:'not an email'}),null);
 assert.equal(profileFields({name:'A',phone:'<script>'}),null);
});

