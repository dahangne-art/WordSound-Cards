@echo off
setlocal

title Dancikapian Local
cd /d "%~dp0"

where docker >nul 2>nul
if errorlevel 1 (
  echo.
  echo [Dancikapian] Docker Desktop was not found.
  echo Please install and start Docker Desktop first:
  echo https://www.docker.com/products/docker-desktop/
  echo.
  pause
  exit /b 1
)

docker version >nul 2>nul
if errorlevel 1 (
  echo.
  echo [Dancikapian] Docker Desktop is not running yet.
  echo Please start Docker Desktop, wait until it is ready, then run this file again.
  echo.
  pause
  exit /b 1
)

if "%APP_PORT%"=="" set APP_PORT=3000

echo.
echo [Dancikapian] Starting local app on http://localhost:%APP_PORT%
echo [Dancikapian] Keep this window open while using the app.
echo.

docker compose up --build

echo.
echo [Dancikapian] The app has stopped.
pause
