const test = require('node:test');
const assert = require('node:assert/strict');
const {appendReplyEvent, guestOutcome, quickReplies} = require('../request-outcomes');

test('successive identical legitimate replies retain distinct event IDs and visible text', () => {
  const request = {created: Date.now(), song:'Test',artist:'Test',status:'pending',quickReply:'got-you'};
  const a=appendReplyEvent(request,'djReplyEvents','got-you');
  const b=appendReplyEvent(a,'djReplyEvents','got-you');
  assert.deepEqual(guestOutcome(b).djReplyEvents, [{id:1,text:'I got you!'},{id:2,text:'I got you!'}]);
  assert.equal(a.djReplyEvents.length,1);
});

test('expanded quick replies are available without implying payment or changing status', () => {
  for (const [key, text] of [['great-pick','Great choice!'],['coming-soon','Coming up soon.'],['got-you','I got you!'],['send-another','Send another request.']]) {
    assert.ok(quickReplies[key].includes(text));
  }
  const r=guestOutcome({status:'pending', created:Date.now(), song:'test',artist:'test',quickReply:'coming-soon'});
  assert.equal(r.status,'pending');
});
