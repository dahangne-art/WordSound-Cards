#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo
  echo "[Dancikapian] Docker Desktop was not found."
  echo "Please install and start Docker Desktop first:"
  echo "https://www.docker.com/products/docker-desktop/"
  echo
  read -r -p "Press Enter to close..."
  exit 1
fi

if ! docker version >/dev/null 2>&1; then
  echo
  echo "[Dancikapian] Docker Desktop is not running yet."
  echo "Please start Docker Desktop, wait until it is ready, then run this file again."
  echo
  read -r -p "Press Enter to close..."
  exit 1
fi

export APP_PORT="${APP_PORT:-3000}"

echo
echo "[Dancikapian] Starting local app on http://localhost:${APP_PORT}"
echo "[Dancikapian] Keep this window open while using the app."
echo

docker compose up --build

echo
echo "[Dancikapian] The app has stopped."
read -r -p "Press Enter to close..."
