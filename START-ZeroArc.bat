@echo off
title ZeroArc
cd /d "%~dp0"
echo ============================================
echo            Starting ZeroArc...
echo ============================================
echo.

REM --- Safety: make sure no old ZeroArc dev server is still running ---
REM (Two servers sharing the .next cache is what corrupts it.)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":3000" ^| findstr "LISTENING"') do (
  echo  Found something already on port 3000 ^(PID %%p^) - stopping it...
  taskkill /F /T /PID %%p >nul 2>&1
)

REM --- Clean the build cache for a fresh, corruption-free start ---
if exist ".next" (
  echo  Clearing old build cache...
  rmdir /S /Q ".next" >nul 2>&1
)

echo.
echo  On this PC:  http://localhost:3000
echo.
echo  On your phone (same Wi-Fi):
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo     http://%%a:3000
echo.
echo  Keep this window OPEN while using ZeroArc.
echo  Close this window to stop the server.
echo  (First load after launch takes ~10-20s to compile.)
echo ============================================
echo.
call npm run dev
pause
