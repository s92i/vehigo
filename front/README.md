This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Project structure

- `src/app`: route entry points and API endpoints. UI route files stay thin and load feature components.
- `src/components/layout`: application-wide navigation and footer components.
- `src/features/auth`: authentication UI and current-user session synchronization.
- `src/features/home`: public landing-page sections.
- `src/features/admin`: admin dashboard, partner review UI, and shared review types.
- `src/features/partner`: partner dashboard plus onboarding forms, validation, types, and server guards.
- `src/models`: Mongoose persistence models.
- `src/lib`: shared infrastructure such as MongoDB, email, OAuth, and document storage.

## Password reset

Choose **Forgot password?** in the login dialog to request a reset email.
Every existing account can use this flow: email/password accounts (including
unfinished email verification), Google accounts, and all user, partner and
admin roles. No previous password, provider or verification flag is required.
Google-only accounts add a password while retaining Google sign-in.

Consuming the emailed link proves mailbox ownership, sets the new password,
marks the email verified, clears stale verification codes, and invalidates old
sessions. Requesting a link alone changes neither the password nor verification
status. Account roles, profile data and onboarding status are preserved. A
concurrent signup retry cannot overwrite a completed password reset.

Configure these server-only values in `front/.env.local` or the deployment
environment (the mail credentials are shared with signup verification):

```dotenv
AUTH_URL=https://your-vehigo-domain.example
BREVO_SMTP_HOST=smtp-relay.brevo.com
BREVO_SMTP_PORT=587
BREVO_SMTP_LOGIN=your-smtp-login@smtp-brevo.com
BREVO_SMTP_KEY=your-brevo-smtp-key
SMTP_EMAIL=your-verified-sender@example.com
```

Signup verification and password reset both use Brevo SMTP. Copy the login and
SMTP key from **Brevo → Settings → SMTP & API → SMTP**. `SMTP_EMAIL` is the
sender address verified in Brevo; it is separate from the SMTP login. Confirm
that transactional sending is enabled for the Brevo account and authenticate
the sender domain in Brevo.

For compatibility, the SMTP key may also be stored in the existing
`BREVO_API_KEY` variable or, as a final fallback, `SMTP_PASS`. The lookup order is
`BREVO_SMTP_KEY`, `BREVO_API_KEY`, then `SMTP_PASS`. Despite the legacy variable
name, use an **SMTP key**, not a Brevo REST API key or Gmail app password. Existing
Brevo settings in `front/.env.local` work without renaming those variables.
Next.js also loads `front/.env`; `.env.local` takes precedence when both define
the same key. Restart the development server after changing credentials.

The relay defaults to port 587 with required STARTTLS. Port 2525 also uses
STARTTLS, and port 465 uses TLS from connection start. Connection timeouts are
bounded, and delivery errors log only a safe error code and SMTP status.
The relay hostname is resolved through the operating system to support local
and VPN DNS settings; the original hostname remains the TLS server name for
certificate verification. No relay IP address is hardcoded.
`EAUTH` usually means an incorrect SMTP login/key; `EENVELOPE` or `EMESSAGE`
requires checking the verified sender, recipient and Brevo transactional logs.
SMTP acceptance does not guarantee inbox delivery; check Brevo's delivery logs
for bounces or blocked sending. Run `npm run test:mail` for transport and reset
request tests (no real emails are sent).

Reference: [Brevo SMTP setup](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP).

`AUTH_URL` (or `NEXTAUTH_URL`) must be the trusted public HTTPS app URL in
production. Development defaults to `http://localhost:3000`; set `AUTH_URL` if
using another port. Request headers never determine the email link destination.
The existing `MONGODB_URI` and authentication secret are also required.

Links expire after 30 minutes, are replaced by subsequent requests, and can be
used only once. Only a SHA-256 hash of each random 256-bit token is stored. The
secret travels in a URL fragment to keep it out of access logs and referrers.
The new password follows the existing six-character minimum and is limited to
72 UTF-8 bytes to prevent bcrypt truncation. Successful resets increment a
session version, invalidating previous sessions on their next auth check.
If automatic index creation is disabled, create the schema's sparse
`passwordResetTokenHash_1` index during deployment. Existing accounts do not
need a data migration; a missing session version is treated as zero.

All valid email requests receive the same response. Next.js `after`
performs account lookup and email delivery after the response to avoid exposing
account existence through response timing. An atomic database cooldown limits
delivery to one email per account per minute across app instances. Delivery
failures are logged generically; a failed token is removed so the user can retry.
This uses the Next.js server runtime; it cannot run as a static export.

Run `npm run test:password-reset`, `npm run typecheck`, and `npm run lint` from
`front`. The automated tests mock database/email transport. To verify delivery,
request a link for a test account, open the email, reset the password,
confirm the old password fails and the new one signs in, then reuse the link
and confirm it is rejected.

The optional `tests/password-reset-db.test.tsx` test exercises all account types
and roles against real MongoDB, including unverified accounts, real credential
sign-in after recovery, session invalidation, resends, concurrent requests,
token consumption and expiry. Enable it with `RUN_PASSWORD_RESET_DB_TESTS=1`.
It writes only a uniquely named temporary collection, removes that collection
afterward, and mocks email delivery.

