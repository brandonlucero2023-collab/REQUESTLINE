'use strict';

const {createHash} = require('node:crypto');

// REQUESTDROP TAP is an isolated sandbox integration only. This module is
// deliberately not registered with the production server or native app yet.
// Never fall back to the existing live Connect credential.
const API_VERSION = '2026-11-18.endive'; // Match the existing Connect transport.
const MIN_CENTS = 100;
const SAFE_RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;
const MAX_CENTS = 50000; // Conservative sandbox-only ceiling, not a production pricing decision.
const idPattern = prefix => new RegExp('^' + prefix + '[A-Za-z0-9]{1,128}$');
const accountIdPattern = idPattern('acct_');
const locationIdPattern = idPattern('tml_');
const intentIdPattern = idPattern('pi_');
const testKeyPattern = /^(?:sk|rk)_test_[A-Za-z0-9_-]{1,256}$/;
const attemptIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const principalIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const purposes = new Set(['tip', 'booking', 'balance']);

class TapSandboxError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'TapSandboxError';
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => { throw new TapSandboxError(status, code, message); };

function validatePaymentRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['amountCents','attemptId','purpose','description'].includes(key))) {
    fail(400, 'invalid_request', 'Only amountCents, attemptId, purpose and description are accepted');
  }
  const {amountCents, attemptId, purpose} = input;
  if (!Number.isSafeInteger(amountCents) || amountCents < MIN_CENTS || amountCents > MAX_CENTS) {
    fail(400, 'invalid_amount', 'Sandbox amount must be an integer from 100 to 50000 cents');
  }
  if (typeof attemptId !== 'string' || !attemptIdPattern.test(attemptId)) {
    fail(400, 'invalid_attempt', 'A stable UUID v4 payment attempt ID is required');
  }
  if (!purposes.has(purpose)) fail(400, 'invalid_purpose', 'Unsupported payment purpose');
  const description = input.description === undefined ? '' : input.description;
  if (typeof description !== 'string' || description.length > 160 || /[\x00-\x1f\x7f]/.test(description)) {
    fail(400, 'invalid_description', 'Description must be text of at most 160 characters');
  }
  return {amountCents, attemptId:attemptId.toLowerCase(), purpose, description:description.trim()};
}

// Keep the key stable across retries; do not put amount, purpose, or location
// in the key. Stripe rejects changed parameters under a previously used key.
// The required attempt store reserves this key before the Stripe write and
// blocks changed enrollment and retries near Stripe's key retention limit.
function intentKey(djId, accountId, attemptId) {
  const digest = createHash('sha256').update(JSON.stringify(['requestdrop-tap-sandbox-v1',djId,accountId,attemptId])).digest('hex');
  return 'rd-tap-test-' + digest;
}

