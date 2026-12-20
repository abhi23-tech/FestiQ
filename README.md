# FestiQ

**Leave the line. Keep your place.**

FestiQ is a serverless winter carnival queue app built on AWS for a Winter Carnival in Pune. Instead of waiting outdoors guessing how long a line will take, visitors join a virtual queue and use **WarmWindow** to see whether they have time to visit an indoor stall, should stay nearby, or need to head back.

- **Live app:** https://festiq-xaxc75.amplify.app
- **API:** `https://737lnua8zh.execute-api.ap-south-1.amazonaws.com`

![FestiQ festival map and live routes](docs/screenshots/map-desktop.png)

## Features

- **Virtual queues without sign-up:** Scan a stall QR or pick a stall from Explore to join a FIFO queue (`Pizza Palace`, `Hot Chocolate`, `Photo Booth`, `Waffle House`, `Bonfire Lounge`, `Craft Corner`). Guest sessions use opaque tokens stored locally.
- **WarmWindow indoor break planner:** Checks explicit indoor stalls and walking times from `backend/src/stalls.json` against a conservative safety buffer (`max(3, ceil(primary_eta * 0.20))`). Supports four states (`INDOOR_BREAK`, `STAY_NEARBY`, `RETURN_NOW`, `CONNECTION_STALE`) and explains why a plan changed (for example, when Pizza Palace opens a second counter and the wait drops from `15 min` to `8 min`). Never silently reserves a second queue spot.
- **Unified counter workload ETA & missed-turn risk:** Simulates idle and busy counters in FIFO order instead of a flat division formula. Pairs each WarmWindow suggestion with a 400-trial Monte Carlo missed-turn risk estimate (`Low` / `Medium` / `High`).
- **Interactive carnival map (`/map`):** React Leaflet (`CRS.Simple`) over a custom illustrated 2.5D winter carnival map (`frontend/public/festival-map.jpg`) with live wait badges, pulsing location marker, and shortest-path walking routes (`frontend/routing.js`) along actual pathways.
- **Queue forecasts & recommendations:** `GET /forecast` (`Now`, `+15 min`, `+30 min`) uses an exported `scikit-learn` Random Forest (`backend/src/rf_model.json`, trained on 2,400 **simulated** rows via `backend/ml/train_rf.py`) running pure-Python inference inside Lambda with an automatic weighted-moving-average fallback. `GET /recommendations` ranks stalls by interests, budget (`₹`), available time, max walk, and indoor preference.
- **Vendor & admin dashboards:** Cognito-authenticated vendor controls (open/close counters, call next, start, complete, skip, pause/resume, abandoned-ticket recovery) with counter optimization suggestions. Admin analytics keep `simulatedServed` and `observedServed` separate.
- **Return reminders & adaptive polling:** 90-second call window, 120-second grace period with FIFO reclaim, optional foreground sound/vibration alerts, and polling intervals that adjust by ticket state (`16s` explore, `12s` waiting, `4s` approaching, `2.5s` called) and pause when the tab is hidden.

## Screenshots

| Explore & Forecasts | WarmWindow Planner | Plan Changed (15 → 8 min) | Vendor Dashboard |
| --- | --- | --- | --- |
| ![Explore](docs/screenshots/desktop.png) | ![Planner](docs/screenshots/planner.png) | ![Stay nearby](docs/screenshots/nearby.png) | ![Vendor](docs/screenshots/vendor.png) |

## Architecture

```text
React + Vite (AWS Amplify Gen 3, HTTPS)
  -> API Gateway HTTP API (ap-south-1)
  -> Python 3.12 Lambda (backend/src/handler.py)
  -> DynamoDB (single-item state, ConsistentRead + conditional write v = :old)
  -> Amazon Cognito (staff authentication for /vendor and /admin)
```

No Amazon Bedrock, paid AI APIs, EC2, NAT Gateways, load balancers, or SMS services are used. The environment badge in the header (`SQLite Development`, `AWS Local — SAM + DynamoDB Local`, or `AWS Cloud`) comes directly from the backend `/health` response.

## Run Locally (Windows PowerShell)

Requires Python 3.12+ and Node.js 22.12+.

```powershell
# Terminal 1 - Backend API (http://127.0.0.1:8787)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\backend\start.ps1

# Terminal 2 - Frontend (http://127.0.0.1:5173)
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Read the generated local staff password:

```powershell
Get-Content .\backend\.demo-password
```

Local accounts: `vendor` (`pizza`), `barista` (`cocoa`), `camera` (`photo`), `admin`.

### Demo walkthrough

1. Join **Pizza Palace** (`6 ahead`, `~15 min`).
2. Open **Planner** — WarmWindow recommends **Hot Chocolate** (`2 walk + 5 queue + 1 collect + 2 walk + 3 buffer = 13 min <= 15 min`, **6 min potential indoor time**).
3. Open **Map** to inspect the walking route between Pizza Palace and Hot Chocolate.
4. Sign in as `vendor` in a second tab and click **Open second counter**.
5. Back in **Planner**, the ETA drops from **15 min to 8 min** and WarmWindow withdraws Hot Chocolate to **Stay nearby** with the reason explained.

## AWS Local (SAM + DynamoDB Local)

With Docker Desktop and AWS SAM CLI installed:

```powershell
# Start DynamoDB Local + create/seed table + start SAM Local API
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\backend\start-aws-local.ps1

# Stop local containers when done
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\backend\stop-aws-local.ps1
```

## Deploy to AWS Cloud

```powershell
Set-Location backend
sam validate --lint
sam build --use-container
sam deploy --stack-name festiq --region ap-south-1 --resolve-s3 --capabilities CAPABILITY_IAM
```

Create Cognito staff accounts (`vendor`, `barista`, `camera`, `admin`), pass their `sub` mapping in `Assignments`, and set `Origin` to your Amplify HTTPS URL. On the frontend, configure `VITE_MODE=aws`, `VITE_API_URL`, `VITE_REGION`, and `VITE_CLIENT` in Amplify (`amplify.yml` builds `frontend/dist` and `spa-routes.mjs` handles direct route refreshes).

## Tests

```powershell
# Backend unit & Lambda tests (26 tests)
Set-Location backend
python -m unittest -v

# Frontend lint, unit tests, and production build
Set-Location ..\frontend
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Retrain the optional Random Forest model locally (only `rf_model.json` is shipped to Lambda):

```powershell
python backend/ml/train_rf.py
```

## Known Limitations

- **Simulated data:** Demo queue counts and the Random Forest training dataset are simulated, not real-world carnival telemetry. The UI labels simulated and observed metrics separately.
- **Small-event storage model:** Uses a single DynamoDB item (`pk = "EVENT#PUNE"`) with optimistic concurrency retries (`v = :old`, up to 8 retries with jitter). A larger multi-event deployment should partition stalls and tickets across separate sort keys (`STALL#...`, `TICKET#...`) with DynamoDB transactions.
- **Foreground reminders:** Sound and vibration alerts only work reliably while FestiQ stays open in the browser; SMS and background push are intentionally omitted to stay zero-cost.
- **Polling:** Uses adaptive HTTP polling behind API Gateway's `10 req/s` throttle rather than WebSockets.
