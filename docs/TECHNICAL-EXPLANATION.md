# Technical Explanation & Judge Q&A

A plain-language reference covering every core concept used in FestiQ.

## Core Algorithms

- **FIFO (First-In, First-Out):** Each stall assigns strictly increasing ticket numbers (`P021`, `P022`, …). Tickets are called in arrival order. Returning from the 120s grace period restores the ticket to `WAITING` in its original list position so no one loses priority unfairly.
- **Unified Counter Workload Simulation:** Instead of approximating multi-counter waits with `ceil(ahead × mean / counters)`, FestiQ simulates every counter. Idle counters start at `0.0` remaining minutes; `SERVING` counters start at `max(0, mean - elapsed)`; `CALLED` counters start at `mean`. Each waiting customer is assigned to whichever counter finishes earliest. The visitor's wait is `min(work)` when their turn arrives. Example (`mean = 2.4`): 5 ahead / 1 counter = `12 min`; 5 ahead / 2 counters = `5 min`; 6 ahead / 1 counter = `15 min`; 6 ahead / 2 counters = `8 min`.
- **Weighted Moving Average:** Recent valid service durations (up to 5) are weighted `1, 2, …, N` from oldest to newest so recent speed changes matter more. **Observed** durations (real guests) are kept strictly separate from **Simulated** completions (fixtures) and **Seeded** defaults.
- **WarmWindow Algorithm:** Uses explicit `indoor` metadata and a configurable walking-time matrix (`backend/src/stalls.json`). Computes `breakDuration = walkOut + destQueueEta + activityDuration + walkBack` and `safetyBuffer = max(3, ceil(primaryEta * 0.20))`. An indoor break (`INDOOR_BREAK`) is recommended only when `breakDuration + safetyBuffer <= primaryEta`. Otherwise it returns `STAY_NEARBY`, `RETURN_NOW`, or `CONNECTION_STALE` (on offline/stale data). It never reserves a second queue spot.

## AWS & Backend Concepts

- **API Gateway HTTP API:** Lightweight, low-cost serverless HTTP endpoint configured with throttling (10 req/s, burst 20) and exact CORS origin matching.
- **AWS Lambda:** Runs `backend/src/handler.py` in Python 3.12 (256 MB memory, 10s timeout) with least-privilege IAM (`GetItem` and `PutItem` only on the single table).
- **Amazon DynamoDB:** Stores the single-event state under `pk = "EVENT#PUNE"` with `PAY_PER_REQUEST` billing (zero idle cost).
- **Optimistic Concurrency Control:** Every write reads the item with `ConsistentRead=True`, computes the new state, and saves with a conditional `PutItem` (`v = :old` or `attribute_not_exists(pk)`). If another request modified it first, it retries up to 8 times with bounded exponential backoff and jitter.
- **Idempotency:** Every mutating request includes a unique `Idempotency-Key` (12–80 chars). Retrying the same key and request body within 120s returns the cached result instead of issuing a duplicate ticket.
- **Authentication:** Anonymous visitors receive opaque server-issued tokens (SHA-256 hashed before storage). In AWS mode, staff sign in via Amazon Cognito and Lambda verifies RS256 access tokens against Cognito's JWKS endpoint, checking `token_use`, `client_id`, and server-configured `sub → role` assignments.
- **Adaptive Polling:** Instead of maintaining WebSocket connections for a small MVP, the frontend polls every `16s` (explore), `12s` (long wait), `4s` (approaching), or `2.5s` (called/grace), with ±10% jitter, pausing on hidden tabs, and refreshing immediately on window focus. Stale thresholds scale dynamically with the active interval.
- **Security:** Exact CORS origin check, 4096 UTF-8 byte payload cap, no client-supplied roles, no secrets committed to Git, structured JSON error logs with request IDs, and hard guards preventing local dummy credentials from hitting managed AWS endpoints.

## Likely Judge Questions

1. **Why one DynamoDB item instead of normalized records?**
   For a small single-event MVP (≤ 80 active tickets per stall), one item with conditional `PutItem` gives atomic FIFO, one-active-ticket uniqueness, and zero table scans with minimal complexity. `docs/ARCHITECTURE.md` documents the exact `PK`/`SK` + `TransactWriteItems` migration path for larger multi-event scale.
2. **Why polling instead of WebSockets?**
   Zero extra infrastructure, simpler offline/reconnect behavior, and lower cost. With API Gateway throttled at 10 req/s, polling supports dozens of concurrent viewers comfortably; larger events would raise throttle limits or add API Gateway WebSockets.
3. **Why does opening counter 2 change 6 ahead from 15 min to 8 min (and not 7.2)?**
   Exact simulation gives `7.2 min` (`3 × 2.4`), and the UI rounds up to whole minutes (`8 min`) so it never underestimates wait time.
4. **How do you prevent fake or misleading metrics?**
   Simulated fixture completions are tracked separately (`simulatedServed`) from real guest completions (`observedServed`). Observed wait analytics show `"Not enough observations"` when zero real guests have started service.
5. **What happens if a visitor ignores the call?**
   After the 90-second call window, the ticket moves to a 120-second grace period and the counter is released for the next waiting visitor. The guest can reclaim their original FIFO position during grace; otherwise the ticket auto-skips lazily on subsequent requests.
