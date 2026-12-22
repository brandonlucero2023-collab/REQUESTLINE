# REQUESTDROP native development QA
Date: 2026-12-21 (Pacific). This is evidence for a development branch, not a store-release approval.

## Recorded tests
- Node 24: npm test — 32 tests passed, 0 failed against synthetic test state and the latest merged website code in this branch.
- Native API integration: valid login, bad-password rejection, existing website token remains valid, independent device sign-out, owner-only editing, separate account handles, same-song warning and grouped request linkage, identical retry returns original receipt, distinct request receipts, distinct intentional reply events, duplicate network reply keys are idempotent, request acceptance visible in guest receipt.
- Push module: synthetic Expo transport tests for private target scope, distinct event IDs, dedupe, session revocation and unregistered token cleanup. Real APNs/FCM delivery and receipt timing NOT verified.
- Existing website tests: business card authorization, owner-only photo edit, universal login, venue/scanner UI source contracts, tip attribution and verified/manual distinctions, among others.
- Expo SDK 56 dependency check passed; Android and iOS Hermes/JS bundle exports passed. Android Expo prebuild generated native project. Neither export is an installable signed build. No Mac/Xcode or Android SDK/emulator was available for native binary compilation/device testing.
- Ephemeral staging smoke: booted with a synthetic DJ, successful mobile login/owner lookup, parent supplied a deliberately invalid DB configuration that staging did not inherit. No production database or payment credentials were used.

## Duplicate-handling decisions
- New username claims check both account namespaces, including retired DJ aliases. Existing users/legacy collisions remain untouched; report them only after authorized backup and production-data audit.
- Matched songs normalize case, punctuation, whitespace and diacritics; artist is part of the key. Only active pending/accepted requests to the same DJ in the most recent four hours and compatible venue sets are considered. Four hours is a provisional nightlife-set window; revisit against actual session boundaries.
- The guest sees "This song has already been requested" and can add their own request. Each intentional guest still gets its own receipt, conversation and tip reference. The native DJ queue groups linked matching songs and exposes each guest entry, rather than leaking/sharing private receipts or silently discarding guests.
- Request/reply idempotency keys are server-validated UUIDs, hashed in the state and associated with their own request/recipient. Exact retries do not duplicate rows/messages; intentionally repeated messages with new event keys remain distinct. Reply history has the preexisting 50-event cap; longer-term retry-key durability and load testing are required before release.

## Release gates not passed
- Production database backup/restore and dedup audit; hosted HTTPS staging; role/feature parity, full native signup and business owner flows, account deletion, user-generated-content safety.
- True signed IPA / AAB, actual-device camera, native notifications, wallet checkout sandbox, deep links/universal link association, multi-device/end-to-end interruption tests, privacy review, store screenshots and submissions.
- No external or Stripe payment attempt, app store submission, production deploy, charge or production user edit was performed. Real data/payment scopes remain protected.

## Dependency and remote CI checks
- GitHub Actions run 50961028068 succeeded on the staged mobile change: https://github.com/brandonlucero2023-collab/REQUESTLINE/actions/runs/50961028068
- Backend npm audit initially flagged fflate 0.8.2. Upgraded to 0.8.4 in the development branch; all 32 tests passed again and backend npm audit --omit=dev reported zero advisories. This does not establish overall application security.
- Mobile npm audit reported 16 entries (13 high, 3 moderate), concentrated in the Expo CLI/build-tool dependency chains (glob/minimatch, plist, zod). The proposed automatic forced remediation would downgrade Expo and break the chosen platform/toolchain requirements. Do not force it or release before a compatible remediation and a security review. Test only trusted inputs in the build environment; no release signing credentials have been introduced.

## 2026-12-22 continuation
- Local complete mobile-branch tests: 42 passed, 0 failures or skips, including new deletion intake and native payment field scope assertions. Expo SDK check and both Android/iOS Hermes exports passed. These are unsigned JavaScript bundles only.
- Reproduced 16 dependency audit findings (13 high, 3 moderate); no compatible fix exists within the current declared glob, minimatch, plist and zod ranges. No forced override or SDK downgrade used. Explicit release audit command added. Do not release with unreviewed findings.
- Deletion intake is not deletion fulfillment; no production user deletion was performed. The web form, native flow, pending receipt, owner/password and duplicate guards were tested on synthetic data. Real data cleanup, retention, completion notice, and published URL still need verification.
- Release metadata drafts and per-store signing, privacy, test and submission gates are in [STORE-READINESS.md](release/STORE-READINESS.md).
