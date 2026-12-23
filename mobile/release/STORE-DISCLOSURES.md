# REQUESTDROP — two-store submission worksheet (draft)
**Not submitted or approved for production.** Publisher brand: REQUESTDROP. Founder confirmed a monitored Gmail support inbox in chat; configure the actual address through server secrets/config (not in this public repository). Confirm the legal publisher in both stores; if a new REQUESTDROP inbox is created, verify it receives and responds before switching. Privacy policy: proposed https://requestdrop.us/privacy-policy; deletion: https://requestdrop.us/account-deletion. Both must be tested publicly after approved production rollout, not before. Do not claim these URLs are live.

## Apple App Privacy / Google Play Data Safety working inventory
These are proposed data-type mappings, not submitted declarations. Answers must reflect the *signed release*, actual third-party SDKs/provider contracts, countries, enabled features, and store definitions of collected/shared. The native build currently uses Expo camera/crypto/secure storage/notifications, React Navigation and first-party HTTPS APIs; the web service also has integrations not present directly in the native binary.

| Data present or processed | Apple proposed data type | Google proposed data type | Purpose, linkage and choices |
|---|---|---|---|
| DJ sign-in email, name, public business/contact details | Contact Info: Name, Email Address, Phone Number when provided, Other Contact Info | Personal info: Name, Email address, Phone number, Other info | Account management, app functionality, optional public profile; linked to account. Do not claim private sign-in email is public. |
| Account/request IDs, session tokens, notification device registration tokens | Identifiers: User ID, Device ID | Personal info: User IDs; Device or other IDs | Auth/session integrity, request routing, notifications; linked to account or private guest receipt. Not advertising identifiers. |
| Guest name, birthday name, song/artist, notes, replies, public bio | User Content: Other User Content; emails/text messages only if matching store definition of in-app messaging | App activity: Other user-generated content; Messages: Other in-app messages | Guest submits voluntarily; sent to selected DJ, replies linked to receipt, no guaranteed song play. |
| Public profile/photo and business card content | User Content: Photos or Videos, Other User Content | Photos and videos: Photos; Other user-generated content | Optional profile photo and text, may be public; web uploads available, native reads photos. Confirm native photo editing before reporting upload. |
| Request and QR counts, venue/session associations, event activity | Usage Data: Product Interaction | App activity: App interactions | App functionality, operational analytics; account/receipt association when present. |
| Confirmed tip identifier, value/date, manual tip value/method | Purchases: Purchase History; Other Financial Info if required | Financial info: Purchase history, Other financial info | Recipient ledger, reconciliation; no full card details or bank credentials collected by app. App shows gross confirmed checkout, not net payout. Optional manual entries unverified. |
| Service technical log / IP / session and security metadata | Diagnostics: Other Diagnostic Data, Identifiers as applicable | App info & performance: Diagnostics; Device or other IDs as applicable | Security and service troubleshooting; review Render/database/operator logs before final labels, don't assume not collected. |
| Camera QR scanner | No image collection by scanner | No photos/videos collection from scanning | On-device scan, only parsed request/venue link used. Camera permission; no audio recording. |
| Venue search/directions | Location only if actual app collects device location; native does not request it | Location only if native release actually collects it | Native uses venue directory and maps link. Website can optionally use location and query mapping providers; privacy notice covers web. |

- Tracking: provisional **No** — no ad or cross-app tracking integrations found in current native dependency manifest. Recheck signed binary and any added SDKs.
- Android encrypted transport: **Yes for first-party HTTPS API**; inspect all native third-party links and final network configuration before declaring all user data encrypted in transit.
- Data safety collected/shared: collect the applicable fields above. Evaluate service-provider exceptions and user-initiated disclosures against current Play definitions; do not falsely assert “no sharing.” Verify logs, SDK manifests and provider agreements. Mark optional where user elects not to provide; essential login fields required for logged-in accounts. Guest browsing doesn't require an account.
- Data deletion: implemented in draft; external URL and native UI must work on released server. Financial/backup retention schedule and provider cleanup timing require approved operational policy. Native guest receipts are not user accounts; support handles guest data requests.
- Privacy manifest: inspect merged app and SDK manifests in Xcode archive, required-reason categories and reasons against actual API usage; do not invent app-level reasons. Apple privacy label ≠ privacy manifest.
- Ads: no ads SDK in current native app; verify actual release. Age rating: answer questionnaire honestly for nightlife/venue discovery and user content. Not a children's app; do not claim formal age rating before console questionnaire. Draft community rules/terms, content screening, in-app reporting and device-scoped blocking, operator moderation and support are implemented behind the moderation/privacy/deletion flags. Guest-device random identifier hashes, report reasons, linked content, decisions and blocks are collected for prevention of abuse and service safety. Add these IDs and user content to applicable data disclosures; no tracking use. Verify operational staffing, legal retention, stronger image/context review, real-device controls and actual policy publication before unrestricted UGC release.
- Payments: do not enable native checkout or promote paid digital subscriptions. Optional tips must not purchase digital queue priority/content and any gift exception requires review of 100% recipient condition and fees. Tap to Pay, DJ Pro and Event Pass must remain excluded from listing until independently certified.
- Export compliance: uses standard OS/TLS cryptography and Expo crypto for random IDs; complete actual Apple export-compliance questionnaire rather than guessing an exemption.

## Suggested store fields
- Name: REQUESTDROP; package / bundle: us.requestdrop.app (ownership unverified), 0.1.0 draft.
- iOS subtitle: Scan. Request. Connect.
- Android short description: Scan DJ QR codes, request songs and celebrate your night.
- Review notes: guest QR discovery without account, synthetic DJ login created for review only, explain free request/shout-out and reply, account deletion path and monitoring. Never share production admin credentials or real personal data.
- Support URL: proposed privacy/support page above; contact configured by owner. Review actual screenshots captured on signed build: home, scanner, DJ request, private receipt and DJ dashboard. Do not use fictional screens as screenshots.
- Apple manual release; Play managed publishing. Do not submit or release without approval.
- Legal retention/processor obligations reviewed by owner/qualified counsel before publication. This worksheet is not a legal compliance determination.

Official references checked Dec 22, 2026:
- https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy
- https://developer.apple.com/documentation/bundleresources/privacy-manifest-files
- https://developer.apple.com/app-store/review/guidelines/
- https://support.google.com/googleplay/android-developer/answer/10144311
- https://support.google.com/googleplay/android-developer/answer/13327111
- https://support.google.com/googleplay/android-developer/answer/10281818
