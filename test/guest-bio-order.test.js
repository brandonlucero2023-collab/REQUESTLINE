const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const start=html.indexOf('let displayedContactCard;');
const end=html.indexOf('async function refreshBookings()',start);
assert.ok(start>=0 && end>start);

class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.style={setProperty(){}};}
  replaceChildren(...children){this.children=children;}
  append(...children){this.children.push(...children);}
  setAttribute(){}
  get childElementCount(){return this.children.length;}
}

test('DJ biography appears after the complete digital contact card, including contact shortcuts',()=>{
  const card=new Element();
  const context={$:id=>{assert.equal(id,'publicProfile');return card;},document:{createElement:tag=>new Element(tag)},socialPlatforms:{instagram:{}},fields:{instagram:'Instagram',website:'Website'},socialHandle:()=>'',URL};
  vm.createContext(context);
  vm.runInContext(html.slice(start,end),context);
  const bio='First line\nSecond line <script>not markup</script>';
  const dj={slug:'dj-demo',profile:{bio,phone:'+15551234567',instagram:'https://www.instagram.com/demo/'}};
  context.renderPublic(dj);
  assert.equal(card.children.length,2);
  const [contact,biography]=card.children;
  assert.equal(contact.className,'guest-digital-contact');
  assert.equal(contact.children[2].href,'/contact/dj-demo.vcf');
  assert.equal(contact.children[3].className,'guest-contact-grid');
  assert.equal(contact.children[3].children.length,3);
  assert.equal(biography.className,'guest-contact-bio');
  assert.equal(biography.textContent,bio);
  assert.equal(biography.innerHTML,undefined);
  context.renderPublic(dj);
  assert.equal(card.children.length,2);
  context.renderPublic({...dj,profile:{...dj.profile,bio:'  '}});
  assert.equal(card.children.length,1);
  assert.equal(card.children[0].className,'guest-digital-contact');
});
