# Testing Guide & Verification Matrix

## Run Commands (Windows PowerShell)

```powershell
# Backend unit + Lambda contract tests (SQLite + mocked DynamoDB)
Set-Location backend
python -m unittest -v

# Frontend lint, unit tests, production build
Set-Location ..\frontend
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

## Two-Tab Chrome E2E (isolated `rehearsal.db`)

```powershell
# Terminal 1 (backend)
Set-Location backend
$env:DB = 'rehearsal.db'
$env:FESTIQ_PORT = '8798'
$env:ORIGIN = 'http://127.0.0.1:5188'
$env:MODE = 'demo'
$env:DEMO_PASSWORD = (Get-Content .demo-password -Raw).Trim()
python src/seed.py
python src/local.py

# Terminal 2 (frontend)
Set-Location frontend
$env:VITE_API_URL = 'http://127.0.0.1:8798'
npm.cmd run dev -- --port 5188

# Terminal 3 (Playwright Chrome E2E)
Set-Location frontend
$env:CHECK_URL = 'http://127.0.0.1:5188'
npm.cmd run e2e
```

## Automated Coverage Summary

- **Backend (`backend/test_queue.py`, `backend/test_lambda.py`):** Unified ETA table (`5→12/5`, `6→15/8`, `0→0`, unavailable counters), WarmWindow `INDOOR_BREAK` → `STAY_NEARBY` (counter open + explainable reason persistence + restore), destination congestion invalidation, destination pause fallback, 90s call window & 120s grace boundary, FIFO reclaim, abandoned `SERVING` recovery, access/ownership/cross-stall denial, pause/resume, concurrent join/call races, idempotency replay, observed vs. simulated duration separation, short-duration rejection, explicit indoor metadata + walk matrix + safety buffer, UTF-8 byte limit (413), local endpoint guard, cloud dummy-credential guard, `/health` environment labels, and mocked Lambda/DynamoDB contract checks.
- **Frontend (`frontend/rules.test.js`):** Trusted QR URL validation, WarmWindow state transitions & `CONNECTION_STALE` withdrawal, adaptive polling intervals, stale threshold scaling, and jitter bounds.
- **E2E (`frontend/check.js`):** Desktop (1440×900) and mobile (390×844) layout/scroll/PNG integrity, live environment indicator (`SQLite Development`), filters/saved/blank search, invalid QR + simulated camera denial, join `P027` (~15 min, 6 ahead), WarmWindow cocoa break breakdown (`Potential indoor time: 6 min`), vendor optimization suggestion (`17 → 8`), opening counter 2 withdrawing cocoa (`15 min → 8 min` with reason), closing counter 2 restoring cocoa, processing `P021–P027`, `Return now`, admin analytics separating `Sim: 6` and `Guest: 1`, and offline/retry recovery.

## Verified on AWS Local (2026-12-19)

- `sam validate --lint --region us-east-1` — passed (`backend/template.yaml is a valid SAM Template`).
- `sam build --use-container` — passed (`public.ecr.aws/sam/build-python3.12:latest-x86_64`).
- DynamoDB Local (`amazon/dynamodb-local:3.3.2`) + `festiq-ddb-data` volume — `FestiQLocal` ACTIVE, persistence verified (`v = 29` before and after container restart).
- Full API integration test against `http://127.0.0.1:3000` — passed (`/health`, `/stalls`, guest token, idempotent replay, `P027`, counter 2 `15 → 8`, `P021–P027`, admin analytics).
- Two-tab Chrome Playwright E2E (`EXPECT_ENV="AWS Local — SAM + DynamoDB Local"`) — passed (`Two-tab WarmWindow demo passed`, 0 errors, `v: 31 → 64`).

## Not Executed / External Prerequisites

- Live AWS Cloud deployment & Cognito RS256 login — not authorized / not deployed.
- Real HTTPS phone QR camera scan — requires public HTTPS origin.
