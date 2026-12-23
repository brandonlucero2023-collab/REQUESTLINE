# REQUESTDROP — iOS and Android release candidate preparation
Date: 2026-12-22 (Pacific)
Status: **NOT approved for submission.** Integrated draft PR #19 only. Production Render tracks main automatically. Do not merge, publish, provision paid infrastructure, trigger EAS cloud builds, register paid accounts, or process live money without founder approval.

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

## Privacy and deletion (implemented in draft, verification gates remain)
- In-app DJ dashboard > Account deletion: current password, explicit DELETE confirmation, cryptographically random private receipt, immediate removal of ordinary accounts and locally stored session, lookup after sign-out. Web DJ settings and business-card editor link to the external deletion page only when enabled. Public page works without an authenticated web session and supports either account type.
- Server deletes the DJ or business record (including photo, password, recovery, aliases, tokens and bridge key); deletes DJ requests, replies, booking / schedule / venue associations, web/native notification targets/outbox and QR counts. PostgreSQL primary state, QR and web push erasure are one transaction; local storage is an isolated fixture with retryable auxiliary cleanup. A private receipt is retained without username, email or account ID.
- Settlement integrity: retain only confirmed checkout identifiers, amounts, dates and an opaque recipient identifier; discard unverified tips. Managed Stripe links require separate identity-checked provider deactivation. The app account is immediately removed and inaccessible even while payment cleanup is pending; the page distinguishes pending from completed. External merchant accounts and records held by payment providers are not closed by deleting a REQUESTDROP profile. Never refund, transfer or close merchant accounts automatically.
- Pending provider completion is not live-tested. See [DELETION-RUNBOOK.md](DELETION-RUNBOOK.md). Production flags remain disabled. A named privacy operator, approved retention/backup handling, completion target, published privacy notice and isolated staging tests are required before enablement. Actual store review and on-device deletion remain unverified.

Sources reviewed:
- Apple account deletion: https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/
- Google account deletion: https://support.google.com/googleplay/android-developer/answer/13327111
- Apple review: https://developer.apple.com/app-store/review/guidelines/
- Google user data: https://support.google.com/googleplay/android-developer/answer/10144311
- Expo SDK: https://docs.expo.dev/versions/latest/
- Stripe Payment Links update: https://docs.stripe.com/api/payment_links/payment_links/update

## Dependency gate
Expo SDK 58.1.5 / React Native 0.88.2 / React 19.3.0 with official Expo dependency matrix. Scoped overrides only: Expo fingerprint minimatch 11.0.22 and simple-plist plist 5.0.1. Clean dependency installation and local audit returned zero known advisories (previous 16: 13 high, 3 moderate). The scope and major overrides are covered by targeted pattern and plist serialization smoke tests; Expo matrix, Hermes exports and Android generation checks are required in CI. Android QA native compilation and disposable APK signature validation passed on `c2864d6`; iOS simulator was canceled before a verified build, and physical-device checks and distribution signing are still required. Fail all known advisories with npm run release:security, at low threshold. No forced downgrade or blanket audit suppression.

## Launch acceptance (all still required)
- [x] Integrate PR #18 and #2 into an isolated candidate branch; resolve conflicts and pass local combined regression (76 tests).
- [x] Prior integrated candidate `c2864d6` passed remote web, mobile, TLS PostgreSQL and browser checks. Revalidate on each new head.
- [ ] Isolated HTTPS staging, no shared production secrets, backup and restore drill.
- [ ] Remaining native feature parity, moderation, terms acceptance, real email verification/recovery delivery, deletion completion, crash handling and accessibility. Native signup/recovery screens and API are implemented and tested with a simulated email provider.
- [x] Local mobile dependency remediation, audit, toolchain smoke tests and Android/iOS bundle exports. Remote CI and native build/device validation still required.
- [ ] Physical-device tests for both platforms: login, requests, repeated replies, deeplinks, camera, notification delivery, Serato heartbeat, QR and accessibility.
- [ ] Sandbox payment certification, policy review, verified tips recipient and retries; keep contactless payment hidden until separately certified.
- [ ] Production data migration and rollback strategy; founder approves any production changes.
- [ ] Review and sign the actual binaries with owned credentials; store metadata and policy disclosures validated against those binaries.
- [ ] Founder approves submission, costs and eventual production release.

No EAS cloud job, signing credential, Apple/Google registration, real payment or production deployment is performed by these instructions.

## December 22 follow-up
See [STORE-DISCLOSURES.md](STORE-DISCLOSURES.md) for the draft privacy/data safety worksheets and [FREE-RELEASE-VERIFICATION.md](FREE-RELEASE-VERIFICATION.md) for zero-cost simulated payment/push verification and native QA compilation/signing boundaries. The proposed privacy page is independently feature-gated and requires a valid configured publisher, contact, effective date and deletion path. Legal/policy review and actual publication remain gated.

## Native registration and recovery follow-up
- Added email-verified DJ registration (one-time 8-digit code, 10-minute expiry, bounded attempts/resends, no persisted code or plaintext password), persisted unique shared web/mobile account, hashed expiring native session, password reset and verified recovery email settings. DJ and business email/handle conflicts are checked at account creation and email change. A successful password reset invalidates previous sessions.
- Registration requires both `REQUESTDROP_MOBILE_ENABLED=true` and `REQUESTDROP_NATIVE_SIGNUP_ENABLED=true` and a configured recovery email provider; otherwise it is hidden and the API fails closed. The provider is simulated in automated tests; no real messages were sent. Codes and rate limits are per-process (restart invalidates codes). Verify proxy attribution, distributed rate limiting if scaling horizontally, email quotas, monitoring and verified live email in isolated staging before rollout.
- Guest/DJ UGC consent, limited text filtering, report/block and protected operator queue are now implemented in the gated draft. Human moderation staffing, retention/appeal plan, stronger image/multilingual/legacy content review, physical-device verification and policy approval remain launch gates. Do not enable registration or write-enabled builds publicly until these are approved and tested. Existing DJ accounts can verify their recovery email in app when the email provider is configured. No SMS recovery UI added.

## Community safety follow-up
See [MODERATION-RUNBOOK.md](MODERATION-RUNBOOK.md). Draft terms/community rules/support pages and versioned posting consent, device-scoped blocking, persistent reports, authenticated review/hide/restore operations, limited server-side filtering, privacy updates and account-deletion integration are implemented. Browser verification runs in standard public GitHub CI; physical native devices and human operation remain unverified. Apple/Play registration/signing and actual paid services remain gated.
