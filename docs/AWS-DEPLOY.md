# AWS verification and optional deployment

The `festiq` backend stack was deployed to **`ap-south-1` (Mumbai)** on **2026-12-19** with explicit approval (see the recorded commands and outputs at the bottom of this file). Amplify HTTPS frontend hosting and Cognito staff account creation remain pending.

## Local Lambda rehearsal

Install Docker Desktop with Linux containers, AWS CLI v2 and AWS SAM CLI. Confirm Docker is running. Use a new PowerShell session in backend with disposable dummy credentials. Keep all CLI data calls explicitly pointed at localhost. The port differs from the starter on 8000.

~~~powershell
docker version
sam --version
$env:AWS_ACCESS_KEY_ID='local'
$env:AWS_SECRET_ACCESS_KEY='local'
$env:AWS_DEFAULT_REGION='us-east-1'
$env:AWS_EC2_METADATA_DISABLED='true'
$env:SAM_CLI_TELEMETRY='0'
docker run --rm -d --name festiq-ddb -p 127.0.0.1:8001:8000 amazon/dynamodb-local -jar DynamoDBLocal.jar -inMemory -sharedDb
aws dynamodb create-table --endpoint-url http://127.0.0.1:8001 --table-name FestiQLocal --attribute-definitions AttributeName=pk,AttributeType=S --key-schema AttributeName=pk,KeyType=HASH --billing-mode PAY_PER_REQUEST
sam validate --region us-east-1
sam build --use-container
$local = Get-Content local.example.json -Raw | ConvertFrom-Json
$local.QueueFunction.DEMO_PASSWORD = (Get-Content .demo-password -Raw).Trim()
$local | ConvertTo-Json | Set-Content local.json -Encoding ascii
sam local start-api --env-vars local.json --host 127.0.0.1 --port 3000
~~~

Run start.ps1 once first to generate .demo-password. Docker Desktop must allow the Lambda container to reach host.docker.internal:8001. If that host cannot reach loopback, attach both containers to an isolated Docker network with docker network create festiq-net, add --network festiq-net to docker run and --docker-network festiq-net to SAM, then use http://festiq-ddb:8000 in the local branch of repository.py and rebuild. Never point local mode at a cloud table.

In frontend set VITE_API_URL=http://127.0.0.1:3000 and VITE_MODE=demo in .env.local and restart Vite. Visit http://127.0.0.1:3000/stalls to initialize the in-memory event. Verify three stalls with waits of 12, 5 and 8. Rehearse README steps and confirm the item version changes with the command below. Never print the full event on camera.

~~~powershell
aws dynamodb get-item --table-name FestiQLocal --endpoint-url http://127.0.0.1:8001 --key file://event-key.json --projection-expression v
~~~

Stop SAM with Ctrl+C and run docker stop festiq-ddb to discard this temporary database. Close the dummy credentials terminal. Restore the original Vite URL. See [SAM local HTTP testing](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-local-start-api.html) and [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html).

## Optional live path after explicit approval

