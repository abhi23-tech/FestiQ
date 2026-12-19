$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

foreach ($tool in @('docker', 'sam', 'aws')) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "Required tool '$tool' is not installed or not on PATH. See docs/AWS-LOCAL.md."
    }
}

$env:AWS_ACCESS_KEY_ID = 'local'
$env:AWS_SECRET_ACCESS_KEY = 'local'
$env:AWS_DEFAULT_REGION = 'us-east-1'
$env:AWS_EC2_METADATA_DISABLED = 'true'
$env:SAM_CLI_TELEMETRY = '0'

# Ensure isolated Docker network and persistent volume exist
docker network inspect festiq-net 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    docker network create festiq-net | Out-Null
}
docker volume inspect festiq-ddb-data 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    docker volume create festiq-ddb-data | Out-Null
}
# Ensure non-root dynamodblocal user (UID 1000) can write to the named volume
docker run --rm -u 0 --entrypoint /bin/sh -v festiq-ddb-data:/data public.ecr.aws/sam/build-python3.12:latest-x86_64 -c "chown -R 1000:1000 /data" 2>$null | Out-Null

# Start DynamoDB Local if not already running
$running = docker ps --filter "name=^/festiq-ddb$" --format "{{.Names}}"
if (-not $running) {
    docker run --rm -d --name festiq-ddb --network festiq-net `
        -p 127.0.0.1:8001:8000 `
        -v festiq-ddb-data:/home/dynamodblocal/data `
        amazon/dynamodb-local -jar DynamoDBLocal.jar -dbPath /home/dynamodblocal/data -sharedDb | Out-Null
    Start-Sleep -Seconds 2
}

# Create table if missing
aws dynamodb describe-table --endpoint-url http://127.0.0.1:8001 --table-name FestiQLocal 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    aws dynamodb create-table `
        --endpoint-url http://127.0.0.1:8001 `
        --table-name FestiQLocal `
        --attribute-definitions AttributeName=pk,AttributeType=S `
        --key-schema AttributeName=pk,KeyType=HASH `
        --billing-mode PAY_PER_REQUEST | Out-Null
}

# Prepare local.json from local.example.json using generated .demo-password
if (-not (Test-Path .demo-password)) {
    throw "Run backend/start.ps1 once first to generate backend/.demo-password."
}
$local = Get-Content local.example.json -Raw | ConvertFrom-Json
$local.QueueFunction.DEMO_PASSWORD = (Get-Content .demo-password -Raw).Trim()
$local.QueueFunction.DYNAMODB_ENDPOINT = 'http://festiq-ddb:8000'
$local | ConvertTo-Json -Depth 5 | Set-Content local.json -Encoding ascii

# Validate, build inside Lambda container, and start API Gateway local emulation
sam validate --lint --region us-east-1
sam build --use-container
Write-Host 'Starting SAM Local API on http://127.0.0.1:3000 backed by DynamoDB Local (festiq-ddb:8000)'
sam local start-api --env-vars local.json --docker-network festiq-net --host 127.0.0.1 --port 3000 `
    --parameter-overrides Mode=sam DynamoDbEndpoint=http://festiq-ddb:8000 Origin=http://127.0.0.1:5173
