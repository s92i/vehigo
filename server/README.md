# Socket server

## Deploying on Render

Both the socket server and frontend explicitly select the `vehigo` database.
This overrides any database name in `MONGODB_URI` and prevents cloud URLs without
a database name from falling back to `test`. Existing records in `test` require
a separate migration; restart or redeploy both apps to apply connection changes.

Create a Node web service with root directory `server`, build command
`yarn install --frozen-lockfile`, start command `npm start`, and health check path
`/health`. Render supplies `PORT` automatically.

Set these values in the Render service's **Environment** settings:

- `MONGODB_URI`: the full hosted MongoDB connection string, including the same
  database name used by the frontend. A local `mongodb://localhost:27017/...`
  address points inside Render, not to your computer. Local `.env` files are
  excluded from Git and are not uploaded with the deployment. Enter the value
  without surrounding quotes and URL-encode special characters in credentials.
- `NEXT_BASE_URL`: the deployed frontend's HTTPS origin.

For MongoDB Atlas, open the Render service's **Connect > Outbound** tab and add
all its listed IP ranges to Atlas **Network Access**. Check that the cluster is
running and the database user has read/write access to the app database. See
[Render outbound IPs](https://render.com/docs/outbound-ip-addresses) and
[Atlas configuration for Render](https://www.mongodb.com/docs/atlas/reference/partner-integrations/render/).
Use this same hosted database in the deployed frontend. If existing data only
lives on your computer, it must be migrated separately; changing the URI does
not copy it.

Save the environment settings and redeploy. Startup should log
`[database] Connected`, then `[socket] Listening ...`; verify `/health` returns
`{ "status": "ok" }`. The connection has a 30-second selection timeout and
reports configuration, authentication, DNS, and network failures without logging
credentials. The server still exits when MongoDB is unavailable.

The dotenv `injected env (0)` line is informational: Render can supply environment
variables directly without a `.env` file. It does not prove variables are missing.

Set the frontend's `NEXT_PUBLIC_SOCKET_SERVER_URL` to the socket server's public
HTTPS URL and rebuild the frontend. Follow the cookie/domain requirements below
for authenticated sockets.

## Local development

Run `yarn install` and `yarn dev` in both `front` and `server`.

### MongoDB DNS timeouts

`querySrv ETIMEOUT` means the runtime's DNS resolver could not answer the Atlas
SRV lookup. This can also surface as an Auth.js `JWTSessionError` because session
validation reads the user from MongoDB. Do not remove that validation: it checks
deleted accounts, current roles, and password-reset session revocation.

If the default resolver fails, set `MONGODB_DNS_SERVERS` in both `server/.env`
and `front/.env.local` to a reachable DNS server IP from your network settings.
Multiple IPs can be comma-separated. Restart both apps. This optional setting
changes Node's process-wide DNS resolver for SRV connections; leave it unset on
deployments with working DNS. A private network DNS IP only works on that network.
Public resolvers may be blocked by your network, so verify reachability first.

Alternatively, copy the standard `mongodb://` connection string from Atlas
Connect > Drivers with **SRV Connection String** disabled into both apps. Copy
the complete provider-generated string, including hosts, TLS and replica-set
options; changing only the URI prefix is insufficient. See
[Atlas connection troubleshooting](https://www.mongodb.com/docs/atlas/troubleshoot-connection/).

### App configuration

In `front/.env.local`, set `NEXT_PUBLIC_SOCKET_SERVER_URL=http://localhost:8000`.
In `server/.env`, set `PORT=8000`, `NEXT_BASE_URL=http://localhost:3000`, and
`MONGODB_URI` to the same database URI (including database name) as the frontend
(see `.env.example`). Restart the frontend after changing its public environment
variables. `NEXT_BASE_URL` must match the browser origin exactly, including the
port, and must be reachable by this server. Use the same hostname on both sides
(for example, `localhost` on both, rather than mixing it with `127.0.0.1`).

`SocketConnection` is mounted once in the frontend root layout, beneath the
Auth.js session provider. Guests connect after session loading finishes. Signed-in
users send `identity: { userId }` on every connection, including reconnects.
Changing accounts or logging out disconnects the previous socket and creates a
new handshake. Individual pages can use `getSocket()` to register their own event
listeners; they should remove those listeners on unmount and leave connection
ownership to `SocketConnection`.

The server forwards the handshake cookie only to the configured frontend's
`/api/auth/session` endpoint. Auth.js verifies it, and the server accepts an
identity only when it matches that verified session. The acknowledgement is
`{ ok: true, userId, socketId }` or `{ ok: false, message }`. Authentication-service
failures reject the handshake; the frontend retries them. Do not log session cookies.

After the database write succeeds, verified connections join `user:<userId>` and
receive their identity acknowledgement. The existing user document gets
`isOnline: true` and `socketId` for an active connection. Closing one tab switches
the stored ID to another connected tab; the final disconnect sets `isOnline: false`
and `socketId: null`. Writes are serialized per user to handle reconnects and
disconnects during database operations. Events can target every connected tab
with `io.to('user:<userId>').emit(...)`.

`SocketConnection` mounts `GeoUpdater` after identity is acknowledged, across all
pages and roles. It requests browser location permission and uses `watchPosition`
to track movement. The first reading is sent immediately; subsequent readings are
coalesced to at most one write every five seconds. Failed acknowledgements retry
the latest reading. Disconnects, logout, and account changes clean up the watcher
and timers; reconnecting confirms identity before starting a fresh watcher.

The `location:update` payload is `{ longitude, latitude }`. The server uses the
verified session user, validates finite coordinate ranges, and saves
`location: { type: "Point", coordinates: [longitude, latitude] }` in `users`.
The acknowledgement is `{ ok: true }` or `{ ok: false, message }`. Guests and
connections that have not confirmed identity cannot update location. The server
also rejects updates faster than once per second per socket. The last location
is retained offline; no location is fabricated when permission is denied or
geolocation is unavailable. Browser geolocation requires HTTPS or localhost.

Run exactly one socket-server process. Startup waits for MongoDB and resets stale
presence from the previous process, adding defaults to existing accounts.
Graceful shutdown waits for disconnect writes before closing MongoDB. Multiple
replicas require shared presence coordination and a shared Socket.IO adapter;
the current startup reset must be replaced before scaling to multiple processes.

For deployment, use HTTPS and a same-site frontend/socket host setup that permits
the existing login cookie to reach the socket host (or proxy the socket endpoint
through the frontend host). Cookies from the frontend will not automatically be
sent to an unrelated socket domain. Keep `NEXT_BASE_URL` a trusted server setting.

Verification:

- `cd server` then `npm test` checks deployment database validation and safe
  connection diagnostics without contacting a database.
- `http://localhost:8000/health` returns `{ "status": "ok" }`.
- Opening any app page logs `[socket] Connected:` in the server terminal and
  browser console. Signed-in users also produce `[socket] Identity:` on the server
  and `[socket] Identity confirmed:` in the browser.
- Restarting the socket server should reconnect and confirm identity again.
- Sign in and allow location access. In MongoDB `users`, check `isOnline`,
  `socketId`, and `location.coordinates`. Move or use the browser's location
  simulation to check updates. Close the final signed-in tab to check offline status.
- `cd front` then `yarn test:socket` exercises session hydration, logout, account
  changes, Strict Mode cleanup, retries, real polling/WebSocket connections,
  authentication, reconnects, database failure responses, multi-tab presence,
  coordinate validation, movement throttling, permission denial, and origin checks.
  Both projects' dependencies must be installed; tests use isolated local socket
  servers, an in-memory persistence fixture, and actual Mongoose schema validation.
- `cd server` then `npm run test:db` also checks real MongoDB writes and the native
  Node.js server runtime. It creates a uniquely named temporary collection in the
  configured database and removes it afterward; it does not modify real users.

MongoDB is required: startup fails without a working connection. `/health` reports
HTTP availability after startup, not ongoing database health. Runtime persistence
failures are logged; identity and location writes return failed acknowledgements.
Failed disconnect writes are logged and stale presence is cleared at next startup.
