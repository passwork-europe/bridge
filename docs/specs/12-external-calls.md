# 12 — External calls

## Scope

This spec owns which systems outside the process the server code calls, and where that call lives. It does not own what those systems do when this repository cannot see them. A behaviour the code does not show is an open question, not a fact.

## Calls the server makes

| System | Code | When it is used |
| --- | --- | --- |
| MongoDB | `server/src/storage/mongoStore.ts` | `09` "Engines" |
| S3-compatible blobs | `server/src/storage/s3Blobs.ts` | `09` "Engines" |
| Disk blobs | `server/src/storage/diskBlobs.ts` | Only the MongoDB-and-disk row of `09` "Engines" |
| In-memory blobs | `server/src/storage/blobs.ts` | The memory engine in `09` "Engines" |
| APNs | `server/src/push.ts` | Apple push settings in `loadConfig` are set. The key file is not in the repository (`04` "Secrets") |

When a store is opened is `09` "Engines". A store that was asked for and cannot be reached is an error, not a switch to memory (`server/src/storage/open.ts`). A request that finds storage unreachable, other than `GET /api/health`, is answered by `server/src/errorHandler.ts` with status 503 and error `internal`. `GET /api/health` is answered by `server/src/app.ts` with status 503 and `{ ok: false }`. If opening storage fails at startup, `server/src/main.ts` logs and exits. None of these paths constructs `ApiError`.

The page calls the Bridge server through `web/src/api/http.ts`. It does not call Mongo, S3 or APNs. The place card loads nothing from Google until the person presses Show map, the map tile, or Open in Google Maps (`web/src/components/LocationCard.tsx`). Show map and the full map (`web/src/components/LocationMap.tsx`) set an iframe from `embedUrl` in `web/src/lib/location.ts`. Open in Google Maps opens `mapUrl` from the same file in a new tab. In the Apple app, `takeAppShare` in `web/src/lib/appShare.ts` reads a file the shell serves on the app's own origin. A browser page does not make that call, and that origin is not the Bridge server.

DigitalOcean and Docker Hub are deploy systems, not runtime calls. They are `13` "What a push does".

## What this spec does not cover

- The HTTP API the client calls — `08` "Changing the contract"
- App Platform's live configuration — open question in `09` "Open questions"

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | Which APNs environment production uses | Whoever holds the push key | The code reads the environment; the value is not in the repo |
