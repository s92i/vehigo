# Booking checkout

The final booking step is `/user/checkout?rideId=<saved ride id>`. Existing
`/user/trips/<id>` links show the same experience. A pending request becomes
checkout when a partner accepts and the server records that partner's fare.
Pickup, destination, vehicle, partner and amounts come from the saved ride;
URL parameters cannot override the fare. Every amount is USD.

Cash works without a payment provider. Confirmation persists the payment choice
and fare, but never labels cash as collected. The partner sees the payment choice.

## Enable online payment

Copy the settings in `.env.payments.example` into the existing `.env.local`, then
restart the app. Use Stripe test keys for local testing. `CHECKOUT_APP_URL` is the
trusted public origin (HTTPS in production). Online payment stays disabled until
all three settings exist. Stripe-hosted Checkout collects cards; Vehigo never
receives card numbers. Adaptive pricing is disabled so Checkout charges USD.

Configure a Stripe webhook at `/api/payments/webhook` for:

- `checkout.session.completed`
- `checkout.session.expired`
- `refund.created`
- `refund.updated`
- `refund.failed`

For local testing, forward Stripe CLI events to
`localhost:3000/api/payments/webhook` and use the CLI's webhook signing secret.
Use the dashboard endpoint's signing secret in production. The endpoint bypasses
session login and instead validates Stripe's signature against the raw body.

## Payment behavior

The accepting partner's base fare and distance rate are saved with the estimate.
Older rides without the breakdown show the combined saved amount. Waiting and
additional charges are excluded and settled separately with the partner.

An online payment attempt is saved before creating a Checkout Session. Stable
Stripe idempotency keys protect retries and concurrent tabs. The server validates
session metadata, currency, amount, and payment status. The return URL never
marks a booking paid. Signed webhooks and authenticated trip reads reconcile
payments even if the rider closes the browser. Expired sessions can be retried;
switching to cash first expires any open online session. Confirmed cash bookings
cannot subsequently be charged online by this checkout.

Cancelling a trip expires its open payment session or refunds a completed online
payment. Refund requests are idempotent; pending provider updates remain visible
and are retried on trip reads and webhook delivery. A failed refund requires
operator attention in Stripe; it is never displayed as successfully refunded.
Deploy with webhook failure alerts and monitor pending/failed refunds.

Stripe receipts and partner settlement are separate: this integration charges the
platform's Stripe account. It does not implement Stripe Connect or partner payouts.

## Verification

Run `yarn typecheck`, `yarn lint`, and
`yarn vitest run tests/checkout-api.test.tsx tests/checkout-ui.test.tsx tests/payments.test.tsx tests/trip-history-ui.test.tsx tests/trip-history-api.test.tsx`.
Provider tests use mocks; perform a Stripe test-mode checkout, webhook delivery,
cash switch, session expiry, and refund before enabling live credentials.

Provider reference: https://docs.stripe.com/checkout/fulfillment
