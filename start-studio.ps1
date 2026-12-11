# Phynex Lyric Studio — Windows PowerShell Launcher
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "         Launching Phynex Lyric Studio" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""

$rootDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "[1/2] Starting Backend Server (FastAPI on Port 8000)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$rootDir\backend'; py -m uvicorn app.main:app --port 8000 --reload"

Write-Host "[2/2] Starting Frontend Server (Vite on Port 5173)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$rootDir\frontend'; npm run dev"

Start-Sleep -Seconds 3

Write-Host "Opening browser at http://localhost:5173..." -ForegroundColor Green
Start-Process "http://localhost:5173"

Write-Host "Both servers launched successfully!" -ForegroundColor Green
