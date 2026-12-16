@echo off
setlocal
title Brahmani Milk Dairy, Gundau - Windows Installer Builder

echo =====================================================================
echo   Brahmani Milk Dairy, Gundau - Windows Desktop (.exe) Builder
echo =====================================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Please install Node.js 20 LTS from https://nodejs.org/ and run this script again.
  pause
  exit /b 1
)

echo [1/3] Installing Node.js and Electron dependencies...
call npm install
if %ERRORLEVEL% neq 0 (
  echo.
  echo [ERROR] npm install failed. Please check your internet connection and retry.
  pause
  exit /b 1
)

echo.
echo [2/3] Building Vite production bundle...
call npm run build
if %ERRORLEVEL% neq 0 (
  echo.
  echo [ERROR] Vite production build failed.
  pause
  exit /b 1
)

echo.
echo [3/3] Packaging Windows NSIS Setup (.exe) via electron-builder...
call npx electron-builder --win --publish never
if %ERRORLEVEL% neq 0 (
  echo.
  echo [ERROR] Electron Windows installer build failed.
  pause
  exit /b 1
)

echo.
echo =====================================================================
echo   BUILD COMPLETE!
echo   Your Windows Installer (.exe) is ready in the "release" folder:
echo   %cd%\release
echo =====================================================================
echo.
pause
endlocal
