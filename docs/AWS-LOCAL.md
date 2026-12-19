# Local AWS Execution — SAM Local + DynamoDB Local

This guide runs the genuine local AWS path:

```text
React (Vite) -> AWS SAM Local HTTP API -> Lambda runtime container -> DynamoDB Local
```

> **Verified status (2026-12-19):** AWS CLI v2 (`2.36.47`), Docker Desktop (`29.10.2`), AWS SAM CLI (`1.175.0`), Python (`3.14.6`), and Node.js (`v24.16.0`) are installed and verified. `sam validate --lint`, `sam build --use-container`, DynamoDB Local persistence (`v = 29` across restart), and the full two-tab Chrome E2E (`v: 31 → 64`, 0 console errors) have all passed on this machine.

## 1. Install missing prerequisites (Windows PowerShell)

Installing Docker Desktop and AWS SAM CLI may require administrator privileges. Run in an elevated PowerShell window:

```powershell
# Docker Desktop (Linux containers required)
winget install --id Docker.DockerDesktop -e

# AWS SAM CLI
winget install --id Amazon.SAM-CLI -e
```

Restart your terminal (and launch Docker Desktop once so the Linux container engine starts). Verify:

```powershell
docker version
sam --version
aws --version
```

Official docs:
- [Install AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html)
- [Install Docker Desktop on Windows](https://docs.docker.com/desktop/setup/install/windows-install/)
- [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html)

## 2. Start DynamoDB Local and SAM Local

From the repository root, run the helper script (creates Docker network `festiq-net`, persistent volume `festiq-ddb-data`, table `FestiQLocal`, runs `sam validate --lint`, `sam build --use-container`, and starts `sam local start-api` on `http://127.0.0.1:3000`):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\backend\start-aws-local.ps1
```

In a second terminal, seed fixtures through the real `Dynamo` repository adapter (uses `http://127.0.0.1:8001` strictly in `MODE=sam`):

```powershell
Set-Location backend
$env:MODE = 'sam'
$env:TABLE = 'FestiQLocal'
$env:DYNAMODB_ENDPOINT = 'http://127.0.0.1:8001'
$env:AWS_ACCESS_KEY_ID = 'local'
$env:AWS_SECRET_ACCESS_KEY = 'local'
$env:AWS_DEFAULT_REGION = 'us-east-1'
python src/seed.py --dynamodb-local
```

> **Safety guard:** `backend/src/repository.py` refuses any non-local `DYNAMODB_ENDPOINT` in `MODE=sam`, refuses `DYNAMODB_ENDPOINT` overrides in `MODE=aws`, and refuses dummy `local` credentials against managed AWS endpoints.

## 3. Connect the React frontend

Create `frontend/.env.local` (gitignored):

```env
VITE_MODE=sam
VITE_API_URL=http://127.0.0.1:3000
VITE_PUBLIC_ORIGIN=http://127.0.0.1:5173
```

Restart Vite (`npm.cmd run dev` inside `frontend/`). The header environment badge automatically displays **`AWS Local — SAM + DynamoDB Local`** returned by the backend `/health` and queue endpoints (not a hardcoded frontend label).

## 4. Verify DynamoDB persistence & version updates

Check the item version before and after joining a queue or toggling a counter:

```powershell
aws dynamodb get-item `
  --table-name FestiQLocal `
  --endpoint-url http://127.0.0.1:8001 `
  --key file://backend/event-key.json `
  --projection-expression v
```

Run the Playwright E2E check against SAM Local:

```powershell
Set-Location frontend
$env:CHECK_URL = 'http://127.0.0.1:5173'
npm.cmd run e2e
```

## 5. Stop and clean up

- Press `Ctrl+C` in the terminal running `start-aws-local.ps1`.
- Run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\backend\stop-aws-local.ps1
```

To wipe the persistent local DynamoDB volume as well:

```powershell
docker volume rm festiq-ddb-data
```
