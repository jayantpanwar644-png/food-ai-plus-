# FoodBridge AI — Windows Local Development Starter
# Run from inside FoodBridge-AI-Final/
param(
  [int]$BackendPort = 8000,
  [int]$FrontendPort = 5173
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

if (-not (Test-Path "$root\backend\.env")) {
  Copy-Item "$root\backend\.env.example" "$root\backend\.env"
  Write-Host "[setup] Created backend\.env from .env.example — update DATABASE_URL, JWT_SECRET_KEY, and ADMIN_PASSWORD before production use." -ForegroundColor Yellow
}

if (-not (Test-Path "$root\backend\.venv\Scripts\python.exe")) {
  Write-Host "[setup] Creating Python 3.13 virtual environment..." -ForegroundColor Cyan
  py -3.13 -m venv "$root\backend\.venv"
  & "$root\backend\.venv\Scripts\python.exe" -m pip install -r "$root\backend\requirements.txt"
}

if (-not (Test-Path "$root\frontend\node_modules")) {
  Write-Host "[setup] Installing frontend dependencies..." -ForegroundColor Cyan
  Push-Location "$root\frontend"
  npm.cmd install
  Pop-Location
}

Write-Host "[db] Running Alembic migrations and admin bootstrap..." -ForegroundColor Cyan
Push-Location "$root\backend"
& ".\.venv\Scripts\alembic.exe" upgrade head
& ".\.venv\Scripts\python.exe" -m app.seed
Pop-Location

Write-Host "[start] Launching Backend on http://127.0.0.1:$BackendPort (Docs: /docs)" -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$root\backend'; .\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port $BackendPort"

Write-Host "[start] Launching Frontend on http://127.0.0.1:$FrontendPort" -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$root\frontend'; `$env:VITE_API_BASE_URL='http://127.0.0.1:$BackendPort/api'; npm.cmd run dev -- --port $FrontendPort"
