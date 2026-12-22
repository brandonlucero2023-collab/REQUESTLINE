# REQUESTDROP production launch checklist

Snapshot: December 22, 2026. This is a release gate, not a claim of completion.
Only the production service's deployed SHA and observed public read-only checks
are marked deployed. Development changes must pass regression and isolated
staging before merging. Main automatically deploys to Render.

| Area | State | Verified evidence / remaining gate |
| --- | --- | --- |
| Production & design | Deployed (partial) | Render exact SHA 6e2ebefb5ad5318b5bd0620f8911d628248fad0c, homepage HTTP 200 and exact Liquid Neon stylesheet hash. Homepage, Venues, Plans and Companion linked CSS; business card and table lacked it. Hardening PR adds the missing links and primary actions; static coverage tests pass; visual QA pending. |
| Native iOS / Android | Implemented (partial), tested (partial) | Existing draft PR #15, c5514afe7568302e21c1e26b7990d4bd2f3f8b15 fixes stalled response bodies and cancellation; six focused tests passed, CI run 51007449354. Full parity, dependency/security remediation, real push and camera, biometric and deep link tests, physical devices and signing remain gated. |
| Authentication | Implemented (partial) | Existing universal email login, account recovery, owner checks and mobile device session work. Registration Finish, persistence after restart, account deletion, recovery, cross-account isolation must be tested in isolated staging. |
| Payments | Implemented (partial) | Existing Stripe Connect, manual links and Zelle recipient settings; hardening branch prevents duplicate ledger totals/replayed alert recency and ambiguous webhook timestamps. No real payments tested. Provider sandbox, wallets, correct payouts and accurate fee/refund reporting remain gated. Manual/external links are not verified receipt evidence. |
| REQUESTDROP TAP | Blocked / pending integration | Issue #17. No native Terminal route or SDK verified. Must remain hidden. Confirm test-only merchant/location eligibility, direct-charge attribution, connection tokens, idempotency and webhooks, Apple entitlements, supported Android and actual device certification before activation. |
| Requests, shoutouts, replies | Implemented (partial) | Existing guest/DJ queues and two-way replies; PR #15 contains request/reply dedup and notification improvements. Full retry, moderation, spam and back-and-forth alert smoke tests pending. |
| Notifications | Implemented (partial) | Existing web infrastructure and native outbox in PR #15. Verify repeated legitimate replies, preferences persistence, links, push receipts, background delivery, SMS consent and email flow; no live push claimed. |
| Serato | Implemented (partial), tested (unit) | Local bridge track selection, bounded retry, heartbeat and expiration tests pass. New companion's live track expires after two minutes without reports; legacy manual/exporter behavior unchanged. Actual macOS/Windows installation, Serato pairing, start/reconnect, artwork/previews and performance testing required. |
| Digital business cards | Implemented (partial) | Existing public profile, owner-only editing, photo, contacts/links and QR. Verify permissions, preserved old QR URLs, username changes and real phone sharing. |
| Venue discovery / rosters | Implemented (partial) | Public directory and roster exist; verify all named venues against authoritative data and test location, tonight, upcoming schedule, directions and DJ association. No fabricated listings or bulk paid imports. |
| Table Connect / kiosk | Draft, tested (historical) | PR #2 includes table QR, venue management and ephemeral TLS Postgres checks. Rebase against current main, latest CI, isolated staging, actual QR scan, print and nonproduction wallet tests remain. |
| Dashboard / settings | Implemented (partial) | Existing navigation, payments, notification and owner edit work. Check compact layout, collapsed defaults, saved feedback and cross-device preferences. |
| Business / monetization | Gated | Free request flow preserved. Do not launch fees or subscriptions without authorization; stage entitlement and analytics work first. |
| Admin HQ | Pending verification | Existing admin tools require protected access. Review analytics, support, health, privacy, and least privilege before expansion. |
| Performance / security | Partially verified | One Render free service; no warning/error entries returned in window since deploy, no HTTP performance metrics returned, no load proof, no dedicated health check. Web dependency fflate updated to version already on mobile development branch; CI audit pending. |
| App Store / Google Play | Blocked / pending owner action | No signed store build or actual device certification. Need privacy/deletion flow, store policy, assets/metadata, developer identity, required credentials and submission approval. |
| Staging / database recovery | Blocked | No isolated hosted staging or Render-managed database visible; DATABASE_URL exists. Obtain safe test data, production backup/restore evidence, and verify separation with no production credentials. No production migrations or deploy authorized by CI alone. |

## Release workflow
1. Keep PR #2 and #15 draft; reconcile independently with production baseline.
2. Run deterministic regression and dependency checks on each PR; distinguish
   a prior passing run from the current head.
3. Use isolated data and test credentials; do not issue live payment requests.
4. Verify device-dependent functionality on real hardware and collect evidence.
5. Verify rollback and a recoverable backup before production changes.
6. Record exact commit, test runs, deployment ID, health and post-deploy probes.
7. Never activate unapproved fees, paid plans, services or hardware.
