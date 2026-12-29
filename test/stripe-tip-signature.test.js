const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHmac} = require('node:crypto');
const {Readable} = require('node:stream');
const platformSecret = 'whsec_unit_test_platform';
const connectSecret = 'whsec_unit_test_connect';
process.env.REQUESTLINE_STRIPE_TIP_WEBHOOK_SECRET = platformSecret;
process.env.REQUESTLINE_STRIPE_CONNECT_WEBHOOK_SECRET = connectSecret;
const {readEvent,confirmedTip} = require('../stripe-tip-alerts');
const now = 1700000000000;
const timestamp = Math.floor(now/1000);
const payload = Buffer.from('{"id":"evt_example","type":"example","livemode":false}');
function sign(secret,time=timestamp,body=payload) {
  return createHmac('sha256',secret).update(time+'.').update(body).digest('hex');
}
function request(header,body=payload) {
  const req=Readable.from([body.subarray(0,10),body.subarray(10)]);
  req.headers={'stripe-signature':header};
  return req;
}
test('Stripe signatures are verified on the raw request body with the endpoint-specific secret', async()=>{
  const expected=JSON.parse(payload);
  assert.deepEqual(await readEvent(request('t='+timestamp+',v1='+sign(platformSecret)),now),expected);
  assert.deepEqual(await readEvent(request('t='+timestamp+',v1='+sign(connectSecret)),now,true),expected);
  await assert.rejects(readEvent(request('t='+timestamp+',v1='+sign(platformSecret)),now,true),/Invalid Stripe signature/);
  await assert.rejects(readEvent(request('t='+timestamp+',v1='+sign(connectSecret)),now),/Invalid Stripe signature/);
  await assert.rejects(readEvent(request('t='+timestamp+',v1='+sign(platformSecret),Buffer.from(payload.toString()+' ')),now),/Invalid Stripe signature/);
  assert.equal(confirmedTip(expected),null);
});
test('expired and ambiguous webhook timestamps fail closed while rotated signatures work', async()=>{
  const expired=timestamp-301;
  await assert.rejects(readEvent(request('t='+expired+',v1='+sign(platformSecret,expired)),now),/Stripe signature expired/);
  await assert.rejects(readEvent(request('t='+timestamp+',t='+(timestamp+1)+',v1='+sign(platformSecret)),now),/Invalid Stripe timestamp/);
  assert.deepEqual(await readEvent(request('t='+timestamp+',v1='+sign(connectSecret)+',v1='+sign(platformSecret)),now),JSON.parse(payload));
});
test('oversized raw webhook payloads are rejected', async()=>{
  const oversized=Buffer.alloc(256*1024+1);
  await assert.rejects(readEvent(request('t='+timestamp+',v1='+sign(platformSecret,timestamp,oversized),oversized),now),/Stripe event too large/);
});
