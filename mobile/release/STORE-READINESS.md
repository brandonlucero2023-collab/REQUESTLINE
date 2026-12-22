# REQUESTDROP — iOS and Android release candidate preparation
Date: 2026-12-22 (Pacific)
Status: **NOT approved for submission.** Development PR #15 only. Production Render tracks main automatically. Do not merge, publish, provision paid infrastructure, trigger EAS cloud builds, register paid accounts, or process live money without founder approval.

## Candidate identity and listings (draft; verify before publishing)
- Public name: REQUESTDROP
- Proposed iOS bundle ID / Android package: us.requestdrop.app (already present in app.config.js; ownership not verified)
- Proposed initial version: 0.1.0; build/version sequence must be reconciled with the store accounts before distribution.
- Proposed subtitle (iOS): Scan. Request. Connect.
- Proposed Google Play short description: Scan DJ QR codes, request songs and celebrate your night.
- Proposed category: Music / Music & Audio; confirm appropriate storefront category and ratings.
- Marketing URL: https://requestdrop.us (public site; not proof that native API is deployed).
- Proposed deletion URL: https://requestdrop.us/account-deletion (development implementation only; NOT live; verify after approved launch).
- Support URL and contact, legal entity, privacy notice and terms: founder must confirm actual published destinations. Do not enter placeholders into store consoles.
- Full description draft (only publish after these exact features pass device/staging acceptance):
  
  Make the night yours with REQUESTDROP. Scan a participating DJ's QR code, discover DJs and venues, send song requests and birthday shout-outs, and follow updates to your request. DJs can manage requests, set availability and share their digital business cards from one dashboard. Requests depend on the DJ's availability and do not guarantee playback.
  
  Do not advertise Tap to Pay, paid digital features, guaranteed songs, live notification delivery, or payment methods until certified and available. Update description to the actually shipped feature set.

## iOS release packet
- Verify Apple Developer membership and Team ID; register the bundle identifier only with permission; confirm app ownership/name in App Store Connect.
- Configure APNs, associated domains and signing entitlements with owner-managed credentials; confirm privacy manifest and required-reason APIs based on actual signed binary.
- Use a compatible Xcode/iOS SDK, create an archive, validate and sign distribution IPA, then run TestFlight review and physical phone/tablet verification. No current signed file.
- Capture real installed build screenshots (required sizes based on the current App Store Connect upload screen), validate app icon, permissions, access, accessibility and age rating.
- Complete App Privacy answers, export compliance, content rights, availability, review notes and a synthetic test login. Never use a live account or customer data.
- Verify deletion completion, user-generated-content moderation/report/block, and applicable payments rules. Provide review notes explaining QR, DJ and guest flow, account deletion, and optional payment model only if it has been approved.
- Set manual release; never submit or release without recorded approval.

## Android release packet
- Verify Play Console account type, developer identity and package ownership. Check account-specific closed testing and production access requirements in console.
- Verify app signing ownership, upload key and current target SDK requirements. Build signed Android App Bundle (AAB); use internal testing first, then any required closed testing. No current signed file.
- Configure FCM push and Digital Asset Links using actual signing certificate fingerprint. Test scanner, Android back navigation, notification permissions, process restart and tablet layout.
- Complete Data Safety and deletion questions, external deletion URL, privacy policy, contact information, ads declaration, content rating, target audience, permissions and app access/review credentials.
- Capture real screenshots and feature graphic based on reviewed product; do not use marketing mockups as device screenshots.
- Keep managed publishing/manual release and do not submit without recorded founder approval.

## Privacy and deletion (NOT finished)
Development intake: native authenticated request and a web entry point for DJs/business accounts. Reauthentication and explicit confirmation are required; duplicate submissions return the same reference. Request intake stays disabled unless REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED=true. The synthetic staging script enables it; it is NOT a production rollout.

The intake is intentionally not a destructive deletion endpoint. A real fulfillment process is required before enabling it outside synthetic staging:
1. Assign an accountable privacy operator and documented lawful turnaround and retention policy, including confirmation of completion. Never ask users to call or email to initiate deletion.
2. Review private queue using normal admin authorization; no PII or password is included in the receipt. Do not share ADMIN_KEY or the queue.
3. Inventory all account-linked records: profile and image, aliases, web/device credentials, recovery channels, bridge keys, requests and replies, bookings, venue roster/sets and schedules, QR counts, web push subscriptions, native push targets/outbox, business cards, provider data and retained financial ledger. Integrate Table Connect and web-hardening schemas before finalizing.
4. Build and test an owner-scoped, auditable, idempotent fulfillment mechanism with backup/restore, payment reconciliation, provider-side cleanup, session revocation, user confirmation, and legally required retention explicitly disclosed; prevent stale queued work and account recreation from targeting a new owner.
5. Verify requested deletion actually removes all non-retained data and public content and that completion is communicated. Do not claim compliance or enable production intake merely because the request is accepted.

Sources reviewed:
- Apple account deletion: https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/
- Google account deletion: https://support.google.com/googleplay/android-developer/answer/13327111
- Apple review: https://developer.apple.com/app-store/review/guidelines/
- Google user data: https://support.google.com/googleplay/android-developer/answer/10144311
- Expo SDK: https://docs.expo.dev/versions/v56.0.0/

## Dependency gate
The current mobile lockfile resolves Expo 56.0.24, glob 13.0.7, minimatch 10.2.6, plist 3.1.1 and zod 3.25.76. Local npm audit reports 16 findings (13 high, 3 moderate) through Expo build/CLI dependencies. Fixed versions are outside the current declared dependency ranges; do not force-downgrade Expo or assume untested major overrides are safe. npm audit --audit-level=moderate must pass against the chosen, compatible release toolchain (or a documented, reviewed exception before release), in addition to bundle export and native build verification. The advisory count is not a count of independent exploited defects.

## Launch acceptance (all still required)
- [x] Integrate PR #18 and #2 into an isolated candidate branch; resolve conflicts and pass local combined regression (76 tests).
- [ ] Verify new integrated remote CI including real TLS PostgreSQL, browser and native bundle tests.
- [ ] Isolated HTTPS staging, no shared production secrets, backup and restore drill.
- [ ] Remaining native feature parity, moderation, signup/recovery, deletion completion, crash handling and accessibility.
- [ ] Safe mobile dependency remediation and review.
- [ ] Physical-device tests for both platforms: login, requests, repeated replies, deeplinks, camera, notification delivery, Serato heartbeat, QR and accessibility.
- [ ] Sandbox payment certification, policy review, verified tips recipient and retries; keep contactless payment hidden until separately certified.
- [ ] Production data migration and rollback strategy; founder approves any production changes.
- [ ] Review and sign the actual binaries with owned credentials; store metadata and policy disclosures validated against those binaries.
- [ ] Founder approves submission, costs and eventual production release.

No EAS cloud job, signing credential, Apple/Google registration, real payment or production deployment is performed by these instructions.