Security reference: [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

## Partner onboarding

Partner registration is an ordered eight-stage flow. The partner completes
vehicle, verification-document, and payout setup before admin review and Video
KYC. Once Video KYC is approved, the pricing stage stores the vehicle's base
fare, per-kilometre rate, and per-minute waiting charge before final review.
Pricing opens as a responsive modal within the partner dashboard, and submitting
it creates a pending vehicle review for the admin. Only final vehicle approval
activates the listing and completes the Live stage. Replacing a document only
uploads the changed file, while material changes move the application back to
the appropriate review stage.

Browser and API validation share the rules in
`src/features/partner/onboarding/validation.ts`. Page guards and API routes also
enforce the step order independently of client-side navigation.

For databases created before the partner-bank index change, remove the old
unique `swiftBic_1` index once during deployment. A SWIFT/BIC identifies a bank
and must be reusable by multiple partners; `owner_1` is now the unique record
key instead.

## Video KYC with Agora

Video KYC connects an approved partner with a Vehigo admin for a live identity
check. The browser uses `agora-rtc-sdk-ng`; the Next.js server issues short-lived
AccessToken2 credentials using `agora-token`.

Add these variables to your existing `front/.env` or `front/.env.local` and to
the deployment's server environment, then restart the app:

```dotenv
AGORA_APP_ID=your_32_character_agora_app_id
AGORA_APP_CERTIFICATE=your_32_character_agora_app_certificate
```

Use the App ID and enabled App Certificate from the same Agora project. The
certificate is server-only: never use a `NEXT_PUBLIC_` prefix. Only the App ID,
channel, account ID and expiring token are returned to an authorized browser.
The former provider's environment variables are no longer used. The AI agent
package is unnecessary for this human review flow.

After application approval, the partner joins from their dashboard and an admin
opens the same partner from the pending Video KYC queue. Both see a device
preview before joining. The room supports microphone/camera controls, leaving,
rejoining, and refreshing authorization during longer calls. Tokens are valid
for ten minutes and are scoped to the authenticated user and that partner's
channel. Status polling does not generate tokens.

Approval unlocks pricing; rejection shows feedback and lets the partner request
another call in a new channel. Both pages check for review outcomes every five
seconds and release media when verification ends. Existing stored room IDs
continue to work; no room migration is needed. There is no recording or AI
reviewer in this flow.

Use HTTPS in deployment (localhost works for development) and allow camera and
microphone access. For a live check, use two separate browser profiles/devices:

1. Join as an approved partner, then open that partner's call as an admin.
2. Verify both video feeds and audio, mute/unmute, camera toggle, leave/rejoin.
3. Keep a call open for over ten minutes to confirm token renewal.
4. Approve or reject from the admin page and confirm the partner sees the result
   within five seconds. After rejection, request another call and reopen it
   from the admin queue.

Run `yarn test:video-kyc`, `yarn lint`, and `yarn build` for automated checks.
The tests use mocked devices, transport and database access; they do not verify
the Agora project's live connectivity or physical devices.

References: [Agora Web SDK](https://api-ref.agora.io/en/video-sdk/web/4.x/interfaces/iagorartcclient.html)
and [Agora token generation](https://github.com/AgoraIO/Tools/tree/master/DynamicKey/AgoraDynamicKey/nodejs).

## Nearby vehicle search

The booking search page sends the selected pickup's numeric `latitude`,
`longitude`, and `vehicleType` to `POST /api/vehicles/nearby`. Authentication is
required. The response is `{ vehicles: [...] }`, including public vehicle and
pricing fields plus `pickupDistanceKm`. Empty results return 200; invalid input
returns 400, missing authentication returns 401, and service failures return 503.
Responses are not cached.

The search returns up to 50 closest matching vehicles within 10 km of pickup.
Partners must be online with approved onboarding and video KYC; their vehicle
must be active, approved, and priced in USD. MongoDB uses the existing
`User.location` 2dsphere index and unique `Vehicle.owner` index in one aggregation,
with a five-second query time limit. Ensure those schema indexes exist when
automatic index creation is disabled. The limit is applied after vehicle
filtering so nearby partners with other vehicle types do not hide matches.
See MongoDB's [$geoNear](https://www.mongodb.com/docs/manual/reference/operator/aggregation/geoNear/)
and [$lookup](https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/) documentation.

Nearby search and road routing run concurrently. Pickup distance is a straight-line
distance; fare estimates use the road route and appear once it loads. Refresh
checks current availability. This step does not reserve a vehicle.

Run the focused checks from `front`:

```bash
npx vitest run tests/nearby-vehicles-api.test.tsx tests/search-trip.test.tsx tests/booking-flow.test.tsx
```

The database integration test is opt-in. It reads `MONGODB_URI` from the environment
or `.env.local`, writes only uniquely named temporary collections, and removes
them afterward. In PowerShell:

```powershell
$env:RUN_NEARBY_DB_TESTS = '1'
npx vitest run tests/nearby-vehicles-db.test.tsx
Remove-Item Env:RUN_NEARBY_DB_TESTS
```

## Running locally

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Tigris document storage

Partner documents are stored privately in Tigris and streamed through an
authenticated admin endpoint. Configure these server-only environment variables:

```dotenv
AWS_ACCESS_KEY_ID=your_tigris_access_key
AWS_SECRET_ACCESS_KEY=your_tigris_secret_key
AWS_ENDPOINT_URL_S3=https://t3.storage.dev
AWS_REGION=auto
TIGRIS_BUCKET_NAME=vehigo-partner-documents
```

Never prefix the storage credentials with `NEXT_PUBLIC_`. The configured bucket
must be private and already exist; uploads are written below
`partner-documents/`. The storage key needs `GetObject`, `PutObject`, and
`DeleteObject` permission for that bucket.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
