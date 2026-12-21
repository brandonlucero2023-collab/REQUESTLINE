const {test} = require('node:test');
const assert = require('node:assert/strict');
process.env.REQUESTLINE_STRIPE_TIP_LINK_ID = 'plink_example';
const {confirmedTip, linkedRequestId, requestTipTotals} = require('../stripe-tip-alerts');
const reference = 'rdreq_' + 'a'.repeat(48);
const event = {livemode:true, type:'checkout.session.completed', data:{object:{object:'checkout.session', mode:'payment', payment_status:'paid', currency:'usd', payment_link:'plink_example', id:'cs_live_example', amount_total:735, client_reference_id: reference}}};
test('only confirmed actual amount is linked; unpaid and test events excluded', () => {
  assert.deepEqual(confirmedTip(event), {id:'cs_live_example', cents:735, reference});
  assert.equal(confirmedTip({...event, livemode:false}), null);
  assert.equal(confirmedTip({...event, data:{object:{...event.data.object,payment_status:'unpaid'}}}), null);
  assert.deepEqual(confirmedTip({...event, data:{object:{...event.data.object,client_reference_id:'invalid'}}}), {id:'cs_live_example', cents:735});
  assert.deepEqual(confirmedTip({...event,account:'acct_example'},true),{id:'cs_live_example',cents:735,reference,account:'acct_example',paymentLink:'plink_example'});
});
test('request reference cannot attribute a payment to another DJ', () => {
  const state = {requests:[{id:'one',djId:'dj-a',tipReference:reference},{id:'legacy',djId:'dj-a'}]};
  assert.equal(linkedRequestId(state,'dj-a',reference),'one');
  assert.equal(linkedRequestId(state,'dj-b',reference),undefined);
  assert.equal(linkedRequestId(state,'dj-a',undefined),undefined);
  assert.equal(linkedRequestId(state,'dj-a','rdreq_'+'b'.repeat(48)),undefined);
});
test('queue total sums only unique confirmed tips associated with that DJ and request', () => {
  const state={confirmedTips:[{id:'p1',djId:'dj-a',requestId:'one',cents:735},{id:'p2',djId:'dj-a',requestId:'one',cents:200},{id:'p1',djId:'dj-a',requestId:'one',cents:735},{id:'p3',djId:'dj-a',cents:500},{id:'p4',djId:'dj-b',requestId:'one',cents:1000},{id:'p5',djId:'dj-a',requestId:'two',cents:400}],manualTips:[{id:'m1',djId:'dj-a',requestId:'one',cents:999}]};
  assert.deepEqual([...requestTipTotals(state,'dj-a')],[['one',935],['two',400]]);
});
