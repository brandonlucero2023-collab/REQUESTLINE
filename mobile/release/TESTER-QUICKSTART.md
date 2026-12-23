# REQUESTDROP beta — tester handoff

**Not a public release.** Recruit at least 12 people with Android phones and a few people with iPhones. If the new personal Google Play account is subject to Google's closed testing gate, keep at least 12 opted in for 14 consecutive days; add backup testers. Use TestFlight for iPhone after the owner enrolls and signs an IPA. Do not promise an invitation date or share any link until the owner has an actual beta build.

## Invite text (send only once the invitation links exist)

I'm getting REQUESTDROP ready for the App Store and Google Play. I'm looking for beta testers to try the DJ request, QR scanner, song queue, birthday shout-outs and two-way replies on real phones. It's free. Please use fake names and test songs, don't send real tips, and let me know if anything breaks. Android testers: please stay enrolled for 14 days. Send me your phone type and the email you use for your app store invitation privately.

## Test run
1. Install through the approved closed Play track or TestFlight; confirm the app says REQUESTDROP Beta and the closed-test banner appears.
2. Scan the isolated staging DJ QR, search for staging-dj, send a synthetic song and birthday request, then repeat the same song. Verify duplicate feedback and queue status.
3. Designated DJ tester signs in to a synthetic DJ account. Accept, decline, send a reply, receive a guest reply, open the appropriate conversation; verify online/offline controls and reconnection.
4. Test with permission declined and then granted (camera and notifications); background, reopen, switch between Wi-Fi and mobile data, restart device, rotate if supported. Do not treat simulated provider delivery as real delivery.
5. Report/block a synthetic abusive request; verify messaging is restricted and review queue receives it. Use a disposable synthetic account for deletion/recovery checks.
6. Payments: no real cards, wallets, Zelle, tips or external payment links. Separate authorized Stripe sandbox only when configured.
7. Record device model, OS version, build number, exact steps, expected and observed results, date/time and a redacted screenshot. Share privately with the founder. No real customer information, screenshots of private messages, or account passwords.

The existing isolated staging launcher supports a synthetic DJ and guest flows. Native signup/recovery delivery and provider push are intentionally disabled until owner-approved separate test provider credentials are configured; mark those tests blocked, not passed. Do not delete the only shared synthetic DJ account.
