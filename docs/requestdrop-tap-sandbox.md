# REQUESTDROP TAP: sandbox server foundation

Status: **unwired and disabled**. The module implements test-mode connection-token
and server-created card-present PaymentIntent requests. Automated tests use a mock
Stripe transport; no real or sandbox Stripe transaction has yet been performed.
The native SDK, authenticated HTTP routes, receipts, refunds and durable verified
ledger are not implemented by this change.

## Server-only integration contract

Import `createTapSandbox` from `requestdrop-tap-sandbox.js`. Keep it out of native
clients and public bundles. It will remain disabled unless all of the following
are explicitly configured in isolated staging:

- `REQUESTDROP_TAP_SANDBOX_ENABLED=true`.
- `REQUESTDROP_TAP_SANDBOX_KEY`: dedicated sandbox secret or restricted key with
  minimal permissions. No fallback to production Connect keys.
- `REQUESTDROP_TAP_SANDBOX_PLATFORM_ACCOUNT_ID`: the expected sandbox platform ID.
- A server-owned `readEnrollments()` function returning private records
  `{djId, accountId, locationId}` for test-mode connected accounts and locations.
- A durable, atomic `reserveAttempt(record)` implementation. The record
  `{djId,attemptId,fingerprint,createdAt}` must be unique by `(djId,attemptId)`;
  insert-or-return the existing row without overwriting any fields. The test
  fixture uses a map only to exercise the contract. Do not use an in-memory map
  for a deployed service.

Pass only the authenticated DJ principal obtained from the server session
to `createConnectionToken(principal)` and `createPaymentIntent(principal, input)`.
Never construct the principal or enrollment from the client body. Both methods
recheck sandbox platform identity, US merchant/card-payment eligibility, and
the merchant-owned US sandbox Terminal location. The app must use the returned
location for native discovery/connection; connection-token location scoping
alone only applies to internet-connected readers.

Input: `{amountCents, attemptId, purpose, description?}`. Supported purposes
are tip, booking and balance. Use a stable UUID v4 for the same payment attempt;
integer USD cents must be 100 to 50,000 (conservative sandbox cap, not final pricing).
The server controls currency, account, location, capture, and payment method.
No platform fee or transfer is added. The durable reservation blocks changed
parameters/merchant and retries at 23 hours (before Stripe may prune API v1
idempotency keys). Never automatically mint another attempt after a network timeout.
Do not include card information or sensitive personal information in a description.

## Required before connecting to native clients or releasing anything

- Provision an isolated sandbox with a compatible v2 US direct-charge merchant,
  active card-payment capability and actual Terminal location. Do not migrate or
  recreate existing live accounts. Verify the configured test key and permissions.
- Add authenticated, rate-limited HTTPS routes with no-store responses and
  server-owned durable attempt reservations; reconcile uncertain attempts before
  issuing replacements. Keep existing web payments independent.
- Implement a separate signed test webhook endpoint and durable account-scoped
  ledger with event/PaymentIntent deduplication, payment status reconciliation,
  refunds and receipts. The module deliberately returns `verified:false`, even
  when the Stripe response status is succeeded.
- Add native Stripe Terminal SDK support, reconnect/credential reset when DJ
  changes, correct enrolled location, capture/retry/cancel flows and Apple
  acceptance terms/entitlements. Android requires supported physical hardware.
- Complete physical iOS/Android sandbox tests, including account isolation,
  repeated taps, declines, cancellation, reconnects, idempotent retries, merchant
  attribution and webhook confirmation. Keep live configuration and UI disabled
  until separately reviewed and approved.

Official API references:

- https://docs.stripe.com/api/v2/core/accounts/retrieve
- https://docs.stripe.com/api/terminal/locations/retrieve
- https://docs.stripe.com/api/terminal/connection_tokens/create
- https://docs.stripe.com/api/idempotent_requests
- https://docs.stripe.com/terminal/payments/setup-reader/tap-to-pay.md?platform=ios
- https://docs.stripe.com/terminal/payments/setup-reader/tap-to-pay.md?platform=android
