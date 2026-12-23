# REQUESTDROP closed-test upload handoff

This is an upload-preparation workflow only; no purchase, public release, production deployment, store upload, signing credential creation or production payment operation is authorized. Keep the integration PR unmerged. The present release runner is intentionally limited to closed-test artifacts.

## 1. Owner prerequisites
- Confirm Apple Developer and Google Play Console enrollment and the legal publisher name. Keep passwords, 2FA, signing keys, passwords, API tokens and provisioning material outside chat and GitHub. Configure the approved support email securely, not in this public repo.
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
Android: securely export REQUESTDROP_ANDROID_KEYSTORE, REQUESTDROP_ANDROID_KEY_ALIAS, REQUESTDROP_ANDROID_STOREPASS, REQUESTDROP_ANDROID_KEYPASS, REQUESTDROP_BUNDLETOOL_JAR and (only for push) REQUESTDROP_GOOGLE_SERVICES_FILE. Use password environment injection from the owner's secret manager, never shell history. iOS: securely install the exact matching distribution key and App Store provisioning profile in the owner Keychain/Xcode. No automatic provisioning updates.
```sh
node release/build-store.cjs --build android /private/release-manifest.json /private/rd-android-output
node release/build-store.cjs --build ios /private/release-manifest.json /private/rd-ios-output
```
Build software dependencies require an available network/toolchain. The runner checks HTTPS readiness against the exact reviewed source, builds in a clean git archive, performs local artifact signing/export and checks resulting identifier, version/build and certificate. It outputs the AAB or IPA plus SHA-256 verification JSON; it never submits to a store. Full signed export commands, especially Xcode manual signing, remain unverified until run with owner-controlled credentials. Do not interpret a passed dry-run as a real artifact.

## 3. Beta upload after signed export and owner approval
- Google Play Console: create closed testing release, upload the verified AAB, complete app content and privacy disclosures and add opted-in tester list. For applicable personal accounts, retain 12 testers opted in for at least 14 consecutive days and apply for production access when eligible. See https://support.google.com/googleplay/android-developer/answer/14151465.
- App Store Connect: create app record, upload verified IPA with Transporter or Xcode, distribute via TestFlight (external beta review as applicable). Do not submit public release. See https://developer.apple.com/testflight/.
- Use TESTER-QUICKSTART.md; actual screenshots, access details, retention, data-safety answers, privacy URL, age rating and moderation review owner must be checked against shipped features. See STORE-DISCLOSURES.md.
- Promotion to a signed production candidate is deliberately separate: verify real devices, separate Stripe sandbox, APNs/FCM and recovery, support moderation/deletion, production flags and owner approval. Do not upload a beta pointing to the synthetic environment as a public production release.
