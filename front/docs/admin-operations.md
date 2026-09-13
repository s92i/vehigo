# Admin operations

Admin home now opens the platform overview. Tabs provide a searchable, paginated
ride explorer, global activity, and the existing review centre. Counts and lists
refresh every 30 seconds while visible. Administrators can inspect any ride in a
detail drawer, including its rider, assigned partner, route, saved fare, payment
state and recorded timeline. All money is USD.

The new `/api/admin/operations`, `/api/admin/rides`, `/api/admin/rides/[id]`, and
`/api/admin/activity` endpoints check both the authenticated role and the current
database role. Responses are private and uncached. Passwords, phone contacts,
provider credentials, session IDs and request keys are never projected.

Date ranges begin at midnight UTC. Ride totals are grouped by request date;
collections use payment date. Active rides, available partners and attention
counts are current totals across all time. Attention links automatically switch
the explorer to all time. The trend chart shows the last 7 or 30 days as labelled.
Online collections include only confirmed payments currently marked paid, and
exclude cash, pending payments and refunded payments. Cash selection is not
evidence that the partner collected payment.

Activity is assembled from actual saved milestone dates, account creation, and
review decisions. Expired pending requests are interpreted on reads without
altering booking data. Partner, identity, and vehicle review actions append the
reviewer's email, outcome, date and rejection reason to the reviewed record in
the same atomic write. Repeated decisions remain separate events. Older partner
and identity decisions without timestamps cannot be reconstructed; older vehicle
decisions are shown when a reviewedAt timestamp exists. The activity feed is an
operational history, not a tamper-proof financial audit ledger. Payment/refund
states are visible in the explorer; historical refunds without a saved milestone
timestamp do not get an invented date in the activity feed.

Run `yarn vitest run tests/admin-operations-api.test.tsx tests/admin-operations-ui.test.tsx`.
For the real MongoDB integration test, set `RUN_ADMIN_DB_TESTS=1` and run
`yarn vitest run tests/admin-operations-db.test.tsx`. It uses the configured MongoDB
server with a unique `codex_admin_check_` database and drops only that database.
