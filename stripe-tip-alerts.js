const {createHmac, timingSafeEqual} = require('node:crypto');

const signingSecret = process.env.REQUESTLINE_STRIPE_TIP_WEBHOOK_SECRET;
const paymentLink = process.env.REQUESTLINE_STRIPE_TIP_LINK_ID;
const djSlug = process.env.REQUESTLINE_STRIPE_TIP_DJ;
const enabled = /^whsec_\S+$/.test(signingSecret || '') &&
  /^plink_[A-Za-z0-9]+$/.test(paymentLink || '') &&
  /^[a-z0-9-]{3,35}$/.test(djSlug || '');

async function readEvent(req, now = Date.now()) {
  const header = req.headers['stripe-signature'];
  if (typeof header !== 'string') throw new Error('Stripe signature required');
  const parts = header.split(',').map(part => part.trim());
  const timestamp = parts.find(part => /^t=\d+$/.test(part))?.slice(2);
  if (!timestamp || Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) {
    throw new Error('Stripe signature expired');
  }
  const signatures = parts.filter(part => /^v1=[a-f0-9]{64}$/.test(part));
  if (!signatures.length) throw new Error('Stripe signature required');

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) throw new Error('Stripe event too large');
    chunks.push(chunk);
  }
  const payload = Buffer.concat(chunks);
  const expected = createHmac('sha256', signingSecret).update(timestamp + '.').update(payload).digest();
  if (!signatures.some(part => timingSafeEqual(expected, Buffer.from(part.slice(3), 'hex')))) {
    throw new Error('Invalid Stripe signature');
  }
  return JSON.parse(payload.toString('utf8'));
}

function confirmedTip(event) {
  if (!event || event.livemode !== true ||
      !['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) return null;
  const session = event.data?.object;
  if (session?.object !== 'checkout.session' || session.payment_link !== paymentLink ||
      session.mode !== 'payment' || session.payment_status !== 'paid' || session.currency !== 'usd' ||
      !/^cs_live_[A-Za-z0-9]+$/.test(session.id || '') ||
      !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0) return null;
  return {id: session.id, cents: session.amount_total};
}

function recentTipAlerts(state, djId) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return (state.confirmedTips || []).filter(tip => tip.djId === djId && tip.created >= cutoff)
    .slice(-50).map(({id, cents}) => ({id, cents}));
}

module.exports = {enabled, djSlug, readEvent, confirmedTip, recentTipAlerts};
