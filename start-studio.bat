@echo off
title Phynex Lyric Studio Launcher
echo ========================================================
echo         Launching Phynex Lyric Studio
echo ========================================================
echo.

cd /d "%~dp0"

echo [1/2] Starting Backend Server (FastAPI on Port 8000)...
start "Phynex Studio - Backend (Port 8000)" cmd /k "cd /d "%~dp0backend" && py -m uvicorn app.main:app --port 8000 --reload"

echo [2/2] Starting Frontend Server (Vite on Port 5173)...
start "Phynex Studio - Frontend (Port 5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev"

timeout /t 3 >nul

echo Opening browser at http://localhost:5173...
start http://localhost:5173

echo.
echo Both servers are running! You can close this launcher window.
timeout /t 5
