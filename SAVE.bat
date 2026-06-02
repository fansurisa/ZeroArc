@echo off
cd /d "%~dp0"
echo ============================================
echo   Saving a ZeroArc checkpoint (git commit)
echo ============================================
echo.
git add -A
git commit -m "Save point %date% %time%"
if %errorlevel%==0 (
  echo.
  echo  Saved! You can always come back to this point.
) else (
  echo.
  echo  Nothing new to save since the last checkpoint.
)
echo.
echo  Recent save points:
git log --oneline -5
echo.
pause
