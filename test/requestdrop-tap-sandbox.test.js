'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createTapSandbox, MIN_CENTS, MAX_CENTS} = require('../requestdrop-tap-sandbox');

const platform='acct_TestPlatform';
const accountA='acct_TestDJAlpha';
const accountB='acct_TestDJBeta';
const locationA='tml_TestAlpha';
const locationB='tml_TestBeta';
const key=['sk','test','UNIT_TEST_ONLY'].join('_');
const fakeLiveKey=['sk','live','UNIT_TEST_ONLY'].join('_');
const attemptId='86fb54dc-626c-4d22-abc3-90aa20fd0040';
const env={
  REQUESTDROP_TAP_SANDBOX_ENABLED:'true',
  REQUESTDROP_TAP_SANDBOX_KEY:key,
  REQUESTDROP_TAP_SANDBOX_PLATFORM_ACCOUNT_ID:platform
};
const enrollments=[
  {djId:'dj-a',accountId:accountA,locationId:locationA},
  {djId:'dj-b',accountId:accountB,locationId:locationB}
];
const payment={amountCents:500,purpose:'tip',attemptId};
const ownerA={id:'dj-a'};
const ownerB={id:'dj-b'};
function expectCode(code) {
  return err=>err.name==='TapSandboxError' && err.code===code;
}
function fixture(options={}) {
  const calls=[];
  const attempts=new Map();
  const reservations=options.reservations ?? new Map();
  const clock=options.clock ?? (()=>1700000000000);
  const mockFetch=async (url, init) => {
    assert.equal(new URL(url).origin,'https://api.stripe.com');
    assert.equal(init.headers.Authorization,'Bearer ' + key);
    assert.equal(init.redirect,'error');
    const pathname=new URL(url).pathname;
    const params=Object.fromEntries(init.body || []);
    const entry={pathname, headers:init.headers, method:init.method, params};
    calls.push(entry);
    const account=init.headers['Stripe-Account'];
    let result;
    let status=200;
    if (pathname==='/v1/account') result={object:'account',id:platform,...options.platform};
    else if (pathname.startsWith('/v2/core/accounts/')) {
      const id=pathname.split('/').pop();
      assert.equal(account,undefined);
      result={
        object:'v2.core.account',id,livemode:false,identity:{country:'US'},
        dashboard:'full',defaults:{responsibilities:{fees_collector:'stripe',losses_collector:'stripe'}},
        configuration:{merchant:{capabilities:{card_payments:{status:'active'}}}},...options.account
      };
    } else if (pathname.startsWith('/v1/terminal/locations/')) {
      const id=pathname.split('/').pop();
      assert.equal(account,id===locationA?accountA:accountB);
      result={object:'terminal.location',id,livemode:false,address:{country:'US'},...options.location};
    } else if (pathname==='/v1/terminal/connection_tokens') {
      assert.equal(account,params.location===locationA?accountA:accountB);
      result={object:'terminal.connection_token',secret:'pst_test_mock_secret',...options.token};
    } else if (pathname==='/v1/payment_intents') {
      assert.ok([accountA,accountB].includes(account));
      const idempotency=init.headers['Idempotency-Key'];
      const scope=account+':'+idempotency;
      assert.match(idempotency,/^rd-tap-test-[a-f0-9]{64}$/);
      const previous=attempts.get(scope);
      if (previous && JSON.stringify(previous.params)!==JSON.stringify(params)) {
        status=409;result={error:{type:'idempotency_error',message:'should not be exposed'}};
      } else {
        const id=previous?.result.id || 'pi_mock' + (attempts.size+1);
        result={
          object:'payment_intent',id,livemode:false,client_secret:id+'_secret_mock',
          amount:Number(params.amount),currency:params.currency,capture_method:params.capture_method,
          payment_method_types:[params['payment_method_types[0]']],status:'requires_payment_method',
          metadata:Object.fromEntries(Object.entries(params)
            .filter(([k])=>k.startsWith('metadata[')).map(([k,v])=>[k.slice(9,-1),v])),
          ...options.intent
        };
        attempts.set(scope,{params,result});
      }
    } else assert.fail('Unexpected Stripe path: '+pathname);
    return {ok:status===200,status,json:async()=>result};
  };
  const tap=createTapSandbox({
    env:{...env,...options.env},fetchImpl:mockFetch,
    readEnrollments:async()=>options.enrollments ?? enrollments,
    clock,
    // Deliberate in-memory fixture, not an acceptable deployed storage adapter.
    reserveAttempt:options.reserveAttempt ?? (async record=>{
      const index=record.djId+':'+record.attemptId;
      if (!reservations.has(index)) reservations.set(index,{...record});
      return reservations.get(index);
    })
  });
  return {tap,calls,attempts,reservations};
}
test('sandbox defaults to disabled, refuses live credentials and never falls back to existing Connect',async()=>{
  const {tap,calls}=fixture({env:{REQUESTDROP_TAP_SANDBOX_ENABLED:undefined,STRIPE_SECRET_KEY:fakeLiveKey}});
  assert.equal(tap.enabled,false);
  await assert.rejects(tap.createConnectionToken(ownerA),expectCode('tap_sandbox_disabled'));
  await assert.rejects(tap.createPaymentIntent(ownerA,payment),expectCode('tap_sandbox_disabled'));
  const live=fixture({env:{REQUESTDROP_TAP_SANDBOX_KEY:fakeLiveKey}});
  assert.equal(live.tap.enabled,false);
  await assert.rejects(live.tap.createConnectionToken(ownerA),expectCode('tap_sandbox_disabled'));
  const fallback=fixture({env:{REQUESTDROP_TAP_SANDBOX_KEY:undefined,STRIPE_SECRET_KEY:key}});
  assert.equal(fallback.tap.enabled,false);
  assert.equal(calls.length+live.calls.length+fallback.calls.length,0);
});
test('server-owned enrollment and authenticated DJ select Stripe account and location',async()=>{
  const {tap,calls}=fixture();
  assert.deepEqual(await tap.createConnectionToken(ownerA),{secret:'pst_test_mock_secret',locationId:locationA,mode:'test'});
  assert.deepEqual(await tap.createConnectionToken(ownerB),{secret:'pst_test_mock_secret',locationId:locationB,mode:'test'});
  const posts=calls.filter(c=>c.method==='POST');
  assert.deepEqual(posts.map(c=>[c.headers['Stripe-Account'],c.params]),[
    [accountA,{location:locationA}],[accountB,{location:locationB}]
  ]);
  assert.deepEqual(calls.filter(c=>c.pathname.startsWith('/v1/terminal/locations/')).map(c=>c.headers['Stripe-Account']),[accountA,accountB]);
});
test('unauthenticated, unenrolled, invalid and duplicate account ownership are rejected before Stripe calls',async()=>{
  const cases=[
    [undefined,enrollments,'sign_in_required'],
    [{id:'unknown'},enrollments,'not_enrolled'],
    [ownerA,[{...enrollments[0],accountId:'acct_bad/../../account'}],'invalid_enrollment'],
    [ownerA,[{...enrollments[0],accountId:platform}],'invalid_enrollment'],
    [ownerA,[{...enrollments[0],locationId:'tml_bad/path'}],'invalid_enrollment'],
    [ownerA,[...enrollments,{...enrollments[0],locationId:locationB}],'not_enrolled'],
    [ownerA,[...enrollments,{...enrollments[0],djId:'dj-c'}],'invalid_enrollment']
  ];
  for (const [owner,items,code] of cases) {
    const {tap,calls}=fixture({enrollments:items});
    await assert.rejects(tap.createConnectionToken(owner),expectCode(code));
    assert.equal(calls.length,0);
  }
});
test('platform mismatch, live or inactive account, unsuitable merchant and wrong location fail closed before any write',async()=>{
  const cases=[
    [{platform:{id:'acct_other'}},'platform_mismatch'],
    [{account:{livemode:true}},'merchant_ineligible'],
    [{account:{identity:{country:'CA'}}},'merchant_ineligible'],
    [{account:{configuration:{merchant:{capabilities:{card_payments:{status:'restricted'}}}}}},'merchant_ineligible'],
    [{account:{dashboard:'express'}},'merchant_ineligible'],
    [{account:{defaults:{responsibilities:{fees_collector:'application',losses_collector:'application'}}}},'merchant_ineligible'],
    [{location:{livemode:true}},'invalid_location'],
    [{location:{id:locationB}},'invalid_location'],
    [{location:{address:{country:'CA'}}},'invalid_location']
  ];
  for (const [scenario,code] of cases) {
    const {tap,calls}=fixture(scenario);
    await assert.rejects(tap.createPaymentIntent(ownerA,payment),expectCode(code));
    assert.equal(calls.filter(c=>c.method==='POST').length,0);
  }
});
test('strict amount, attempt, purpose and description reject misuse and client-owned scoping before Stripe calls',async()=>{
  const {tap,calls}=fixture();
  for (const amountCents of [0,MIN_CENTS-1,MAX_CENTS+1,NaN,Infinity,'500',1.25]) {
    await assert.rejects(tap.createPaymentIntent(ownerA,{...payment,amountCents}),expectCode('invalid_amount'));
  }
  for (const key of ['account','accountId','location','locationId','currency','payment_method','stripeConnectId','application_fee_amount']) {
    await assert.rejects(tap.createPaymentIntent(ownerA,{...payment,[key]:'untrusted'}),expectCode('invalid_request'));
  }
  await assert.rejects(tap.createPaymentIntent(ownerA,{...payment,attemptId:'bad'}),expectCode('invalid_attempt'));
  await assert.rejects(tap.createPaymentIntent(ownerA,{...payment,purpose:'other'}),expectCode('invalid_purpose'));
  await assert.rejects(tap.createPaymentIntent(ownerA,{...payment,description:'x'.repeat(161)}),expectCode('invalid_description'));
  await assert.rejects(tap.createPaymentIntent(ownerA,{...payment,description:'bad\ntext'}),expectCode('invalid_description'));
  assert.equal(calls.length,0);
});
test('payment intent is USD card-present direct charge only, no fees or destination overrides, and never marks verified',async()=>{
  const {tap,calls}=fixture();
  const result=await tap.createPaymentIntent(ownerA,{...payment,description:'DJ tip'});
  assert.deepEqual(result,{paymentIntentId:'pi_mock1',clientSecret:'pi_mock1_secret_mock',locationId:locationA,
    amountCents:500,intentStatus:'requires_payment_method',mode:'test',verified:false});
  const post=calls.find(c=>c.method==='POST');
  assert.equal(post.headers['Stripe-Account'],accountA);
  assert.equal(post.params.currency,'usd');
  assert.equal(post.params.capture_method,'automatic');
  assert.equal(post.params['payment_method_types[0]'],'card_present');
  assert.equal(post.params['metadata[requestdrop_dj]'],'dj-a');
  assert.equal(post.params['metadata[requestdrop_attempt]'],attemptId);
  assert.equal(post.params['metadata[requestdrop_location]'],locationA);
  assert.equal(post.params.description,'DJ tip');
  assert.equal(Object.keys(post.params).some(k=>/fee|transfer|on_behalf_of|payment_method_data/.test(k)),false);
});
test('same attempt retries reuse Stripe idempotency key; changed amount conflicts; separate DJ has distinct key',async()=>{
  const {tap,calls,attempts}=fixture();
  const first=await tap.createPaymentIntent(ownerA,payment);
  const retry=await tap.createPaymentIntent(ownerA,{...payment,attemptId:attemptId.toUpperCase()});
  assert.equal(first.paymentIntentId,retry.paymentIntentId);
  await assert.rejects(tap.createPaymentIntent(ownerA,{...payment,amountCents:2000}),expectCode('attempt_conflict'));
  const other=await tap.createPaymentIntent(ownerB,payment);
  assert.notEqual(first.paymentIntentId,other.paymentIntentId);
  assert.equal(attempts.size,2);
  const keys=calls.filter(c=>c.method==='POST').map(c=>c.headers['Idempotency-Key']);
  assert.equal(keys[0],keys[1]);
  assert.equal(keys.length,3); // Changed parameters were rejected by the durable reservation.
  assert.notEqual(keys[0],keys[2]);
});
test('non-sandbox token and mismatched PaymentIntent responses are never returned',async()=>{
  const token=fixture({token:{secret:'pst_live_mock_secret'}});
  await assert.rejects(token.tap.createConnectionToken(ownerA),expectCode('invalid_stripe_response'));
  for (const intent of [{livemode:true},{currency:'eur'},{amount:1000},{payment_method_types:['card']},
    {client_secret:'invalid'},{metadata:{requestdrop_dj:'dj-b'}}]) {
    const {tap}=fixture({intent});
    await assert.rejects(tap.createPaymentIntent(ownerA,payment),expectCode('invalid_stripe_response'));
  }
});
test('successful Stripe intent status remains unverified until webhook reconciliation is implemented',async()=>{
  const {tap}=fixture({intent:{status:'succeeded'}});
  const result=await tap.createPaymentIntent(ownerA,payment);
  assert.equal(result.intentStatus,'succeeded');
  assert.equal(result.verified,false);
});