1. Verify the account, organization restrictions and available services in your chosen region. Check Mumbai ap-south-1 first for Pune. Review credits and expiry in Billing, then estimate cost with the [AWS calculator](https://calculator.aws/). Count visible clients × visible seconds / 8 plus mutations, API Gateway requests, Lambda duration, DynamoDB consistent reads and whole-item writes, Cognito users, log ingestion, Amplify build minutes, hosting, transfer and artifact storage. Configure [budget alerts](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html) before provisioning. Notifications can be delayed and do not cap spending.
2. Use a separate authorized account session. Review backend/template.yaml, dependency versions, runtime support, IAM, retention and public abuse limits. Keep backend/src free of local data. Run sam validate and sam build --use-container in backend, then sam deploy --guided --confirm-changeset. Choose stack festiq, set Origin to the exact site HTTPS origin without trailing slash, leave Assignments as {} initially, and review the change set before execution. Never deploy local.json or demo mode. Production initializes empty lines with stall metadata.
3. Record Pool, ClientId and ApiUrl outputs. In Cognito create staff accounts with invitations suppressed. Complete first-time password setup privately using an approved admin workflow. The UI handles direct password login only. Configure Assignments on a reviewed stack update as a JSON string mapping immutable user sub values to pizza, cocoa, photo or admin, for example {"<vendor-sub>":"pizza","<admin-sub>":"admin"}. Lambda checks signature, issuer, expiry, access use, client and assignment. Revoke access by removing mappings. Do not put passwords or access tokens in build settings.
4. In Amplify Hosting choose frontend as the app root and Node 22.12+ with npm ci then npm run build. Publish dist/**/* relative to that root. Alternatively upload only the built dist contents after approval. Set VITE_MODE=aws, VITE_REGION to the pool region, VITE_CLIENT to ClientId, VITE_API_URL to ApiUrl without trailing slash and VITE_PUBLIC_ORIGIN to the final HTTPS site origin. Configure a [200 SPA rewrite](https://docs.aws.amazon.com/amplify/latest/userguide/redirect-rewrite-examples.html) to /index.html for extensionless routes while preserving JS, CSS and PNG files. Match the Origin parameter and rebuild if the domain changes.
5. Smoke-test unauthenticated staff denial, real login, wrong-stall denial, guest join/refresh, two counters, another guest, phone QR confirmation, completion, admin totals, pause and CORS. Monitor errors and billing. Live mode has no fixture reset. Do not claim live verification until these checks succeed.
6. After authorization for cleanup, export any wanted data, remove Amplify branches, domains and app, run sam delete --stack-name festiq --region <region> with the actual region substituted, and inspect CloudFormation for retained resources. Verify table, pool, log group, functions, API, artifact buckets and related charges. Delete only identified project artifacts. Review alerts and billing again later.

## Exact Deployment Commands Used (`ap-south-1`, 2026-12-19)

No credentials or secrets are recorded below. The `festiq` backend stack is deployed in **`ap-south-1` (Mumbai)**.

### 1. Check AWS CLI profile, account identity, and existing stack

```powershell
$aws = "C:\Program Files\Amazon\AWSCLIV2\aws.exe"
& $aws configure list --no-cli-pager
& $aws sts get-caller-identity --no-cli-pager
& $aws cloudformation describe-stacks --stack-name festiq --region ap-south-1 --no-cli-pager
```

### 2. Validate and build Lambda container package

```powershell
$env:PATH = "C:\Program Files\Docker\Docker\resources\bin;C:\Program Files\Amazon\AWSSAMCLI\bin;" + $env:PATH
$env:SAM_CLI_TELEMETRY = '0'
Set-Location "c:\Users\abhij\Downloads\FestiQ\backend"
sam validate --lint --region us-east-1
sam build --use-container
```

### 3. Deploy backend stack (`festiq`) to `ap-south-1`

```powershell
$env:PATH = "C:\Program Files\Docker\Docker\resources\bin;C:\Program Files\Amazon\AWSSAMCLI\bin;C:\Program Files\Amazon\AWSCLIV2;" + $env:PATH
$env:SAM_CLI_TELEMETRY = '0'
Set-Location "c:\Users\abhij\Downloads\FestiQ\backend"
sam deploy --stack-name festiq --region ap-south-1 --resolve-s3 --capabilities CAPABILITY_IAM --no-confirm-changeset --no-fail-on-empty-changeset --parameter-overrides 'Mode=aws' 'Origin=http://127.0.0.1:5173' 'Assignments={}'
```

Recorded stack outputs:
- `ApiUrl`: `https://737lnua8zh.execute-api.ap-south-1.amazonaws.com`
- `TableName`: `festiq-EventTable-SGO8P8UZ5ZK2`
- `Pool`: `ap-south-1_PKfVIPJhz`
- `ClientId`: `1etpflkdr7regptr5qn4p30fqm`

### 4. Smoke-test the deployed API and verify DynamoDB item creation

```powershell
$py = 'C:\Users\abhij\AppData\Local\Programs\Python\Python314\python.exe'
$aws = 'C:\Program Files\Amazon\AWSCLIV2\aws.exe'
$env:AWS_PAGER = ''

# Verified:
# - GET /health          -> 200 (label: "AWS Cloud", storage: "dynamodb")
# - GET /stalls          -> 200 (3 stalls: pizza, cocoa, photo; empty initial queues)
# - POST /sessions/demo  -> 403 ("Demo disabled")
# - GET /admin/analytics -> 401 ("Sign in again")
& $aws dynamodb get-item `
  --table-name festiq-EventTable-SGO8P8UZ5ZK2 `
  --region ap-south-1 `
  --key file://c:/Users/abhij/Downloads/FestiQ/backend/event-key.json `
  --projection-expression v `
  --no-cli-pager
# Returned: v = 1
```

### 5. Update CORS `Origin` & Cognito `Assignments` later (once Amplify + staff users exist)

```powershell
Set-Location "c:\Users\abhij\Downloads\FestiQ\backend"
sam deploy --stack-name festiq --region ap-south-1 --resolve-s3 --capabilities CAPABILITY_IAM --no-confirm-changeset --parameter-overrides "Mode=aws" "Origin=https://<your-amplify-domain>" "Assignments={`"<vendor-sub>`":`"pizza`",`"<admin-sub>`":`"admin`"}"
```

### 6. Tear down / cleanup after judging

```powershell
sam delete --stack-name festiq --region ap-south-1
```
