@echo off
title ZeroArc
cd /d "%~dp0"

REM ============================================
REM  CONFIG: Set to 0 to disable auto-open browser
REM ============================================
set AUTO_OPEN_BROWSER=1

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

REM --- Check for Ollama (optional local LLM) ---
where ollama >nul 2>&1
if %errorlevel% equ 0 (
  echo  [Ollama] Ollama CLI found.
  echo  [Ollama] Local LLM mode requires Ollama running at http://localhost:11434
  echo  [Ollama] If not already running, start Ollama in another terminal.
) else (
  echo  [Ollama] Ollama not found on PATH. Local LLM mode will not work.
  echo  [Ollama] Install from: https://ollama.com
)
echo.

REM --- Auto-open browser when server is ready ---
if "%AUTO_OPEN_BROWSER%"=="1" (
    echo  Waiting for server to be ready before opening browser...
    start "" /B powershell -Command "$max=60; $n=0; while($n -lt $max){try{$r=Invoke-WebRequest -Uri 'http://localhost:3000' -TimeoutSec 2 -UseBasicParsing;if($r.StatusCode -eq 200){Start-Process 'http://localhost:3000';exit}}catch{};$n++;Start-Sleep -Seconds 2}" >nul 2>&1
)

call npm run dev
pause
