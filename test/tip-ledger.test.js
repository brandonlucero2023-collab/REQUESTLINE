const test = require('node:test');
const assert = require('node:assert/strict');
const {tipSummary,recentTipAlerts} = require('../stripe-tip-alerts');
test('manual tips count for the owner but never become verified alerts',()=>{
  const now=Date.now();
  const state={confirmedTips:[{id:'stripe-1',djId:'a',cents:500,created:now-1000}],manualTips:[{id:'manual-1',djId:'a',cents:200,method:'venmo',created:now-2000},{id:'manual-2',djId:'b',cents:999,method:'cashapp',created:now-3000}]};
  const summary=tipSummary(state,'a',now);
  assert.equal(summary.totalCents,700);
  assert.equal(summary.last24hCents,700);
  assert.equal(summary.verifiedCents,500);
  assert.equal(summary.manualCents,200);
  assert.equal(summary.count,2);
  assert.equal(summary.recent[0].verified,true);
  assert.equal(summary.recent[1].verified,false);
  assert.equal(summary.recent[1].method,'venmo');
  assert.deepEqual(recentTipAlerts(state,'a').map(t=>t.id),['stripe-1']);
  assert.equal(tipSummary(state,'b',now).totalCents,999);
});
test('older manual tips appear in lifetime totals, not last 24 hours',()=>{
  const now=Date.now();
  const state={manualTips:[{id:'old',djId:'a',cents:200,method:'venmo',created:now-90000000}]};
  assert.equal(tipSummary(state,'a',now).totalCents,200);
  assert.equal(tipSummary(state,'a',now).last24hCents,0);
  assert.equal(tipSummary(state,'z',now).totalCents,0);
});
