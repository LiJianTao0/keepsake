@echo off
setlocal
title Keepsake
cd /d "%~dp0"

where powershell >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [error] PowerShell was not found on this computer.
  echo          Keepsake needs Windows PowerShell to start the local preview server.
  echo.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" %*
if errorlevel 1 (
  echo.
  echo  [error] Keepsake failed to start. Please read the message above.
  echo.
  pause
)
endlocal
