const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const script = fs.readFileSync(require('node:path').join(__dirname,'../public/venue-qr-scanner.js'),'utf8');
function setup({denied=false, code=null}={}) {
  let stopped = 0, target = '';
  const el = () => ({dataset:{},handlers:{},addEventListener(n,f){this.handlers[n]=f},setAttribute(){},hidden:true,textContent:''});
  const dialog = Object.assign(el(),{open:false,showModal(){this.open=true},close(){this.open=false;this.handlers.close?.()}});
  const menu = Object.assign(el(),{open:true,close(){this.open=false}});
  const video = Object.assign(el(),{readyState:2,videoWidth:1280,videoHeight:720,play:async()=>{}});
  const trigger = Object.assign(el(),{dataset:{scanAction:'request'}});
  const nodes={venueQrScanner:dialog,homeMenu:menu,venueQrVideo:video,venueQrStatus:el(),venueQrViewfinder:el(),venueQrViewLabel:el(),venueQrPhoto:el(),venueQrRetry:el()};
  const context={URL,URLSearchParams,location:{search:'',assign(v){target=v}},document:{querySelectorAll:()=>[trigger],getElementById:n=>nodes[n],createElement:()=>({getContext:()=>({})})},window:{addEventListener(){},jsQR:()=>null},navigator:{mediaDevices:{getUserMedia:async()=>{if(denied)throw Error('denied');return {getTracks:()=>[{stop(){stopped++}}]}}}},BarcodeDetector:class {async detect(){return code?[{rawValue:code}]:[]}},clearTimeout(){},setTimeout(){},};
  vm.runInNewContext(script,context);
  return {nodes,trigger,video,dialog,menu,stopped:()=>stopped,target:()=>target,open:()=>trigger.handlers.click({preventDefault(){},currentTarget:trigger})};
}
test('menu opens camera viewfinder and closes camera on dismiss',async()=>{
  const a=setup();
  await a.open();
  assert.equal(a.menu.open,false);
  assert.equal(a.dialog.open,true);
  assert.equal(a.video.hidden,false);
  assert.equal(a.nodes.venueQrViewfinder.dataset.state,'scanning');
  a.dialog.close();
  assert.equal(a.video.hidden,true);
  assert.equal(a.stopped(),1);
});
test('permission denial shows a clear fallback instead of a blank scanner',async()=>{
  const a=setup({denied:true});
  await a.open();
  assert.equal(a.nodes.venueQrViewfinder.dataset.state,'error');
  assert.match(a.nodes.venueQrStatus.textContent,/choose a QR photo/i);
});
test('valid QR opens the request page automatically',async()=>{
  const a=setup({code:'https://requestdrop.us/q/dj-enovate'});
  await a.open();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(a.target(),'https://requestdrop.us/?dj=dj-enovate#songPanel');
  assert.equal(a.stopped(),1);
});
