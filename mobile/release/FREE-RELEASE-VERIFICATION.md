# Free release verification and signing gates
Date: 2026-12-22. No paid membership, EAS cloud build, paid runner, uploaded QA artifact, live money or production deployment authorized.

## Evidence and boundaries
- Synthetic signed webhook HTTP tests with independent ephemeral secrets exercise wrong signature/mode/currency/status, connected-account/link ownership, ambiguous mapping, async paid and unpaid/failed, manual tips separate from verified gross checkout, duplicate after restart, cross-DJ request attribution, legacy and connected recipients. No actual Stripe API calls or test-mode payments: only live connector visible, founder chose simulated verification.
- Same isolated HTTP fixture intercepts all outbound provider transport; verifies both DJ and guest event/receipt flow, event dedup, scoped notifications, scrubbed private message contents, invalid-token cleanup, logout, restart. Real APNs/FCM credentials and devices are not verified. Provider receipt acceptance is not proof of on-device display.
- Privacy text route is staged behind REQUESTDROP_PRIVACY_ENABLED, valid REQUESTDROP_PRIVACY_CONTACT_EMAIL, REQUESTDROP_PRIVACY_PUBLISHER and effective date, plus deletion enablement. Configure the owner-approved contact out of version control. Use a reviewed retention/backup schedule, real support workflow and tested provider cleanup target before enabling. The proposed policy is not published or legally approved.
- Native compile QA uses standard public GitHub-hosted runners (only if repository remains public), no secrets, no artifact uploads. QA identifiers end in .qa and are read-only. Android uses a disposable debug certificate (not a release upload key); iOS simulator uses no signing. This is technical compilation evidence, not a signed distributable store release or physical-device verification.

## Distribution preparation
1. Confirm actual Apple Developer and Google Play Console memberships, legal publisher and ownership of package/bundle. Do not purchase or enroll until founder gives spending approval. Owner must control signing/2FA.
2. Verify staging origin separate from production; Expo project ID and owner-managed APNs/FCM credentials. Verify production flags only after approval and never embed private API keys. Use EAS or native signing only after checking cost and owner permissions.
3. iOS distribution: owned Apple Team ID, distribution certificate + provisioning profile for us.requestdrop.app, correctly configured APNs entitlement, real Xcode archive/validated IPA, physical iPhone/TestFlight. No signing identity available here.
4. Google Play: owned app registration, Play App Signing and securely backed-up upload key, FCM settings, verify signed AAB with jarsigner/bundletool and actual device/internal track. Do not create a dummy release key to impersonate production ownership. Existing QA build uses a different package and disposable key.
5. Keep no-publish/manual release. Verify privacy worksheet, app access review account, age/content disclosures, SDK manifests, moderation and payment policy. Check actual artifact's config for correct API origin and intended functionality (EAS defaults to read-only deliberately). Finish isolated staging, test payout/wallets in separate Stripe sandbox, and test device notification foreground/background/cold start.
6. Store assets/screenshots and review information must reflect the actual installed release. See STORE-DISCLOSURES.md and STORE-READINESS.md.

No actual store account, test provider credential or signing secret should be pasted into chat or committed to GitHub.
