# REQUESTDROP v2 — runnable multi-DJ MVP

## Run locally
Requires Node.js 18+.

```bash
npm install
npm start
```
Open http://localhost:3000. Create separate DJ profiles, each with a unique handle, public guest link, and QR code. To test on multiple devices, deploy behind HTTPS on a reachable server. `PORT` sets the server port.

## Features
- Persistent DJ accounts with salted password hashes and private bearer tokens
- Automatically generated unique QR links (QR image via third-party `api.qrserver.com`; requires internet)
- Public guest song requests, stored server-side; dashboard refreshes every five seconds
- Request moderation: accept, played, skip
- Optional external HTTPS tip link per DJ (no payment collection, transaction tracking, or integrated checkout)
- Now-playing display with authenticated bridge updates and cross-platform Node companion

## Bridge setup

The signed-in **Now playing → Companion setup** page downloads an account-paired
Serato Remote companion. Unzip it and open the Mac or Windows launcher
before Serato DJ Pro. The Mac launcher can download and verify a portable
Node.js 22 runtime. Windows requires an existing Node.js 22 installation.
The companion listens for local
playhead and channel fader updates. It sends only the selected track title and
artist to REQUESTDROP. The ZIP contains a DJ-specific bridge credential and
must stay private.

On Mac, close the manual bridge window and run
`Enable-REQUESTDROP-Background.command` once. The companion runs under your Mac
account at login. Open Serato after setup. Run
`Disable-REQUESTDROP-Background.command` to stop the agent and remove its login
entry. Background output is in
`~/Library/Application Support/REQUESTLINE/Serato Companion/companion.log`.

### Manual publishing and exporter files

Open **Now playing → Companion setup** from the signed-in DJ dashboard.
Publish a song and artist manually, or choose a live text file in Chrome or Edge.
For automatic sync, configure a Serato-compatible exporter to overwrite the file
with each track and keep the companion tab open. Browser sync accepts UTF-8
text with song title on line 1 and artist on line 2, or a single line formatted
as `Artist - Song title`.

### Command-line bridge

After signing in, generate a bridge key:

```bash
curl -X POST http://localhost:3000/api/me/bridge-key -H 'Authorization: Bearer YOUR_LOGIN_TOKEN'
```

Configure your Mac or Windows Serato-compatible track exporter to write a UTF-8 text file with the **song title on line 1** and **artist on line 2**. Then run:

```bash
REQUESTLINE_URL=http://localhost:3000 REQUESTLINE_BRIDGE_KEY=YOUR_KEY NOW_PLAYING_FILE=/path/to/nowplaying.txt node companion.js
```

Windows PowerShell:

```powershell
$env:REQUESTLINE_URL='http://localhost:3000'
$env:REQUESTLINE_BRIDGE_KEY='YOUR_KEY'
$env:NOW_PLAYING_FILE='C:\\path\\nowplaying.txt'
node companion.js
```

**Serato caveat:** This is a generic file bridge, not a verified direct Serato integration. A compatible exporter and its file format must be verified. The bridge does not claim to detect Serato's active deck or crossfader by itself.

## Before production
This is a development MVP, **not production hardened**. Add HTTPS, database with transactions, session expiry, password resets, rate limits, spam protection, request validation, secure secret storage, account verification, operational backups, and a privacy policy. Use Stripe Connect or another provider for actual marketplace tipping, including onboarding, payout handling, webhook verification, fees, and legal compliance. QR generation currently sends the public profile URL to a third-party service. Never use `data.json` as a public asset or commit it with real users' information. For production use a real database, not a shared JSON file.

## DJ plans and checkout

The public plans page is available at `/plans`. Free DJ uses the existing
account creation flow. DJ Pro ($15/month) and Event Pass ($7 once per event)
remain unavailable until their respective Stripe Payment Links are configured.

Before opening checkout to customers, implement and test the advertised paid
features and decide how purchases are associated with DJ accounts and fulfilled.
Payment Links alone do not activate plans or expire event access. When fulfillment
is ready, add the Stripe-hosted checkout URLs as Render environment variables
`REQUESTLINE_PRO_PAYMENT_LINK` (recurring price) and
`REQUESTLINE_EVENT_PAYMENT_LINK` (one-time price). Never commit Stripe secrets.

## California venue search

For in-app Google Maps results, enable **Places API (New)** in the Google Cloud project and set a server-side `GOOGLE_PLACES_API_KEY` in the Render service. Restrict the key to Places API and configure a Google Cloud quota appropriate for the app. The venue search uses Text Search (New) and returns only places with California and U.S. address components. Google Maps search links work without a key. REQUESTDROP stores a linked Google place ID when a DJ registers it alongside venue details they supply.

### Optional song request and birthday SMS alerts

Add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_MESSAGING_SERVICE_SID`
to the Render service environment. Use a Twilio Messaging Service with a sender
approved for US SMS and STOP handling enabled. Keep these values in Render,
never in the repository. Guests see the optional mobile number field once SMS is
configured. REQUESTDROP submits one message when the DJ accepts an opted-in
request within 24 hours. Twilio's API acceptance confirms submission, while the
provider's message logs show delivery.

### DJ account recovery

For email recovery with Brevo, verify a sender address in Brevo and add
`BREVO_API_KEY` and `REQUESTLINE_RECOVERY_BREVO_SENDER` (the verified email
address) in Render's Environment panel. REQUESTDROP sends via Brevo's HTTPS API.
Brevo may substitute its own sending domain for a Gmail or other free address.

If the two Brevo settings are absent or incomplete, email recovery can use
`RESEND_API_KEY` and `REQUESTLINE_RECOVERY_FROM` instead. The From address must
be on a domain verified with Resend. SMS recovery uses the Twilio service above.

DJs verify their own private contact in **Account recovery** while signed in,
then can request a one-time code from **Forgot password?**. Public booking
contact details do not enroll a DJ in recovery. After configuring a provider,
verify a recovery address on a test DJ account and complete a password reset
to confirm delivery and sign-in with the new password.

### Confirmed Stripe tip alerts

Use a dedicated live USD Stripe Payment Link for tips and save its public checkout URL
under the DJ's payment methods. In Stripe Workbench, register a snapshot event
destination at `https://requestdrop.us/api/stripe/tip-webhook`
for `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
Existing legacy webhook URLs remain supported; keep their signing secrets and do not register a duplicate destination without planning a migration.
Set these Render environment variables:

- `REQUESTLINE_STRIPE_TIP_WEBHOOK_SECRET`: the endpoint's signing secret
- `REQUESTLINE_STRIPE_TIP_LINK_ID`: the dedicated tip link's `plink_…` identifier
- `REQUESTLINE_STRIPE_TIP_DJ`: the REQUESTDROP DJ handle that receives those alerts

One configured tip link maps to one DJ. The server checks Stripe's signature
and records one alert per paid live checkout for that link. Other Stripe links
and external wallet links do not generate REQUESTDROP tip alerts. The DJ
dashboard shows new confirmations while open and uses its existing alert sound setting.
