# REQUESTDROP Apple-first / parallel Android upload handoff

This is an upload-preparation workflow only; no purchase, public release, production deployment, store upload, signing credential creation or production payment operation is authorized. Keep the integration PR unmerged. Apple-first sequencing: continue Android QA without holding iOS for Google’s closed-test window. By default the local release runner exports closed-test artifacts only. A separate, explicitly approved **Apple production-artifact-only** manifest and already-approved production readiness endpoint can unlock a local iOS store candidate; the tool still never deploys or uploads. Android public-build mode remains separately gated.

## 1. Owner prerequisites
- Confirm Apple Developer and Google Play Console enrollment and the legal publisher name. On an individual Apple account the legal personal name appears as seller (REQUESTDROP remains the app name); enrollment is an owner identity/fee decision, not a development dependency until signing. Do not pay until authorized. Keep passwords, 2FA, signing keys, passwords, API tokens and provisioning material outside chat and GitHub. Configure the approved support email securely, not in this public repo.
- Reserve the app records for `us.requestdrop.app`; retain Android Play App Signing and owner upload certificate, Apple Distribution certificate/private key and App Store provisioning profile. Use an owner-controlled Mac with compatible Xcode for iOS, Android SDK/JDK and official bundletool for Android. Verify current platform SDK targets.
- Provide a dedicated isolated HTTPS staging host, with private persistent disk if already available at no incremental cost and no production DB/provider env. No staging service has been provisioned. Start the reviewed checkout using `node scripts/start-mobile-staging.cjs` with `REQUESTDROP_STAGING=true`, a unique `REQUESTDROP_STAGING_PASSWORD`, `REQUESTDROP_STAGING_ORIGIN`, `REQUESTDROP_STAGING_REVISION` (exact git SHA), optional newly created `REQUESTDROP_STAGING_DIR` outside the checkout (0700, single process), and optionally dedicated `REQUESTDROP_STAGING_ADMIN_KEY`. Keep access private to the test cohort where feasible without blocking device API calls. If a disk is not available without additional cost, do not purchase one. Ephemeral staging does not preserve cohort data. Never use a production data directory.
- Closed test defaults to no real provider delivery, no live payment links, no email/SMS and no production DB. The staging privacy/support route uses a synthetic contact; replace with actual approved and monitored beta support workflow before inviting outside testers. Expo project and APNs/FCM credentials must be dedicated to the beta and approved separately before real push testing. Record sandbox/payment and recovery results independently.

