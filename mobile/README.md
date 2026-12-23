# REQUESTDROP native application
**Development branch; NOT release-approved.** Native React Native/Expo SDK 58, not a WebView. The existing website remains authoritative. The app consumes REQUESTDROP's existing API and the additive feature-gated native DJ sessions. The logo and icon are copied/derived from the website's current brand assets. Build configuration deliberately defaults to read-only; do not publish it.

## Local development
- Node 24; install root and mobile packages using npm ci.
- In mobile, copy .env.example to .env.local and supply the HTTPS origin of an isolated staging instance. Enable EXPO_PUBLIC_MOBILE_WRITE_ENABLED only on a verified staging build. The server must set REQUESTDROP_MOBILE_ENABLED=true in staging for DJ sign-in.
- For isolated local/staging hosting, start the root script with REQUESTDROP_STAGING=true and a unique REQUESTDROP_STAGING_PASSWORD supplied securely. It seeds staging-dj@example.test in an ephemeral local file and never passes production DB/payment/SMS/email credentials to the server process. The staging HTTPS host must be separately provisioned; Render free hours are shared with production, so do not allocate additional hosting without checking quota. Without an origin override, the app uses https://requestdrop.us for public read operations only. No production writes are performed automatically.
- npm start from mobile; use an Android emulator/iOS simulator or compatible physical device. npm run check validates the SDK dependency matrix and exports both platform JS bundles; it does not produce a signed IPA/AAB.
- Expo prebuild generates native projects; Android Studio/SDK 36+ and a Mac with Xcode 26.4+ are required to compile the actual iOS/Android binaries locally. Use EAS profiles only after project ownership and any cost are confirmed.
- Do not directly install a development or signing profile into production. Do not set the write flag in EAS production until launch acceptance, code review and database backup.

### Public deep links
- Website QR scanning accepts HTTPS DJ, venue, and business card routes on requestdrop.us, www.requestdrop.us, and the existing redirected requestline-ylof.onrender.com hostname. DJ `set` identifiers are preserved when included in a supported DJ link; the backend remains responsible for validating the set and DJ relationship.
- Native OS deep links also recognize `requestdrop://dj/<handle>`, `requestdrop://venue/<venue-id>`, and `requestdrop://business/<handle>`. The DJ form accepts an optional `?set=<venue-set-id>`. Custom-scheme URLs are not accepted as camera-scanned QR codes. These routes must remain public; private receipts, authentication, payment, or administration links are not accepted by this parser.
- Parser and route parameter tests run without a native device. Verify installed-app cold/warm starts, camera scan behavior, and HTTPS domain association on physical signed builds before release.

## Included implementation
- Native stack navigation; exact existing logo, dark violet styling; Expo Camera QR scan with trusted-domain/path checks; haptics and OS sharing.
- DJ and venue discovery; venue rosters, current/upcoming sets, native link to directions; read-only business directory and cards.
- Public DJ profiles, status, recently reported Serato tracks, song/birthday submission and receipt status/emoji replies. Open screens refresh via the existing REST API; this is polling. Native push infrastructure is additionally gated by staging config, Expo project ID, APNs and FCM credentials; remote delivery is not yet device-verified.
- Existing DJ email/password sign-in over HTTPS with independent hashed, expiring mobile device sessions, secure device keychain/keystore; no web token rotation. Password changes invalidate mobile sessions; mobile logout only revokes that session.
- DJ queue moderation, preset replies, status control, owner-scoped card updates and verified versus manually entered tip history. The app never marks an unverified transfer as paid.
- Request submissions carry a random idempotency key, and identical retries on the same form return the original receipt. HTTP calls time out after 15 seconds. Already-requested notices match normalized title and artist in the recent active DJ queue. Guest receipts remain distinct, and matching native DJ queue entries can be grouped. Username claims check both DJ and business card names; existing conflicts are preserved for owner-led resolution. Intentional repeated replies get distinct event IDs, while identical network retries do not duplicate replies. No payment initiation, account creation, or subscription fulfillment is advertised as working. Account erasure is implemented in the integrated draft and still gated for production.

