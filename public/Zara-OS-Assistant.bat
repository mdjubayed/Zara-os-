@echo off & cls & setlocal
title Zara OS - Assistant Host (Windows Native)
echo ============================================================
echo   ZARA OS HYBRID ASSISTANT CONTROLLER (Windows Native)
echo   Zero Python / Zero Node.js / Built-in Windows Engine
echo ============================================================
set "PS_SCRIPT=%~dp0Zara-OS-Assistant.ps1"
if not exist "%PS_SCRIPT%" (
  echo.
  echo ERROR: Zara-OS-Assistant.ps1 not found in this folder!
  echo Please keep Zara-OS-Assistant.ps1 in the same folder as this .bat file.
  echo.
  pause
  exit /b 1
)
echo Starting local bridge on http://127.0.0.1:3847 ...
powershell -NoProfile -File "%PS_SCRIPT%"
if errorlevel 1 (
  echo.
  echo If PowerShell blocked local scripts, run once in PowerShell:
  echo   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
  echo.
  pause
)
