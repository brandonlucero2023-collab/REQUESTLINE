const {createHmac, timingSafeEqual} = require('node:crypto');

const signingSecret = process.env.REQUESTLINE_STRIPE_TIP_WEBHOOK_SECRET;
const connectSecret = process.env.REQUESTLINE_STRIPE_CONNECT_WEBHOOK_SECRET;
const connectEnabled = /^whsec_\S+$/.test(connectSecret || '');
const paymentLink = process.env.REQUESTLINE_STRIPE_TIP_LINK_ID;
const djSlug = process.env.REQUESTLINE_STRIPE_TIP_DJ;
const enabled = /^whsec_\S+$/.test(signingSecret || '') &&
  /^plink_[A-Za-z0-9]+$/.test(paymentLink || '') &&
  /^[a-z0-9-]{3,35}$/.test(djSlug || '');

async function readEvent(req, now = Date.now(), connected = false) {
  const secret = connected ? connectSecret : signingSecret;
  if (!/^whsec_\S+$/.test(secret || '')) throw new Error('Stripe webhook is not configured');
  const header = req.headers['stripe-signature'];
  if (typeof header !== 'string') throw new Error('Stripe signature required');
  const parts = header.split(',').map(part => part.trim());
  const timestamps = parts.filter(part => part.startsWith('t='));
  if (timestamps.length !== 1 || !/^t=\d+$/.test(timestamps[0])) {
    throw new Error('Invalid Stripe timestamp');
  }
  const timestamp = timestamps[0].slice(2);
  if (!Number.isSafeInteger(Number(timestamp)) ||
      Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) {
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
  const expected = createHmac('sha256', secret).update(timestamp + '.').update(payload).digest();
  if (!signatures.some(part => timingSafeEqual(expected, Buffer.from(part.slice(3), 'hex')))) {
    throw new Error('Invalid Stripe signature');
  }
  return JSON.parse(payload.toString('utf8'));
}

const requestTipReference = value => typeof value === "string" && /^rdreq_[a-f0-9]{48}$/.test(value) ? value : "";

function confirmedTip(event, connected = false) {
  if (!event || event.livemode !== true ||
      !['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) return null;
  const session = event.data?.object;
  if (session?.object !== 'checkout.session' || (connected ? !/^plink_[A-Za-z0-9]+$/.test(session.payment_link || '') || !/^acct_[A-Za-z0-9]+$/.test(event.account || '') : Boolean(event.account) || session.payment_link !== paymentLink) ||
      session.mode !== 'payment' || session.payment_status !== 'paid' || session.currency !== 'usd' ||
      !/^cs_live_[A-Za-z0-9]+$/.test(session.id || '') ||
      !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0) return null;
  const reference = requestTipReference(session.client_reference_id);
  return {id: session.id, cents: session.amount_total, ...(reference ? {reference} : {}), ...(connected ? {account: event.account, paymentLink: session.payment_link} : {})};
}

function linkedRequestId(state, djId, reference) {
  if (!requestTipReference(reference)) return undefined;
  return (state.requests || []).find(r => r.djId === djId && r.tipReference === reference)?.id;
}

// Preserve the first valid persisted payment per source and DJ. A repeated
// Stripe event (or manual submission) must not change the amount or recency
// of an existing ledger entry, even if legacy data already contains duplicates.
function uniqueTips(tips, djId) {
  const seen = new Set();
  return (tips || []).filter(tip => {
    if (!tip || tip.djId !== djId || typeof tip.id !== 'string' || !tip.id ||
        seen.has(tip.id) || !Number.isSafeInteger(tip.cents) || tip.cents <= 0) return false;
    seen.add(tip.id);
    return true;
  });
}

function requestTipTotals(state, djId) {
  const totals = new Map();
  for (const tip of uniqueTips(state.confirmedTips, djId)) {
    if (!tip.requestId) continue;
    totals.set(tip.requestId, (totals.get(tip.requestId) || 0) + tip.cents);
  }
  return totals;
}

function recentTipAlerts(state, djId) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return uniqueTips(state.confirmedTips, djId).filter(tip => tip.created >= cutoff)
    .slice(-50).map(({id, cents, created}) => ({id, cents, created}));
}

function tipSummary(state, djId, now = Date.now()) {
  const verified = uniqueTips(state.confirmedTips, djId).map(t => ({...t, method:'stripe', verified:true}));
  const manual = uniqueTips(state.manualTips, djId).map(t => ({...t, verified:false}));
  const tips = [...verified, ...manual].sort((a,b) => b.created-a.created);
  const recent = tips.filter(t => t.created >= now - 86400000);
  return {totalCents: tips.reduce((s,t)=>s+t.cents,0), last24hCents: recent.reduce((s,t)=>s+t.cents,0), count: tips.length,
    verifiedCents: verified.reduce((s,t)=>s+t.cents,0), manualCents: manual.reduce((s,t)=>s+t.cents,0),
    recent: tips.slice(0,10).map(({id,cents,created,method,verified})=>({id,cents,created,method,verified}))};
}
module.exports = {enabled, connectEnabled, djSlug, readEvent, confirmedTip, linkedRequestId, requestTipTotals, recentTipAlerts, tipSummary};
