'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync(require.resolve('../public/venue-connect.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
  const elements=new Map(),requests=[];
  const element=()=>({hidden:false,value:'',textContent:'',children:[],append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children}});
  function $(id){if(!elements.has(id))elements.set(id,element());return elements.get(id)}
  const context=vm.createContext({
    document:{getElementById:$,createElement:element},
    location:{pathname:'/venue-connect',search:''},URLSearchParams,
    fetch(path,options){return new Promise(resolve=>requests.push({path,options,respond:(body,ok=true)=>resolve({ok,json:async()=>body})}))}
  });
  $('dashboard').hidden=true;
  vm.runInContext(source,context);
  return {$,requests};
}
const venue={venue:{name:'Private venue'},links:{menu:'https://example.com/private-menu',order:'https://example.com/order'},tables:[]};
const submit={preventDefault(){}};
async function login(f){
  f.$('access').value='a'.repeat(48);
  f.$('login').onsubmit(submit);
  assert.equal(f.requests.length,1);
  const request=f.requests.shift();
  assert.equal(request.options.headers.Authorization,'Bearer '+'a'.repeat(48));
  request.respond(venue);
  await flush();
  assert.equal(f.$('dashboard').hidden,false);
  assert.equal(f.$('ownerVenue').textContent,venue.venue.name);
  assert.equal(f.$('menu').value,venue.links.menu);
}
function assertLoggedOut(f){
  assert.equal(f.$('dashboard').hidden,true);
  assert.equal(f.$('login').hidden,false);
  assert.equal(f.$('ownerVenue').textContent,'');
  assert.equal(f.$('tables').children.length,0);
  assert.equal(f.$('totals').children.length,0);
  for(const field of ['menu','order','events','reservations','access'])assert.equal(f.$(field).value,'');
  assert.equal(f.$('status').textContent,'');
}
test('logout during authenticated reload discards stale response and clears venue data',async()=>{
  const f=fixture();
  await login(f);
  f.$('count').value='2';
  f.$('generate').onsubmit(submit);
  assert.equal(f.requests.length,1);
  const create=f.requests.shift();
  assert.equal(create.options.method,'POST');
  create.respond({ok:true,added:2});
  await flush();
  assert.equal(f.requests.length,1);
  const reload=f.requests.shift();
  assert.equal(reload.options.method,'GET');
  f.$('logout').onclick();
  assert.equal(f.$('dashboard').hidden,true);
  reload.respond(venue);
  await flush();
  assertLoggedOut(f);
  await login(f);
});
test('logout during mutation prevents an unauthenticated follow-up reload or stale error',async()=>{
  const f=fixture();
  await login(f);
  f.$('count').value='2';
  f.$('generate').onsubmit(submit);
  const create=f.requests.shift();
  f.$('logout').onclick();
  create.respond({ok:true,added:2});
  await flush();
  assert.equal(f.requests.length,0);
  assertLoggedOut(f);
  await login(f);
  f.$('generate').onsubmit(submit);
  const failed=f.requests.shift();
  f.$('logout').onclick();
  failed.respond({error:'Internal venue detail'},false);
  await flush();
  assertLoggedOut(f);
});
