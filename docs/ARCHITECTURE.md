# FestiQ Architecture

## Current MVP Architecture

```text
React 19 + Vite + Tailwind + Router
  |-- Adaptive polling (2.5s called / 4s approaching / 12s long wait / 16s explore)
  |-- SQLite Development:    Python HTTP (local.py) -> service.py -> SQLite (local.db)
  |-- AWS Local (verified*): SAM Local HTTP API -> Lambda container -> DynamoDB Local
  |-- AWS Cloud (planned):   Amplify HTTPS -> HTTP API -> Lambda -> DynamoDB
                             Staff login -> Cognito -> RS256 JWKS verification in Lambda
```

`*` SAM Local + DynamoDB Local execution is blocked on this machine until Docker Desktop and SAM CLI are installed.

## Core Modules

- `backend/src/stalls.json` — Explicit stall metadata (`indoor`, `category`, `activityDuration`, `initialServiceMean`, `maxCounters`, `seedWaiting`), configurable call/grace windows (90s / 120s), service duration bounds, and walking-time matrix (supports asymmetric walks).
- `backend/src/service.py` — Pure business logic: unified counter workload simulation (`estimate_wait`), weighted moving average with `Observed` / `Simulated` / `Seeded` separation, WarmWindow decision engine (`INDOOR_BREAK`, `STAY_NEARBY`, `RETURN_NOW`), explainable change notices, vendor counter optimization suggestions, FIFO + grace + reclaim lifecycle, and abandoned-ticket recovery.
- `backend/src/repository.py` — `SQLite` and `Dynamo` repository adapters sharing a consistent `transaction()` retry loop with bounded exponential backoff + jitter. Guards prevent local dummy credentials from reaching managed AWS endpoints.
- `backend/src/handler.py` — HTTP API handler, CORS enforcement, UTF-8 byte body limit (4096 bytes), `/health` environment endpoint, guest/demo/Cognito auth, idempotency replay cache (120s), and structured JSON error logs with request IDs.
- `backend/template.yaml` — AWS SAM template defining HTTP API (throttled 10 req/s, burst 20), Python 3.12 Lambda (256 MB, 10s), DynamoDB `PAY_PER_REQUEST` table, Cognito User Pool/Client, and CloudWatch Logs (7-day retention).
- `frontend/rules.js` — Pure, unit-tested helpers for QR URL validation, WarmWindow state mapping (including `CONNECTION_STALE` withdrawal), adaptive polling intervals, stale thresholds, and jitter.
- `frontend/main.jsx` — React routes (`Explore`, `My queue`, `Planner`, `Stall entry`, `Login`, `Vendor`, `Admin`), WarmWindow card, Winter Impact scenario panel, foreground sound/vibration reminders, live environment indicator driven by the backend, vendor optimization suggestion, and honest observed-vs-simulated admin analytics.

## Current Data Model (Small-Event MVP)

All state for the single event is stored in **one DynamoDB item** (`pk = "EVENT#PUNE"`, numeric version `v`, serialized JSON `data`):
- Strongly consistent `GetItem` + conditional `PutItem` (`v = :old` or `attribute_not_exists(pk)`).
- Up to 8 optimistic-concurrency retries with bounded exponential backoff + jitter.
- Zero table scans on normal requests.
- Bounds: 80 active tickets per stall, 256 sessions, 128 recent outcomes, 128 idempotency records per 2 minutes, 390 KB JSON limit.

## Proposed Future Scaling Architecture *(Not Currently Deployed)*

For multi-event or high-traffic festivals, partition the single event item into separate records:

| PK | SK | Purpose |
| --- | --- | --- |
| `EVENT#PUNE` | `META` | Event configuration, walking matrix, status |
| `EVENT#PUNE` | `STALL#PIZZA` | Stall summary & directory entry |
| `STALL#PUNE#PIZZA` | `META` | Counters, pause flag, FIFO sequence, recent service durations |
| `STALL#PUNE#PIZZA` | `TICKET#000026` | Individual ticket record with owner, state, timestamps |
| `GUEST#123` | `ACTIVE#PUNE` | Uniqueness guard enforcing 1 active ticket per guest |
| `SESSION#HASH` | `META` | Hashed session record with expiration |
| `REQUEST#HASH` | `META` | Idempotency replay record |

- **Transactions:** Use `TransactWriteItems` across `STALL#...#META` (increment sequence), `TICKET#...` (create ticket), and `GUEST#...#ACTIVE#PUNE` (`attribute_not_exists(pk)`) to atomically enforce FIFO and one-active-ticket-per-guest.
- **Contention & TTL caveats:** High-traffic stalls can still contend on `STALL#...#META`; DynamoDB TTL is best-effort (delayed up to 48h), so precise 90s call and 120s grace deadlines must still be enforced lazily using server timestamps or scheduled EventBridge checks.
