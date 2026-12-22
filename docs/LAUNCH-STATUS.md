# REQUESTDROP production launch checklist

Snapshot: December 22, 2026. This is a release gate, not a claim of completion.
Only the production service's deployed SHA and observed public read-only checks
are marked deployed. Development changes must pass regression and isolated
staging before merging. Main automatically deploys to Render.

| Area | State | Verified evidence / remaining gate |
| --- | --- | --- |
| Production & design | Deployed (partial) | Render exact SHA 6e2ebefb5ad5318b5bd0620f8911d628248fad0c, homepage HTTP 200 and exact Liquid Neon stylesheet hash. Homepage, Venues, Plans and Companion linked CSS; business card and table lacked it. Hardening PR adds the missing links and primary actions; static coverage tests pass; visual QA pending. |
| Native iOS / Android | Implemented (partial), tested (partial) | Existing draft PR #15, c5514afe7568302e21c1e26b7990d4bd2f3f8b15 fixes stalled response bodies and cancellation; six focused tests passed, CI run 51007449354 succeeded. Deep-link and QR-route hardening at 39a73bd0a9460fd4f57a630a2bfafd866b2f1977 passes nine focused tests; CI run 51008492787. Full parity, dependency/security remediation, real push and camera, biometric and deep link tests, physical devices and signing remain gated. |
| Authentication | Implemented (partial) | Existing universal email login, account recovery, owner checks and mobile device session work. Registration Finish, persistence after restart, account deletion, recovery, cross-account isolation must be tested in isolated staging. |
| Payments | Implemented (partial) | Existing Stripe Connect, manual links and Zelle recipient settings; hardening branch prevents duplicate ledger totals/replayed alert recency and ambiguous webhook timestamps. No real payments tested. Provider sandbox, wallets, correct payouts and accurate fee/refund reporting remain gated. Manual/external links are not verified receipt evidence. |
| REQUESTDROP TAP | Blocked / pending integration | Issue #17. Test-only, unwired sandbox module and mocked tests now implement scoped Terminal connection tokens, card-present intents and duplicate prevention contracts; real sandbox credentials, durable reservation adapter, authenticated routes, verified webhook ledger, native Terminal SDK and test devices are still missing. Must remain hidden. Confirm test-only merchant/location eligibility, direct-charge attribution, connection tokens, idempotency and webhooks, Apple entitlements, supported Android and actual device certification before activation. |
| Requests, shoutouts, replies | Implemented (partial) | Existing guest/DJ queues and two-way replies; PR #15 contains request/reply dedup and notification improvements. Web hardening adds expanded quick replies and exact request navigation; repeated reply event and navigation tests pass. Full retry, moderation, spam and back-and-forth alert smoke tests pending. |
| Notifications | Implemented (partial) | Existing web infrastructure and native outbox in PR #15. Web push requests/replies now target the matching request in the authenticated DJ queue using a validated fragment; mock worker and client navigation tests pass. Verify repeated legitimate replies, preferences persistence, links, push receipts, background delivery, SMS consent and email flow; no live push claimed. |
| Serato | Implemented (partial), tested (unit) | Local bridge track selection, bounded retry, heartbeat and expiration tests pass. New companion's live track expires after two minutes without reports; legacy manual/exporter behavior unchanged. Actual macOS/Windows installation, Serato pairing, start/reconnect, artwork/previews and performance testing required. |
| Digital business cards | Implemented (partial) | Existing public profile, owner-only editing, photo, contacts/links and QR. Verify permissions, preserved old QR URLs, username changes and real phone sharing. |
| Venue discovery / rosters | Implemented (partial) | Public directory and roster exist; verify all named venues against authoritative data and test location, tonight, upcoming schedule, directions and DJ association. No fabricated listings or bulk paid imports. |
| Table Connect / kiosk | Draft, tested (historical) | PR #2 includes table QR, venue management and ephemeral TLS Postgres checks. Logout/dashboard race fix d75b60f0f6dd8dc770d25ae0ba909a7f5bd24b70 passes two focused tests; run 51008407117. PR is not mergeable against current main; reconcile conflicts, rerun CI, verify isolated staging, physical QR/print and nonproduction wallet tests. |
| Dashboard / settings | Implemented (partial) | Existing navigation, payments, notification and owner edit work. Check compact layout, collapsed defaults, saved feedback and cross-device preferences. |
| Business / monetization | Gated | Free request flow preserved. Do not launch fees or subscriptions without authorization; stage entitlement and analytics work first. |
| Admin HQ | Pending verification | Existing admin tools require protected access. Review analytics, support, health, privacy, and least privilege before expansion. |
| Performance / security | Partially verified | One Render free service; no warning/error entries returned in window since deploy, no HTTP performance metrics returned, no load proof, no dedicated health check. Web dependency fflate updated to version already on mobile development branch; First hardening commit d169c2fce2cc66dc8a9846284cbf02872417b22a passed 35/35 full tests and reported zero known npm vulnerabilities in CI run 51007933787, which does not cover later patches. Mobile audit remains unresolved. |
| App Store / Google Play | Blocked / pending owner action | No signed store build or actual device certification. Need privacy/deletion flow, store policy, assets/metadata, developer identity, required credentials and submission approval. |
| Staging / database recovery | Blocked | No isolated hosted staging or Render-managed database visible; DATABASE_URL exists. Obtain safe test data, production backup/restore evidence, and verify separation with no production credentials. No production migrations or deploy authorized by CI alone. Historical Development HQ notes recommended rotating a database credential after a screenshot exposure; rotation and backup/restore are still unverified. Never expose or paste secrets. |

## Release workflow
1. Keep PR #2 and #15 draft; reconcile independently with production baseline.
2. Run deterministic regression and dependency checks on each PR; distinguish
   a prior passing run from the current head.
3. Use isolated data and test credentials; do not issue live payment requests.
4. Verify device-dependent functionality on real hardware and collect evidence.
5. Verify rollback and a recoverable backup before production changes.
6. Record exact commit, test runs, deployment ID, health and post-deploy probes.
7. Never activate unapproved fees, paid plans, services or hardware.

## Historical requirements recovered
The December 2026 Development HQ and Implementation Playbook also call for venue-owner roles, anonymous engagement metrics, real-gig pilot tests and repeat venue sessions, low-cost support and phased expansion. Earlier proposed paid requests, fee splits and subscription rates are NOT approved here; the current master directive supersedes them. Preserve free song requests and do not enable monetization, referrals, sponsorships or platform fees without explicit approval.
