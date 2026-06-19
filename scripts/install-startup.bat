@echo off
title Install ZeroArc Startup
echo ============================================
echo    Install ZeroArc Windows Startup
echo ============================================
echo.

REM Resolve the project directory (parent of this scripts folder)
pushd "%~dp0.."
set "PROJECT_DIR=%CD%"
popd

echo  Project: %PROJECT_DIR%
echo.

REM Create a shortcut in the user's Startup folder using PowerShell
powershell -ExecutionPolicy Bypass -Command ^
  "$lnk = [Environment]::GetFolderPath('Startup') + '\ZeroArc.lnk';" ^
  "$sc = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk);" ^
  "$sc.TargetPath = '%PROJECT_DIR%\START-ZeroArc.bat';" ^
  "$sc.WorkingDirectory = '%PROJECT_DIR%';" ^
  "$sc.Description = 'ZeroArc AI Assistant';" ^
  "$sc.WindowStyle = 1;" ^
  "$sc.Save();" ^
  "Write-Host '  Done - shortcut created in Startup folder.'"

echo.
echo ============================================
echo  ZeroArc will start automatically
echo  when Windows starts.
echo.
echo  To undo, run: scripts\uninstall-startup.bat
echo ============================================
echo.
pause
