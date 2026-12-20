# Implementation Status — FestiQ

Last updated: **2026-12-19**

## Environment Baseline

| Tool | Status | Version |
| --- | --- | --- |
| AWS CLI v2 | Installed | `aws-cli/2.36.47` |
| Docker Desktop | Installed & running | `29.10.2` / Docker Desktop `4.103.0` (`linux/amd64`) |
| AWS SAM CLI | Installed | `1.175.0` |
| Python | Installed | `3.14.6` |
| Node.js / npm | Installed | `v24.16.0` / `npm 11.13.0` |

No university or college branding exists in `README.md`, `docs/`, `frontend/`, or `backend/`.

## Verified Test & AWS Local Results

| Suite | Result | Notes |
| --- | --- | --- |
| `sam validate --lint --region us-east-1` | **Passed** | `backend/template.yaml is a valid SAM Template` |
| `sam build --use-container` | **Passed** | Built `QueueFunction` inside `public.ecr.aws/sam/build-python3.12:latest-x86_64` |
| DynamoDB Local (`amazon/dynamodb-local:3.3.2`) | **Passed** | Persistent volume `festiq-ddb-data` on Docker network `festiq-net`; table `FestiQLocal` ACTIVE |
| SAM Local API (`http://127.0.0.1:3000`) integration script | **Passed** | Verified `/health` (`AWS Local — SAM + DynamoDB Local`), `/stalls`, guest token, idempotent join `P027`, counter 2 (`15 → 8`), WarmWindow withdrawal, `P021–P027`, admin analytics (`7` served / `6` sim / `1` guest), `v = 29` |
| DynamoDB Local persistence across container restart | **Passed** | Stopped and restarted `festiq-ddb` on `festiq-ddb-data`; item version `v = 29` persisted |
| Two-tab Chrome E2E on **SAM Local + DynamoDB Local** | **Passed** | `Two-tab WarmWindow demo passed`, 0 console/page errors, live badge `AWS Local — SAM + DynamoDB Local`, DynamoDB `v: 31 → 64` |
| Backend unit + Lambda + ML/risk contract tests | **Passed (26/26)** | Added `backend/test_ml.py` covering RF inference & WMA fallback, Monte Carlo risk (`Low`/`High`), counter-change risk recalculation, `/forecast`, and `/recommendations` |
| Frontend ESLint (`eslint .`) | **Passed (0 errors)** | Clean |
| Frontend unit tests (`rules.test.js`) | **Passed (4/4)** | Added Dijkstra shortest-path routing tests |
| Frontend production build (`vite build && node spa-routes.mjs`) | **Passed** | `138 modules`, 13 SPA routes + `404.html` (includes `/map`) |
| Two-tab Chrome E2E (`check.js` on `rehearsal.db`) | **Passed** | Verified 6 stalls, `+15 min` congestion forecast, `P027`, Monte Carlo risk card, `/map` Leaflet `CRS.Simple` + Dijkstra route, personalized recommendations, `15 → 8 min` withdrawal, `Sim: 6` / `Guest: 1`, offline recovery (0 errors) |
| AI / Map upgrade deployment to AWS Cloud | **Pending approval** | Local build & tests passed; existing live `ap-south-1` stack remains at the previous 6-stall version until approved to push/update |
| Live AWS Cloud backend (`festiq`, `ap-south-1`) | **Deployed & smoke-tested** | `ApiUrl`: `https://737lnua8zh.execute-api.ap-south-1.amazonaws.com`; DynamoDB `festiq-EventTable-SGO8P8UZ5ZK2`; `/health` = `AWS Cloud`, `/stalls` = 200, `/sessions/demo` = 403, `/admin/analytics` unauth = 401 |
| Live Amplify Gen 3 HTTPS frontend | **Deployed & verified** | `https://festiq-xaxc75.amplify.app` — loaded in real browser with green `AWS Cloud` badge and all 3 stalls; fixed Rollup `EMFILE` via direct `lucide-react` icon imports (`1695 → 89` modules) |
| Cognito staff accounts (`vendor`, `barista`, `camera`, `admin`) | **Configured** | Created in `ap-south-1_PKfVIPJhz` with password saved only in gitignored `backend/.cloud-staff-password`; `sub → role` `Assignments` applied to `festiq` stack |

## Real Issues Caught & Fixed During SAM Local Verification

1. **Docker named-volume ownership (`festiq-ddb-data`):** `amazon/dynamodb-local` runs as non-root UID `1000`, so a newly created named volume failed with `SQLiteException: [14] unable to open database file`. Fixed in `backend/start-aws-local.ps1` by running a one-time `chown -R 1000:1000 /data` before launching `festiq-ddb`.
2. **`VITE_MODE=sam` demo login flag:** `frontend/api.js` previously set `demo = mode === "demo"`, which would try to hit Cognito during local SAM execution. Updated to `demo = mode === "demo" || mode === "sam"` (matching `backend/src/handler.py`).

## Sample Lambda Runtime Evidence (from `sam local start-api`)

```text
Using local image: public.ecr.aws/lambda/python:3.12-rapid-x86_64.
START RequestId: 612dae01-5205-48f8-97bc-9871cc1dada5 Version: $LATEST
REPORT RequestId: 612dae01-5205-48f8-97bc-9871cc1dada5 Init Duration: 1.20 ms Duration: 1202.97 ms Memory Size: 256 MB
2026-12-19 17:33:50 "GET /health HTTP/1.1" 200 -
2026-12-19 17:33:54 "POST /stalls/pizza/join HTTP/1.1" 200 -   (Duration: 129.67 ms)
2026-12-19 17:33:55 "POST /stalls/pizza/join HTTP/1.1" 200 -   (Idempotent replay, Duration: 33.49 ms)
2026-12-19 17:33:58 "PATCH /vendor/stalls/pizza HTTP/1.1" 200 - (Duration: 45.99 ms)
2026-12-19 17:33:59 "GET /planner HTTP/1.1" 200 -               (Duration: 45.65 ms)
```

## Remaining Steps (External / Submission)

1. Push a clean public GitHub repository (exclude `.demo-password`, `*.db*`, `local.json`, `.env.local`, `.aws-sam/`, and root `.zip` archives).
2. Record and upload the ≤ 3-minute YouTube demo video using [DEMO-SCRIPT.md](DEMO-SCRIPT.md) (verify link works in incognito).
3. Complete SheerID student verification on AWS Builder Center and submit on `https://www.wemakedevs.org/aws/winter`.
4. *(Optional, only if approved)* Deploy to AWS Cloud via [AWS-DEPLOY.md](AWS-DEPLOY.md) for public HTTPS hosting, Cognito login, and real phone QR scanning.
