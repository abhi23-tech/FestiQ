$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:MODE = 'demo'
$pyCmd = $null
if (Get-Command py -ErrorAction SilentlyContinue) {
    $null = & py --version 2>$null
    if ($LASTEXITCODE -eq 0) { $pyCmd = 'py' }
}
if (-not $pyCmd -and (Get-Command python -ErrorAction SilentlyContinue)) {
    $pyCmd = 'python'
}
if (-not $pyCmd) {
    throw 'Python 3.12+ not found on PATH.'
}
if (!(Test-Path .demo-password)) {
    & $pyCmd -c "import secrets,pathlib; pathlib.Path('.demo-password').write_text(secrets.token_urlsafe(12))"
}
$env:DEMO_PASSWORD = (Get-Content .demo-password -Raw).Trim()
Write-Host 'API on http://127.0.0.1:8787. Read backend/.demo-password for local login.'
& $pyCmd src/local.py