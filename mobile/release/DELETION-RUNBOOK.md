# Account deletion rollout and operation (development only)

**Never enable these flags, call a live Stripe write, merge or deploy without Brandon's approval.**

## Before approval
- Validate release candidate on separate HTTPS staging with synthetic DJ/business data; no production credentials. Run root tests, mobile tests, audit, Android/iOS exports, TLS PostgreSQL and browser suites. Rehearse restore and deletion-safe recovery from an isolated backup.
- Assign a privacy operator and backup. Adopt and publish a legally reviewed retention schedule for verified settlement facts, payment-provider identifiers, deletion references, backups and provider-held records. Existing code deliberately does not guess legal retention time or purge financial records automatically. Define a monitored completion target and escalation path for pending provider work; publish that timeframe and privacy/support channels before enabling. Expired backups must not resurrect deleted accounts.
- Test the actual payment-link lifecycle in a segregated provider test environment before making any live provider change. Current live client requires independently verified owner credentials, link write authorization and a separate rollout flag; synthetic tests inject a fake provider and never contact Stripe. Do not input live data in staging.
- Complete Apple/Google privacy declarations and verify external deletion URL is accessible without login. Verify native account deletion from a physical signed-in iOS and Android device.

## Owner-initiated flow
1. In app dashboard or DJ settings, select Account deletion; business owners use the business editor or public /account-deletion. Re-enter current password and type DELETE. No support request is required to initiate erasure.
2. Ordinary accounts are erased immediately. Both web and native sign-in credentials and Serato bridge access become invalid. Save the private receipt; no personal details are returned by POST /api/account/deletion-status.
3. Managed payment-link cases show account removed / provider cleanup pending. Keep the private receipt and use status lookup. External independent merchant/provider accounts are outside REQUESTDROP account deletion. Previously downloaded contacts, cached copies, delivered notifications and provider-held records cannot be remotely erased by this app.
4. Old intake records represent only intake, never completed deletion. Ask an owner to reauthenticate using the new flow or handle the old request under the reviewed privacy procedure; never act on an old slug.

## Operator queue (only after deployment and explicit provider authorization)
- REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED enables owner fulfillment and status routes. REQUESTDROP_ACCOUNT_DELETION_PROVIDER_CLEANUP_ENABLED is independently disabled by default.
- GET /api/admin/account-deletion-requests with the server admin key returns pending provider references and exact saved link IDs/account scope, or legacy URL digests. Treat the response as private; never log or share the admin key or private references.
- Verify the actual saved payment link, correct merchant account and provider permissions before authorizing POST /api/admin/account-deletion-requests/:reference/provider-cleanup with the admin header and JSON fields kind (connect or legacy), paymentLink (exact plink ID). Legacy records without a link ID require an operator to locate it through an authorized provider read; the server compares the normalized URL digest before any write. Unexpected or missing provider identity fails closed. No transfers, refunds, payouts or account closure.
- Completion is recorded only after every managed link is provider-confirmed inactive. Retry a failed or uncertain operation using the same private reference and exact link ID; the write uses a stable idempotency key. State and public status stay pending unless confirmed.
- Preserve minimum verified settlement records and handle signed late events without recreating an account, sending alerts or attaching payment to someone else. Never publish or reassign retired managed links. Audit pending work regularly and document completion in a privacy-safe manner.