## 2. Local signed export
Copy RELEASE-MANIFEST.example.json **outside** the checkout; replace placeholders with the isolated origin, reviewed commit, new version/build number, explicit approval phrase, and owner-confirmed certificate fingerprints. Optional Expo project UUID is only for a configured test push environment. A manifest contains no secrets. Plan first:
```sh
cd mobile
node release/build-store.cjs --plan android /private/release-manifest.json
node release/build-store.cjs --plan ios /private/release-manifest.json
```
Android: securely export REQUESTDROP_ANDROID_KEYSTORE, REQUESTDROP_ANDROID_KEY_ALIAS, REQUESTDROP_ANDROID_STOREPASS, REQUESTDROP_ANDROID_KEYPASS, REQUESTDROP_BUNDLETOOL_JAR and (only for push) REQUESTDROP_GOOGLE_SERVICES_FILE. Use password environment injection from the owner's secret manager, never shell history. iOS: securely install the exact matching Apple Distribution certificate/private key and explicit App Store provisioning profile in the owner Keychain/Xcode. The profile needs the explicit bundle ID and production APNs entitlement, no development/ad-hoc devices, and must authorize the selected certificate. Set `REQUESTDROP_IOS_PROVISIONING_PROFILE` to the exact installed profile file, outside Git. Choose the profile name or UUID in the manifest; the build resolves and verifies the UUID. No automatic provisioning updates.
```sh
node release/build-store.cjs --build ios /private/release-manifest.json /private/rd-ios-output
node release/build-store.cjs --build android /private/release-manifest.json /private/rd-android-output
```
For a local Apple credential/toolchain check **without compiling, contacting the backend, deploying or uploading** on the owner Mac:
```sh
cd mobile
npm ci --no-audit --no-fund
node release/build-store.cjs --preflight ios /private/release-manifest.json
```
The preflight uses the exact clean reviewed revision. It checks Xcode 26/iOS 26 SDK or later (recheck Apple's current upload requirements at export), the matching local distribution private key and certificate, exact installed profile, explicit team and bundle ID, expiry, certificate SHA-1 authorization and production APNs entitlement. These checks do not authenticate App Store Connect account ownership or guarantee provider delivery.

Build software dependencies require an available network/toolchain. The runner checks HTTPS readiness against the exact reviewed source, builds in a clean git archive, performs local artifact signing/export and checks resulting identifier, version/build and certificate. It outputs the AAB or IPA plus SHA-256 verification JSON; it never submits to a store. The iOS build applies manual signing to the app Release target only, not CocoaPods framework targets. It verifies the signed bundle and embedded provisioning profile, application and team entitlements, release (not debug) entitlements, APNs environment, and extracts the signing certificate fingerprint. The verification JSON also inventories actual archive privacy manifests; their required-reason and data type declarations still require human review. Full signed export commands, especially Xcode manual signing, remain unverified until run with owner-controlled credentials. Do not interpret a passed dry-run as a real artifact.

## 3. Beta upload after signed export and owner approval
- Google Play Console: create closed testing release, upload the verified AAB, complete app content and privacy disclosures and add opted-in tester list. For applicable personal accounts, retain 12 testers opted in for at least 14 consecutive days and apply for production access when eligible. See https://support.google.com/googleplay/android-developer/answer/14151465.
- App Store Connect: create app record, upload verified IPA with Transporter or Xcode, distribute via TestFlight (external beta review as applicable). Do not submit public release. See https://developer.apple.com/testflight/.
- Use TESTER-QUICKSTART.md; actual screenshots, access details, retention, data-safety answers, privacy URL, age rating and moderation review owner must be checked against shipped features. See STORE-DISCLOSURES.md.
- Promotion to a signed production candidate is deliberately separate: verify real devices, separate Stripe sandbox, APNs/FCM and recovery, support moderation/deletion, production flags and owner approval. Do not upload a beta pointing to the synthetic environment as a public production release.

## 4. Apple-first public submission gate (only after owner authorization)

Closed testing via TestFlight is optional under Apple policy. A beta can still be used for owner physical-device testing. Do not submit the isolated closed-test IPA for production because it intentionally points at synthetic data and has restricted provider capabilities.

Before Apple public submission, confirm all of the following:
- Apple Developer membership, legal seller, team, bundle identifier and App Store Connect app record; active distribution private key/certificate and App Store provisioning profile.
- Staging and owner-device acceptance, signup/recovery email delivery, real APNs device reception/navigation, account deletion/provider cleanup, moderation workflow, optional tipping policy with payment/provider sandbox evidence, privacy and support pages, and store metadata/screenshots.
- Recorded owner approval for a production backend rollout and release-ready exact reviewed Git revision. No rollout is performed by this script. The production `/api/mobile/release-readiness` must report the matching revision, writable approved production environment, deletion, safety, signup, push and privacy as ready. Obtain separate authorization for local production artifact generation.
- For **iOS local export only**, copy the manifest outside the repo with `channel: "production"`, `approval: "BUILD APPLE PRODUCTION ARTIFACT ONLY"`, `origin: "https://requestdrop.us"`, exact reviewed revision, a new version/build number and the owner-controlled production notification project UUID. The same `--plan ios`, `--preflight ios`, `--build ios` commands apply. This approval string does not grant deployment, upload or release authorization.
- Owner explicitly authorizes store upload. After compiling and verifying the actual IPA, use Apple Transporter/Xcode with the authorized account to upload; verify processing and required review metadata. Review includes the actual privacy labels, export compliance, content rights, age rating, working support/privacy links, authentic screenshots, and reviewer instructions/dedicated synthetic demonstration access that does not expose live customers or admin credentials.
- Owner explicitly authorizes review submission. Select manual release, complete App Review, and release only after owner acceptance. iOS review does not satisfy Android production-access requirements; Android closed testing continues separately.

Apple official references (checked Dec 22, 2026):
- Enrollment and individual seller details: https://developer.apple.com/help/account/membership/program-enrollment/
- Upload/toolchain: https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds
- TestFlight: https://developer.apple.com/help/glossary/testflight-beta-testing/
- App Store review: https://developer.apple.com/app-store/review/guidelines/
