# FestiQ · Leave the line. Keep your place.

An AWS-powered winter carnival queue platform with **WarmWindow** — an adaptive indoor break planner that tells visitors whether they can step somewhere warm, should stay nearby, or need to return now. Sample setting: Winter Carnival, Pune.

![Winter Carnival on desktop](docs/screenshots/desktop.png)

## The Problem & Solution

At a winter festival, standing outside guessing how long a line will take wastes time in the cold. A queue number alone doesn't tell visitors whether they have time to grab hot chocolate indoors.

**FestiQ** keeps your place in line and uses **WarmWindow** to compare your estimated wait (using a unified multi-counter workload simulation) against the full round trip to an indoor stall plus a conservative safety buffer (`max(3, ceil(primary_eta × 0.20))`). When a counter opens or a destination fills up, WarmWindow recalculates, withdraws unsafe breaks, and explains why.

## Key Features

- **WarmWindow Decision Engine + Missed-Turn Risk:** Explicit states (`INDOOR_BREAK`, `STAY_NEARBY`, `RETURN_NOW`, `CONNECTION_STALE`) with explainable change reasons (e.g., `"15 min → 8 min · Pizza Palace opened another counter"`) and a **400-trial Monte Carlo missed-turn risk simulation** (`Low` / `Medium` / `High`, exact `%`, return buffer, variability source, and drivers). Never reserves a second queue spot silently.
- **AI Waiting-Time Prediction (Simulated Training + Fallback):** Trained with **`scikit-learn` `RandomForestRegressor`** ([backend/ml/train_rf.py](backend/ml/train_rf.py)) on 2,400 clearly labeled **simulated** winter-carnival snapshots (held-out simulated split: `MAE = 2.188 min`, `RMSE = 3.012 min`, `R² = 0.9784`). Exported to [backend/src/rf_model.json](backend/src/rf_model.json) (`97.1 KB`) so AWS Lambda runs pure-Python tree inference with zero `numpy`/`scipy` bloat and falls back cleanly to the weighted moving average / workload simulator.
- **Interactive Smart Festival Map (`/map`):** Built with **React Leaflet (`CRS.Simple`)**, a custom illustrated Indian winter carnival SVG map ([frontend/public/festival-map.svg](frontend/public/festival-map.svg)), live stall markers, **Dijkstra shortest-path walking routes** ([frontend/routing.js](frontend/routing.js)), and highlighted outbound/return WarmWindow paths.
- **Predictive Queue Congestion (`Now`, `+15 min`, `+30 min`):** Live `GET /forecast` projections combining recent arrival/cancellation rates and the RF model, clearly distinguishing live data from estimated forecasts, with vendor counter recommendations.
- **Personalized Festival Recommendations:** Dynamic `GET /recommendations` ranking stalls by visitor **interests**, **budget (`₹`)**, **available time**, **max walk**, and **indoor preference** with match scores and explanations.
- **Unified Counter Workload Simulation:** Replaces the inconsistent idle formula with one counter-workload simulator (`5 ahead / 2 counters = 5 min`, `6 ahead / 1 counter = 15 min`, `6 ahead / 2 counters = 8 min`).
- **Explicit Stall Metadata & Walking Matrix:** Configured in [backend/src/stalls.json](backend/src/stalls.json) (`indoor`, `category`, `activityDuration`, `initialServiceMean`, `maxCounters`, asymmetric walking times).
- **Queue Return Experience:** 90-second call window, 120-second grace period with FIFO reclaim, abandoned-ticket recovery for vendors, and optional foreground sound/vibration/screen-reader alerts.
- **Adaptive Polling & Stale Safety:** `16s` explore / `12s` long wait / `4s` approaching / `2.5s` called with ±10% jitter, tab-hidden pause, focus refresh, exponential backoff, HTTP 429 handling, and automatic recommendation withdrawal when stale.
- **Winter Impact Panel (Scenario Estimate):** Displays estimated outdoor wait, potential indoor time (`6 min` for the Hot Chocolate demo), round-trip walk, and return buffer — clearly labeled as heuristic estimates, never measured exposure.
- **Vendor & Admin Accuracy:** Counter optimization suggestions (`Current ETA` vs. `With an additional counter`), live `Seeded` / `Simulated` / `Observed` ETA source badges, and separate `simulatedServed` vs. `observedServed` analytics.
- **Backend-Driven Environment Indicator:** Displays `SQLite Development`, `AWS Local — SAM + DynamoDB Local`, or `AWS Cloud` directly from backend `/health` and queue responses.

