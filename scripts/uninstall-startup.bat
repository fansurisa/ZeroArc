@echo off
title Uninstall ZeroArc Startup
echo ============================================
echo   Remove ZeroArc Windows Startup
echo ============================================
echo.

set "STARTUP_LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\ZeroArc.lnk"

if exist "%STARTUP_LNK%" (
    del "%STARTUP_LNK%"
    echo  Startup shortcut removed.
    echo.
    echo ============================================
    echo  ZeroArc will no longer start
    echo  automatically with Windows.
    echo ============================================
) else (
    echo  No ZeroArc startup shortcut was found.
    echo  Nothing to remove.
)
echo.
pause