## Launch checklist (blocking)
- Secure, separate staging database and synthetic data; production backup + restore drill; no staging connections to production payment, SMS or user data. Current Render service is free, production auto-deploys main; do not point it to this branch.
- Multi-session business accounts, signup/recovery, account deletion including associated data and necessary financial retention; report/block/moderation for user-generated requests and bios; server-side spam and abuse controls. Complete role-specific mobile parity.
- Payment policy review for each storefront: optional DJ tips must not buy digital features/queue position, and 100% should go to recipient if relying on person-to-person gift exception. Do not enable external links or tip checkout until review. Digital DJ Pro and Event Pass features need the applicable StoreKit/Play Billing entitlement flows or an applicable reviewed exception. Never mark Zelle/Venmo/Cash App as verified without provider confirmation. Use sandbox-only payment credentials; existing server uses live Connect settings, so isolate before enabling.
- Configure Expo project ID and APNs/FCM; stage server REQUESTDROP_NATIVE_PUSH_ENABLED and REQUESTDROP_EXPO_ACCESS_TOKEN (server-only). Native notification token opt-in, persisted event outbox, ticket/receipt tracking and request-specific notification navigation are implemented. Test every event on physical iOS/Android devices, reconcile account-wide preferences, and finish booking/venue alerts. Existing web push subscriptions remain separate. Provider acceptance is never a guarantee of device delivery.
- Finish request inbox/history, full text messaging server moderation and preferences, owner photo upload, native QR sharing/downloading, contact saving, business owner editing, location permissions, venue roster registration/scheduling, kiosk provisioning and business management, now-playing connection heartbeat.
- Add crash monitoring, durable request idempotency across app termination, session reauthentication UX, security review, accessibility and load/cross-device synchronization testing. Production single JSON state row and per-process serialization are not suitable for horizontal scaling without redesign.
- Verify bundle/package identifiers with the owner and existing registrations. Associated domains and Digital Asset Links require signed app identifiers/fingerprints; existing web password association is not native app linkage.
- App icon and splash configured; store screenshots must be captured from actual installed builds. Create reviewed privacy policy, terms, support URL, data safety labels, required reasons and permission disclosures, age rating & review account.
- Signing: Apple Developer team and APNs keys, Google Play Console and FCM, app signing key managed securely, TestFlight/internal testing, AAB, distribution agreements. Confirm costs before account purchases or service creation.
- Release gates: full parity matrix; staging E2E, live-like sandbox payment integration, notification delivery, camera, sign in/out, interruptions, access control, privacy, physical phones/tablets. Distribute only after checks pass.

## Sources reviewed (2026-12-21)
- https://developer.apple.com/app-store/review/guidelines/
- https://developer.apple.com/support/upcoming-requirements/
- https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/
- https://support.google.com/googleplay/android-developer/answer/10281818
- https://support.google.com/googleplay/android-developer/answer/11926878
- https://support.google.com/googleplay/android-developer/answer/13327111
- https://docs.expo.dev/versions/latest/

## 2026-12-22 continuation
See [STORE-READINESS.md](release/STORE-READINESS.md) for development-only iOS and Android release preparation, listing drafts, security gate and remaining completion steps. Owner-confirmed deletion fulfillment and private status receipts are implemented behind REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED. Payment-provider cleanup is independently gated; operator, retention, staging and device verification remain required. Native PATCH /api/me cannot change payout/payment links. Keep the draft PR; do not merge or enable live configuration. Run npm run release:security from mobile before release.

### Native DJ registration and recovery
- The registration screen is exposed only if the server enables `REQUESTDROP_NATIVE_SIGNUP_ENABLED=true` alongside native access and an email recovery provider. Verified email is mandatory; use the existing Brevo/Resend sender configuration only in approved isolated staging. No new provider or paid service is required by the code. The automated HTTP fixture intercepts email locally. The zero-provider staging launcher deliberately leaves registration disabled.
- Native login offers email password recovery when the server advertises a configured email channel. DJs can verify/update email through Dashboard → Recovery email. Existing web and native accounts use the same identity/password; no separate app-only user database. Code challenges and rate limits are per-process. Registration remains off for production until consent/moderation, provider quota and operational readiness are approved.

### Community safety (gated draft)
See `release/MODERATION-RUNBOOK.md`. `REQUESTDROP_MODERATION_ENABLED=true` requires valid privacy/deletion config. Native and web show versioned terms, report/block controls; the operator reviews reports with the existing admin key and can hide/restore content. Anonymous guest blocking is device scoped; do not advertise person-wide bans. Keep production flags disabled until policy/operational and device verification.
