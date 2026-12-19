$ErrorActionPreference = 'Continue'
if (Get-Command docker -ErrorAction SilentlyContinue) {
    docker stop festiq-ddb 2>$null | Out-Null
    Write-Host 'Stopped festiq-ddb container (volume festiq-ddb-data preserved).'
} else {
    Write-Host 'Docker is not installed; nothing to stop.'
}
Write-Host 'Stop SAM Local with Ctrl+C in the terminal running start-aws-local.ps1.'
Write-Host 'To delete persisted local DynamoDB data: docker volume rm festiq-ddb-data'
