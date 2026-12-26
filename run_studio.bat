@echo off
title AI Print Studio
cd /d "%~dp0"

:: Run this workspace on its dedicated port so an older Vite instance cannot be opened accidentally.
start "AI Print Studio - Vite" cmd /k "cd /d ""%~dp0"" && npm run dev -- --host 127.0.0.1 --port 5174 --strictPort"

:: Wait for the current workspace to become available before opening it.
for /l %%i in (1,1,30) do (
  powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5174' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; exit 1" >nul 2>&1
  if not errorlevel 1 goto :open
  timeout /t 1 /nobreak >nul
)
echo Could not start AI Print Studio on http://127.0.0.1:5174.
echo Check the Vite terminal for errors, then press any key to close this window.
pause >nul
exit /b 1

:open
start "" "http://127.0.0.1:5174"
echo AI Print Studio is running from:
echo %~dp0
echo URL: http://127.0.0.1:5174
