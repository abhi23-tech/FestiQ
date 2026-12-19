# FestiQ Demo Script (Under 3 Minutes)

Target runtime: **2 minutes 55 seconds** (under the 3-minute Winter Hacks limit).

> **Honesty rule:** Only show live SAM Local / DynamoDB Local execution after you have actually installed Docker Desktop + SAM CLI and run it successfully. Otherwise state clearly that the live recording uses the local SQLite backend and that AWS SAM / DynamoDB Local execution is ready to verify via `docs/AWS-LOCAL.md`.

| Time | Screen | Narration |
| --- | --- | --- |
| **0:00–0:20** | Explore page (`/`) | "At a winter carnival in Pune, visitors stand outdoors guessing if they have time to go somewhere warm. FestiQ leaves you in line while answering one question: can I step away, or should I stay nearby?" |
| **0:20–0:45** | QR modal / `/stall/pizza` → Join → `/queue` | "Visitors scan a stall QR to confirm before joining — no account needed. Joining Pizza Palace gives ticket P027 with 6 ahead, about 15 minutes." |
| **0:45–1:15** | Planner (`/planner`) — WarmWindow card | "WarmWindow checks explicit indoor stalls and walking times. Hot Chocolate needs 2 min walk out, 5 min line, 1 min collect, 2 min back, plus a 3 min safety buffer — 13 min total inside a 15 min wait. Potential indoor time: 6 min, scenario estimate only, no second spot reserved." |
| **1:15–1:45** | Vendor (`/vendor`) → open counter 2 → back to Planner | "On the vendor dashboard, our counter optimization suggestion highlights the gain. When the vendor opens counter 2, Pizza Palace drops from 15 to 8 minutes. WarmWindow immediately withdraws cocoa, displays Stay nearby, and explains why." |
| **1:45–2:15** | Terminal + code (`template.yaml`, `repository.py`, `start-aws-local.ps1`) | "FestiQ runs HTTP API, Python Lambda, DynamoDB, and Cognito via AWS SAM. Every write uses a consistent read and conditional version check (`v = :old`)." *(If verified locally: show SAM Local logs and `aws dynamodb get-item --projection-expression v` incrementing.)* |
| **2:15–2:40** | Call P027 (`Return now`) → Admin (`/admin`) | "The call window is 90 seconds with 120 seconds of grace to reclaim your FIFO spot without stalling the counter. Foreground sound reminders warn you to return. Admin analytics separate 6 simulated completions from 1 real guest completion and show observed wait separately." |
| **2:40–2:55** | Return to Explore | "FestiQ — Leave the line. Keep your place." |
