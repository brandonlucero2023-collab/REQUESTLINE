const {test}=require('node:test');
const assert=require('node:assert/strict');
const {issueMobileSession,findMobileSession,revokeMobileSession}=require('../mobile-session');
const owner={id:'one',passwordHash:'hash1',token:'web'};
const other={id:'two',passwordHash:'hash2',token:'other'};
test('mobile issuance and logout do not rotate web token or other device',()=>{
 const a=issueMobileSession({djs:[owner,other]},owner,1000);
 const b=issueMobileSession(a.state,owner,1001);
 assert.equal(b.state.djs[0].token,'web');assert.equal(findMobileSession(b.state,a.token,1002).dj.id,'one');
 assert.equal(findMobileSession(b.state,b.token,1002).dj.id,'one');
 assert.ok(!JSON.stringify(b.state).includes(a.token));
 const c=revokeMobileSession(b.state,a.token);
 assert.equal(findMobileSession(c,a.token,1002),null);assert.equal(findMobileSession(c,b.token,1002).dj.id,'one');
});
test('expires; password resets revoke; malformed and unknown credentials fail',()=>{
 const a=issueMobileSession({djs:[owner,other]},owner,1000);
 assert.equal(findMobileSession(a.state,a.token,a.expiresAt),null);
 assert.equal(findMobileSession(a.state,'invalid',1001),null);
 assert.equal(findMobileSession({...a.state,djs:[{...owner,passwordHash:'new'},other]},a.token,1001),null);
 assert.equal(findMobileSession({...a.state,djs:[other]},a.token,1001),null);
});
