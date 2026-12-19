# FestiQ | Leave the line. Keep your place.

AWS × WeMakeDevs Winter Hacks

**Problem**  
Visitors at a winter carnival stand outdoors guessing whether they have time to step inside somewhere warm. A queue number alone does not answer that question.

**Solution**  
FestiQ pairs virtual FIFO queues with **WarmWindow**, an adaptive indoor break decision engine. It compares the visitor's estimated wait (using a unified multi-counter workload simulation) against the full round trip to an indoor stall plus a conservative safety buffer (`max(3, ceil(primary_eta × 0.20))`). When a counter opens or a destination becomes busy, WarmWindow withdraws unsafe recommendations, advises staying nearby, and explains why.

**What runs and is verified today**  
- React 19 + Vite + Tailwind CSS + React Router frontend with QR confirmation, WarmWindow card, Winter Impact scenario estimates, adaptive polling (2.5s–16s), foreground sound/vibration alerts, backend-driven environment badge, vendor counter optimization suggestions, and honest observed-vs-simulated admin analytics.
- Python API (`backend/src/service.py`, `handler.py`, `repository.py`, `stalls.json`) with SQLite adapter and DynamoDB optimistic-locking adapter.
- Verified: 21/21 Python unit + Lambda contract tests, ESLint, 3/3 frontend rule tests, Vite production build, and two-tab Chrome Playwright E2E (`Two-tab WarmWindow demo passed`, 0 errors) on SQLite.

**AWS integration status**  
- `backend/template.yaml` defines HTTP API, Python 3.12 Lambda, DynamoDB (`PAY_PER_REQUEST`), Cognito User Pool/Client, and CloudWatch Logs (7-day retention).
- **Verified locally (2026-12-19):** `sam validate --lint`, `sam build --use-container`, `amazon/dynamodb-local:3.3.2` with persistent volume `festiq-ddb-data`, `sam local start-api` (`public.ecr.aws/lambda/python:3.12-rapid-x86_64`), API integration suite (`v = 29` survived container restart), and full two-tab Chrome Playwright E2E (`AWS Local — SAM + DynamoDB Local` badge, `v: 31 → 64`, 0 console errors).
- **Deployed backend in AWS Cloud (`ap-south-1`, 2026-12-19):** Stack `festiq` deployed with `ApiUrl` `https://737lnua8zh.execute-api.ap-south-1.amazonaws.com`, DynamoDB table `festiq-EventTable-SGO8P8UZ5ZK2` (`v = 1`), Cognito User Pool `ap-south-1_PKfVIPJhz`, and smoke-tested (`/health` → `AWS Cloud`, `/stalls` → 200, `/sessions/demo` → 403, `/admin/analytics` → 401).
- **Pending:** Amplify HTTPS frontend hosting (for public phone QR scanning) and Cognito staff account setup (`Assignments`).

**Demo script (< 3 min):** See [DEMO-SCRIPT.md](DEMO-SCRIPT.md).  
**Technical explanation & AI disclosure:** See [TECHNICAL-EXPLANATION.md](TECHNICAL-EXPLANATION.md) and [AI-DISCLOSURE.md](AI-DISCLOSURE.md).  
**Limitations:** See [LIMITATIONS.md](LIMITATIONS.md).

Repository — [unpublished]  
Demo video — [unpublished]  
Hosted app — [unpublished]