## Run Locally (Windows PowerShell)

Requires Python 3.12+ and Node.js 22.12+ (tested on Python 3.14.6 and Node 24.16.0).

```powershell
# Terminal 1 — Backend API (http://127.0.0.1:8787)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\backend\start.ps1

# Terminal 2 — Frontend (http://127.0.0.1:5173)
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Read the generated local staff password privately:

```powershell
Get-Content .\backend\.demo-password
```

| Username | Role / Destination |
| --- | --- |
| `vendor` | [Pizza Palace](http://127.0.0.1:5173/vendor) |
| `barista` | Hot Chocolate |
| `camera` | Photo Booth |
| `admin` | [Event overview](http://127.0.0.1:5173/admin) |

> Always open `http://127.0.0.1:5173` (exact CORS origin allowed in local mode). Keep FestiQ open in the foreground for live reminders.

## Updated Demo Flow

1. Join **Pizza Palace** → ticket **P027** (`6 ahead`, `~15 min wait`).
2. **WarmWindow** recommends **Hot Chocolate** (`2 walk out + 5 queue + 1 collect + 2 walk back + 3 buffer = 13 min ≤ 15 min`, **Potential indoor time: 6 min**).
3. Sign in as `vendor` in a second tab → note the **counter optimization suggestion** (`17 min → 8 min`, `9 min` reduction for new arrivals) → click **Open second counter**.
4. Return to **Planner** → ETA drops **`15 min → 8 min`**, cocoa is withdrawn, WarmWindow displays **Stay nearby** and explains that Pizza Palace opened another counter.
5. Close counter 2 to restore cocoa, process `P021–P027`, show **Return now** on `P027`, and check **Admin** (`7 total served`, `Sim: 6`, `Guest: 1`).

## AWS Local & Cloud

- **Local AWS (SAM Local + DynamoDB Local):** **Verified (2026-12-19)** — `sam validate --lint`, `sam build --use-container`, `amazon/dynamodb-local`, persistence across restart, and full two-tab Chrome E2E (`AWS Local — SAM + DynamoDB Local`, `v: 31 → 64`). See [docs/AWS-LOCAL.md](docs/AWS-LOCAL.md) and `backend/start-aws-local.ps1` / `backend/stop-aws-local.ps1`.
- **Live AWS Cloud (`ap-south-1`, deployed 2026-12-19):**
  - **Hosted app:** [https://festiq-xaxc75.amplify.app](https://festiq-xaxc75.amplify.app) (AWS Amplify Gen 3, HTTPS)
  - **Backend API:** `https://737lnua8zh.execute-api.ap-south-1.amazonaws.com` (API Gateway HTTP API + Python 3.12 Lambda + DynamoDB + Cognito)
  - **Deployment guide & recorded commands:** [docs/AWS-DEPLOY.md](docs/AWS-DEPLOY.md)

## Architecture & Docs

- [Architecture & Future Scaling](docs/ARCHITECTURE.md)
- [Implementation Status](docs/IMPLEMENTATION_STATUS.md)
- [Testing & Verification](docs/TESTING.md)
- [Limitations & Trade-Offs](docs/LIMITATIONS.md)
- [Technical Explanation & Judge Q&A](docs/TECHNICAL-EXPLANATION.md)
- [AI Assistance Disclosure](docs/AI-DISCLOSURE.md)
- [Demo Script (< 3 min)](docs/DEMO-SCRIPT.md)
- [Submission Notes](docs/SUBMISSION.md)

## Retrain the Optional Random Forest Model

Lambda uses the exported pure-Python JSON artifact ([backend/src/rf_model.json](backend/src/rf_model.json)), so `scikit-learn` is only needed locally to retrain:

```powershell
python backend/ml/train_rf.py
```

## Tests

```powershell
Set-Location backend
python -m unittest -v

Set-Location ..\frontend
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

See [docs/TESTING.md](docs/TESTING.md) for the isolated `rehearsal.db` Playwright E2E commands.