// reserveAttempt MUST atomically insert-or-return a durable record keyed by
// (djId, attemptId), never overwrite its fingerprint/createdAt, and enforce
// uniqueness across server instances. No in-memory or implicit default store.
function createTapSandbox({env=process.env, fetchImpl=globalThis.fetch, readEnrollments,
  reserveAttempt, clock=Date.now} = {}) {
  const key = String(env.REQUESTDROP_TAP_SANDBOX_KEY || '').trim();
  const platform = String(env.REQUESTDROP_TAP_SANDBOX_PLATFORM_ACCOUNT_ID || '').trim();
  const enabled = env.REQUESTDROP_TAP_SANDBOX_ENABLED === 'true' &&
    testKeyPattern.test(key) && accountIdPattern.test(platform) &&
    typeof fetchImpl === 'function' && typeof readEnrollments === 'function' &&
    typeof reserveAttempt === 'function' && typeof clock === 'function';

  function assertEnabled() {
    if (!enabled) fail(503, 'tap_sandbox_disabled', 'REQUESTDROP TAP sandbox is disabled');
  }

  async function stripe(path, {method='GET', account, data, idempotency} = {}) {
    assertEnabled();
    const headers = {Authorization:'Bearer ' + key, 'Stripe-Version':API_VERSION};
    if (account) headers['Stripe-Account'] = account;
    if (idempotency) headers['Idempotency-Key'] = idempotency;
    if (data) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    let response;
    let result;
    try {
      response = await fetchImpl('https://api.stripe.com' + path, {
        method, headers,
        body:data ? new URLSearchParams(data) : undefined,
        signal:AbortSignal.timeout(12000),
        redirect:'error'
      });
      result = await response.json();
    } catch {
      fail(503, 'stripe_unavailable', 'Stripe sandbox is unavailable');
    }
    // No raw Stripe errors, credentials, account object or request bodies are
    // exposed to clients or logged. Idempotency conflicts require retrying the
    // original attempt parameters, never minting a fresh key automatically.
    if (!response.ok) {
      if (response.status === 409 || result?.error?.type === 'idempotency_error') {
        fail(409, 'attempt_conflict', 'This payment attempt already has different parameters or is in progress');
      }
      fail(503, 'stripe_unavailable', 'Stripe sandbox rejected or could not complete the operation');
    }
    return result;
  }

  function authenticatedDJId(principal) {
    // Caller MUST supply the principal from authenticated server session,
    // never the JSON request body. Enrollment is read from server-owned state.
    const djId = principal?.id;
    if (typeof djId !== 'string' || !principalIdPattern.test(djId)) {
      fail(401, 'sign_in_required', 'Sign in required');
    }
    return djId;
  }

  async function eligibleEnrollment(principal) {
    assertEnabled();
    const djId = authenticatedDJId(principal);
    let enrollments;
    try { enrollments = await readEnrollments(); }
    catch { fail(503, 'tap_sandbox_disabled','Sandbox enrollments unavailable'); }
    if (!Array.isArray(enrollments)) fail(503, 'tap_sandbox_disabled','Sandbox enrollments unavailable');
    const matches = enrollments.filter(item=>item?.djId === djId);
    if (matches.length !== 1) fail(403, 'not_enrolled', 'No unique sandbox enrollment for this DJ');
    const {accountId, locationId} = matches[0];
    if (typeof accountId !== 'string' || !accountIdPattern.test(accountId) || accountId === platform ||
        typeof locationId !== 'string' || !locationIdPattern.test(locationId) ||
        enrollments.filter(item=>item?.accountId === accountId).length !== 1) {
      fail(403, 'invalid_enrollment', 'Sandbox account or location enrollment is invalid or ambiguous');
    }
    // Account IDs do not encode live/test mode. Verify the sandbox credential's
    // platform identity and inspect the connected account's actual livemode.
    const platformAccount = await stripe('/v1/account');
    if (platformAccount?.object !== 'account' || platformAccount.id !== platform) {
      fail(503, 'platform_mismatch', 'Stripe sandbox platform could not be verified');
    }
    const account = await stripe('/v2/core/accounts/' + accountId +
      '?include%5B%5D=configuration.merchant&include%5B%5D=identity&include%5B%5D=defaults');
    if (account?.object !== 'v2.core.account' || account.id !== accountId || account.livemode !== false ||
        account.identity?.country !== 'US' ||
        account.configuration?.merchant?.capabilities?.card_payments?.status !== 'active' ||
        account.dashboard !== 'full' ||
        account.defaults?.responsibilities?.fees_collector !== 'stripe' ||
        account.defaults?.responsibilities?.losses_collector !== 'stripe') {
      fail(403, 'merchant_ineligible', 'Sandbox merchant is not eligible for US direct-charge card payments');
    }
    const location = await stripe('/v1/terminal/locations/' + locationId, {account:accountId});
    if (location?.object !== 'terminal.location' || location.id !== locationId ||
        location.livemode !== false || location.address?.country !== 'US') {
      fail(403, 'invalid_location', 'Sandbox Terminal location could not be verified');
    }
    return {djId, accountId, locationId};
  }

  async function createConnectionToken(principal) {
    const {accountId, locationId} = await eligibleEnrollment(principal);
    const token = await stripe('/v1/terminal/connection_tokens', {
      method:'POST', account:accountId, data:{location:locationId}
    });
    // A location-scoped token constrains internet-connected readers; the app
    // still needs to use the enrolled location for Tap to Pay/mobile readers.
    if (token?.object !== 'terminal.connection_token' ||
        typeof token.secret !== 'string' || !/^pst_test_[A-Za-z0-9_-]+$/.test(token.secret)) {
      fail(503, 'invalid_stripe_response', 'Stripe did not return a sandbox connection token');
    }
    return {secret:token.secret, locationId, mode:'test'};
  }

  async function createPaymentIntent(principal, input) {
    assertEnabled();
    authenticatedDJId(principal);
    const {amountCents,attemptId,purpose,description} = validatePaymentRequest(input);
    const {djId,accountId,locationId} = await eligibleEnrollment(principal);
    // Reserve before calling Stripe. The stored fingerprint includes all
    // mutable parameters, including account and location, so even a changed
    // enrollment cannot create a second intent for the same original attempt.
    const fingerprint = createHash('sha256').update(JSON.stringify(
      [accountId, locationId, amountCents, purpose, description])).digest('hex');
    const now = clock();
    if (!Number.isSafeInteger(now)) fail(503, 'attempt_store_unavailable', 'Payment attempt store unavailable');
    let reservation;
    try { reservation = await reserveAttempt({djId,attemptId,fingerprint,createdAt:now}); }
    catch { fail(503, 'attempt_store_unavailable', 'Payment attempt store unavailable'); }
    if (reservation?.djId !== djId || reservation.attemptId !== attemptId ||
        !Number.isSafeInteger(reservation.createdAt) || reservation.createdAt > now ||
        typeof reservation.fingerprint !== 'string') {
      fail(503, 'attempt_store_unavailable', 'Payment attempt store returned an invalid reservation');
    }
    if (reservation.fingerprint !== fingerprint) {
      fail(409, 'attempt_conflict', 'This payment attempt already has different parameters');
    }
    // Stripe may prune API v1 idempotency keys after 24 hours. Never reuse
    // an older key; reconcile the original attempt before starting a new one.
    if (now - reservation.createdAt >= SAFE_RETRY_WINDOW_MS) {
      fail(409, 'attempt_expired', 'Reconcile the original payment attempt before retrying');
    }
    const intent = await stripe('/v1/payment_intents', {
      method:'POST', account:accountId,
      idempotency:intentKey(djId,accountId,attemptId),
      data:{
        amount:String(amountCents), currency:'usd', capture_method:'automatic',
        'payment_method_types[0]':'card_present',
        description:description || 'REQUESTDROP TAP sandbox ' + purpose,
        'metadata[requestdrop_tap]':'sandbox_v1',
        'metadata[requestdrop_dj]':djId,
        'metadata[requestdrop_attempt]':attemptId,
        'metadata[requestdrop_purpose]':purpose,
        'metadata[requestdrop_location]':locationId
      }
    });
    const allowedStatuses = ['requires_payment_method','requires_confirmation','requires_action','processing','requires_capture','canceled','succeeded'];
    // A server-created intent does not prove payment was received. Never
    // publish it as a verified tip; signed webhook reconciliation is separate.
    if (intent?.object !== 'payment_intent' || intent.livemode !== false ||
        typeof intent.id !== 'string' || !intentIdPattern.test(intent.id) ||
        typeof intent.client_secret !== 'string' || !intent.client_secret.startsWith(intent.id + '_secret_') ||
        intent.client_secret.length <= intent.id.length + '_secret_'.length ||
        intent.amount !== amountCents || intent.currency !== 'usd' ||
        intent.capture_method !== 'automatic' ||
        !Array.isArray(intent.payment_method_types) || intent.payment_method_types.length !== 1 ||
        intent.payment_method_types[0] !== 'card_present' ||
        intent.metadata?.requestdrop_tap !== 'sandbox_v1' ||
        intent.metadata?.requestdrop_dj !== djId ||
        intent.metadata?.requestdrop_attempt !== attemptId ||
        intent.metadata?.requestdrop_purpose !== purpose ||
        intent.metadata?.requestdrop_location !== locationId ||
        !allowedStatuses.includes(intent.status)) {
      fail(503, 'invalid_stripe_response', 'Stripe did not return the expected sandbox card-present intent');
    }
    return {paymentIntentId:intent.id, clientSecret:intent.client_secret, locationId, amountCents,
      intentStatus:intent.status, mode:'test', verified:false};
  }

  return {enabled, createConnectionToken, createPaymentIntent};
}

module.exports = {createTapSandbox, TapSandboxError, MIN_CENTS, MAX_CENTS};
