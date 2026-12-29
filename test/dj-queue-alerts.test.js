const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname,'../public/dj-workspace.js'),'utf8');
const alertCode = src.slice(src.indexOf('  function clearRequestAlert()'),src.indexOf("  const tipPanel"));
function harness(saved = {}) {
  const nodes = {};
  const state = {view:'overview',filter:'accepted',sounds:0,focus:null};
  function el(id) {
    return {id, hidden:true, style:{}, dataset:{}, listeners:{}, children:[], textContent:'',
      addEventListener(type,cb){this.listeners[type]=cb;},
      contains(target){return target===this;},
      click(){this.onclick?.(); this.listeners.click?.({target:this});},
      focus(){state.focus=this.id;}, scrollIntoView(){},
      querySelector(selector){return selector==='details'?this.details:selector==='[data-unread-reply]'?this.badge:selector==='.dj-queue-card-top'?{after:badge=>{this.badge=badge;badge.remove=()=>{this.badge=null;};}}:null;}
    };
  }
  const $ = id => nodes[id] ||= el(id);
  const filters = ['pending','accepted','history'].map(f=>({dataset:{queueFilter:f},click(){state.filter=f;}}));
  const cards = new Map();
  $('queue').querySelectorAll=()=>[...cards.values()].filter(card=>card.group===state.filter);
  const context = vm.createContext({$, current:{id:'dj1'}, guestSlug:'', latestRequests:[], alertPanel:$('djRequestAlert'),
    pendingAlerts:[], seenRequestIds:new Set(), alertOwner:null, djQueueFilters:filters,
    openView(view){state.view=view;}, djQueueGroup:r=>r.status==='accepted'?'accepted':r.status==='pending'?'pending':'history',
    playAlertSound(){state.sounds++;}, MutationObserver:class{observe(){}},
    document:{createElement:()=>el('badge')}, sessionStorage:{getItem:k=>saved[k],setItem:(k,v)=>saved[k]=v}});
  vm.runInContext(alertCode,context);
  function update(requests) {
    context.latestRequests=requests;
    for(const r of requests){
      const card=cards.get(r.id)||el(r.id);card.dataset.queueId=r.id;card.group=context.djQueueGroup(r);card.details ||= {open:false};cards.set(r.id,card);
    }
    context.announceNewRequests(requests);context.announceReactions(requests);
  }
  return {$,state,update,cards,saved};
}
const req=(id,status='pending',events=[])=>({id,status,kind:'song',song:id,created:Date.now(),guestReactionEvents:events});
test('request banner body opens pending queue and focuses exact request; close does not navigate',()=>{
  const h=harness();h.update([]);h.update([req('new')]);
  assert.equal(h.$('djRequestAlert').hidden,false);
  h.$('djRequestAlert').click();
  assert.equal(h.state.view,'requests');assert.equal(h.state.filter,'pending');assert.equal(h.state.focus,'new');
  assert.equal(h.$('djRequestAlert').hidden,true);
  h.update([req('new'),req('two')]);h.state.view='overview';h.$('djRequestAlertClose').click();assert.equal(h.state.view,'overview');
});
test('each guest reply is surfaced in the queue without duplicate alerts or loss on refresh',()=>{
  const h=harness();h.update([req('a','accepted')]);
  const events=[{id:1,value:'🔥'},{id:2,value:'💜'}];
  h.update([req('a','accepted',events)]);
  assert.equal(h.$('djGuestReplyAlert').hidden,false);assert.match(h.cards.get('a').badge.textContent,/2 new guest replies/);
  const soundCount=h.state.sounds;h.update([req('a','accepted',events)]);assert.equal(h.state.sounds,soundCount);
  const reloaded=harness(h.saved);reloaded.update([req('a','accepted',events)]);
  assert.match(reloaded.cards.get('a').badge.textContent,/2 new guest replies/);
  reloaded.$('djGuestReplyAlert').click();assert.equal(reloaded.state.focus,'a');assert.equal(reloaded.cards.get('a').details.open,true);
  assert.match(reloaded.cards.get('a').badge.textContent,/1 new guest reply/);
  reloaded.$('djGuestReplyAlertOpen').click();assert.equal(reloaded.$('djGuestReplyAlert').hidden,true);assert.equal(reloaded.cards.get('a').badge,null);
});
