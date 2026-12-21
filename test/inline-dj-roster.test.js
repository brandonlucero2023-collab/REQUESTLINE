const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const js = fs.readFileSync(require('node:path').join(__dirname,'../public/venues.js'),'utf8');
const html = fs.readFileSync(require('node:path').join(__dirname,'../public/venues.html'),'utf8');
const rosterSource = js.slice(js.indexOf('async function loadGuestDJs()'),js.indexOf('async function openDirectory()'));
function mock(action, catalog=false) {
  const node = () => ({children:[],handlers:{},dataset:{},hidden:true,value:'',textContent:'',classList:{add(){}},append(x){this.children.push(x)},replaceChildren(){this.children=[]},replaceWith(x){nodes.guestDJTitle=x},before(x){this.previous=x},addEventListener(n,f){this.handlers[n]=f},setAttribute(){}});
  const nodes=Object.fromEntries(['guestDJStatus','guestDJList','guestDJDirectory','guestDJTitle','venueSearchGuide','djCatalogFilter','djCatalogSearch'].map(id=>[id,node()]));
  const context={element:id=>nodes[id],djCatalog:catalog,document:{title:'',createElement:node},venueApi:async()=>({djs:[{name:'DJ Álex',slug:'alex',requestsOpen:true},{name:'DJ Blue',slug:'dj-blue',requestsOpen:false}]}),guestDJUrl:slug=>'/?dj='+slug+(action?'#'+action:''),addText(parent,tag,text){const n=node();n.textContent=text;parent.append(n);return n;}};
  vm.runInNewContext(rosterSource+'; this.load = loadGuestDJs;',context);
  return {nodes,context};
}
test('request page has inline roster before venue search with real DJ links and status',async()=>{
  const {nodes,context}=mock('songPanel');await context.load();
  assert.equal(nodes.venueSearchGuide.previous,nodes.guestDJDirectory);
  assert.equal(nodes.guestDJTitle.textContent,'DJ roster');
  assert.equal(nodes.djCatalogSearch.hidden,false);
  assert.equal(nodes.guestDJList.children[0].children[0].href,'/?dj=alex#songPanel');
  assert.equal(nodes.guestDJList.children[0].children[0].children[1].textContent,'Taking requests');
  assert.equal(nodes.guestDJList.children[1].children[0].children[1].textContent,'Requests closed');
  nodes.djCatalogFilter.value='@alex';nodes.djCatalogFilter.handlers.input();
  assert.equal(nodes.guestDJList.children.length,1);
  nodes.djCatalogFilter.value='missing';nodes.djCatalogFilter.handlers.input();
  assert.equal(nodes.guestDJList.hidden,true);
  assert.equal(nodes.guestDJStatus.textContent,'No DJs match your search.');
});
test('standalone catalog stays standalone and birthday intent is preserved',async()=>{
  const standalone=mock(null,true);await standalone.context.load();
  assert.equal(standalone.nodes.venueSearchGuide.previous,undefined);
  assert.equal(standalone.nodes.guestDJList.children[0].children[0].href,'/?dj=alex');
  const birthday=mock('birthdayPanel');await birthday.context.load();
  assert.equal(birthday.nodes.guestDJList.children[0].children[0].href,'/?dj=alex#birthdayPanel');
  assert.match(js,/if \(isRequestAction\) \{[\s\S]*?void loadGuestDJs\(\);/);
  assert.match(html,/id="venueSearchGuide"/);
  assert.match(html,/id="venueQrViewfinder"/);
});