test('attempt reservation is mandatory and expired or changed enrollment cannot create another intent',async()=>{
  const noStore=createTapSandbox({env,readEnrollments:async()=>enrollments});
  assert.equal(noStore.enabled,false);
  const now=1700000000000;
  const first=fixture({clock:()=>now});
  await first.tap.createPaymentIntent(ownerA,payment);
  const expired=fixture({reservations:first.reservations,clock:()=>now+23*60*60*1000});
  await assert.rejects(expired.tap.createPaymentIntent(ownerA,payment),expectCode('attempt_expired'));
  assert.equal(expired.calls.filter(c=>c.method==='POST').length,0);
  const changed=fixture({reservations:first.reservations,clock:()=>now+1000,
    enrollments:[{djId:'dj-a',accountId:accountB,locationId:locationB}]});
  await assert.rejects(changed.tap.createPaymentIntent(ownerA,payment),expectCode('attempt_conflict'));
  assert.equal(changed.calls.filter(c=>c.method==='POST').length,0);
});
test('failed attempt store prevents writes and does not expose internal errors',async()=>{
  const {tap,calls}=fixture({reserveAttempt:async()=>{throw Error('private connection detail');}});
  await assert.rejects(tap.createPaymentIntent(ownerA,payment),err=>
    expectCode('attempt_store_unavailable')(err) && !err.message.includes('private'));
  assert.equal(calls.filter(c=>c.method==='POST').length,0);
});
