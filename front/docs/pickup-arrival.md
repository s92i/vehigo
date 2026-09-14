# Live driver tracking and pickup arrival estimates

While an assigned driver is on the way, the rider sees the latest driver position, a road route to pickup, estimated driving minutes, an approximate local arrival time, and remaining road distance. The rider requests an updated estimate every 20 seconds. Arrival and trip start remove the approaching-driver estimate; arrival is still an explicit driver action.

The estimate uses OSRM driving routes. It does not include live traffic, stops, or vehicle-specific routing. Configure the server-only `OSRM_BASE_URL` to use your routing service; otherwise it uses `https://router.project-osrm.org`, consistent with booking routes. Provider requests time out after 8 seconds. Failed routing never falls back to an invented ETA or straight-line road route. See the [OSRM HTTP API](https://project-osrm.org/docs/v26.4.0/http/).

GPS older than 45 seconds pauses tracking and the arrival estimate. Accuracy worse than 150 meters also suppresses the route and ETA. The map retains a gray last-known driver marker when updates stop. Fresh, accurate GPS resumes estimates automatically.

Estimates expire after 35 seconds, or when the GPS fix used for routing becomes 45 seconds old, whichever comes first. A cached estimate is also rejected if the driver has moved more than 250 meters from its source position. Response lifetimes are relative so client/server clock differences do not extend freshness.

`GET /api/rides/:id/arrival` is available only to the ride's authenticated rider and reads coordinates from the stored ride. Its response is private and uncached. Precise coordinates go to the configured routing provider; routing failures do not log the coordinate-bearing URL. A shared database claim limits route requests to one per ride per 20 seconds across tabs and server instances, including provider failures. Cached geometry is excluded from normal ride responses and cleared on arrival, start, cancellation, and completion. Conditional saves prevent late routing responses from restoring an estimate after a stage change. The optional schema fields require no data migration.

## Verification

From `front`:

```sh
npx vitest run tests/arrival-api.test.tsx tests/arrival-ui.test.tsx tests/journey-api.test.tsx tests/journey-ui.test.tsx tests/trip-history-api.test.tsx --maxWorkers=2
npm run lint
npm run build
```

For the isolated MongoDB integration suite, set `RUN_RIDES_DB_TESTS=1` in the environment and run `npx vitest run tests/rides-db.test.tsx --maxWorkers=1`. It verifies access control, concurrent route request deduplication, caching, and arrival cleanup alongside ride stages and pickup PIN behavior.
