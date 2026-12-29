const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const worker = fs.readFileSync(path.join(__dirname, '..', 'public', 'requestline-push-worker.js'), 'utf8');
const requestId = 'a'.repeat(48);
const queue = '/?view=dj&tab=requests';
const exact = queue + '#request=' + requestId;

function workerHarness() {
  const events = new Map(), notifications = [], opened = [];
  vm.runInNewContext(worker, {
    URL,
    self: {addEventListener: (type, cb) => events.set(type, cb), registration: {
      showNotification: async (title, options) => notifications.push({title, options})
    }},
    clients: {matchAll: async () => [], openWindow: async url => opened.push(url)}
  });
  return {
    async push(data) {
      let done;
      events.get('push')({data:{json:()=>data},waitUntil:p=>{done=p}});
      await done;
      return notifications.at(-1).options.data.url;
    },
    async click(url) {
      let done;
      events.get('notificationclick')({notification:{data:{url},close(){}},waitUntil:p=>{done=p}});
      await done;
      return opened.at(-1);
    }
  };
}

test('song, birthday and reply push opens exact owned request fragment; tips retain payments tab', async () => {
  const h=workerHarness();
  for (const kind of ['song','birthday','reply']) assert.equal(await h.push({kind,requestId}),exact);
  assert.equal(await h.push({kind:'tip',requestId}), '/?view=dj&tab=tips');
  assert.equal(await h.click(exact),exact);
  assert.equal(await h.click('/?view=dj&tab=tips'),'/?view=dj&tab=tips');
});

test('untrusted or malformed notification destinations fail closed to queue', async () => {
  const h=workerHarness();
  for (const requestId of ['https://other.test','a'.repeat(47),'../admin','a'.repeat(48)+'&x=1']) {
    assert.equal(await h.push({kind:'reply',requestId}),queue);
  }
  for (const url of ['https://other.test','//other.test',queue+'#request=abc',exact+'&foo=1']) assert.equal(await h.click(url),queue);
  assert.equal(await h.push({kind:'test',requestId}),queue);
});

const index = fs.readFileSync(path.join(__dirname, '..','public','index.html'), 'utf8');
function queueHarness(requests, fragment) {
  const source=index.slice(index.indexOf('function queueTargetFromLocation()'),index.indexOf('function renderDJRequestQueue()'));
  const callbacks = new Map(), calls = [];
  const location={pathname:'/',search:'?view=dj&tab=requests',hash:fragment};
  const tabs=['pending','accepted','history'].map(group=>({dataset:{queueFilter:group},setAttribute(name,value){calls.push([group,name,value])}}));
  const details={open:false}, card={
    dataset:{queueId:requestId},querySelector:()=>details,focus:()=>calls.push('focus'),scrollIntoView:()=>calls.push('scroll')
  };
  const context=vm.createContext({
    URLSearchParams, location, history:{state:null,replaceState:(_state,_title,url)=>{calls.push(['clean',url]);location.hash=''}},
    window:{addEventListener:(type,cb)=>callbacks.set(type,cb)},session:'session',current:{id:'owner'},
    djQueueSnapshot:null,djQueueSnapshotOwner:null,djQueueSignature:null,djQueueFilter:'pending',
    djQueueFilters:tabs,renderDJRequestQueue:()=>calls.push('render'),
    $:()=>({querySelectorAll:()=>[card]})
  });
  vm.runInContext(source,context);
  context.updateDJRequestQueue({requests,quickReplies:{},passReasons:{}});
  return {context,calls,details,location,callbacks};
}
test('web queue link selects accepted status and opens only a request returned for the signed-in DJ',()=>{
  const {context,calls,details}=queueHarness([{id:requestId,status:'accepted'}],'#request='+requestId);
  assert.equal(context.djQueueFilter,'accepted');
  assert.equal(details.open,true);
  assert.ok(calls.includes('focus'));
  const denied=queueHarness([],'#request='+requestId);
  assert.equal(denied.context.djQueueFilter,'pending');
  assert.ok(!denied.calls.includes('focus'));
});
test('same-page notification fragment resolves on hashchange without a new polling response',()=>{
  const h=queueHarness([{id:requestId,status:'accepted'}],'');
  h.location.hash='#request='+requestId;
  h.callbacks.get('hashchange')();
  assert.equal(h.context.djQueueFilter,'accepted');
  assert.equal(h.details.open,true);
  assert.ok(h.calls.includes('focus'));
});
