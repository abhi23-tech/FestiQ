# Limitations & Trade-Offs

- **AWS Local verified; no live AWS Cloud deployment:** `sam validate --lint`, `sam build --use-container`, `sam local start-api`, and DynamoDB Local persistence/E2E are verified on this machine. No billable AWS Cloud resources have been provisioned or deployed; Cognito RS256 verification and Amplify HTTPS hosting remain unverified in the cloud.
- **Single-item DynamoDB MVP store:** `pk = "EVENT#PUNE"` bounds the demo to 80 active tickets per stall, 256 sessions, 128 cached retries per 2 minutes, and 390 KB serialized JSON. High-traffic multi-event usage requires migrating to the partitioned `PK`/`SK` design documented in [ARCHITECTURE.md](ARCHITECTURE.md).
- **Polling & API Gateway throttling:** Adaptive polling (2.5s–16s) is not push delivery. The SAM template throttles API Gateway at **10 req/s (burst 20)**, which caps concurrent active tabs before returning HTTP 429 (handled gracefully with backoff).
- **Foreground reminders only:** Sound, vibration, and screen-reader alerts require FestiQ to remain open in the browser foreground. No SMS, Web Push, or background OS alerts exist.
- **QR camera scanning:** `BarcodeDetector` is only supported in select secure (HTTPS) browsers. Real phone scanning over HTTPS has not been tested; manual stall selection is always available as fallback.
- **Scenario estimates vs. measured impact:** WarmWindow times, buffers, and "Potential indoor time" are conservative heuristics — not guaranteed wait times or measured physical cold exposure. Queue counts represent tickets, not physical crowd density.
- **Public guest session abuse:** For public production deployment, protect `POST /sessions/guest` with stricter rate limits or bot protection.
