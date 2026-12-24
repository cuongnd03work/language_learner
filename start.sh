#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [[ ! -f "$ROOT_DIR/.env" ]]; then
  cp "$ROOT_DIR/.env.example" "$ROOT_DIR/.env"
  echo "Created .env from .env.example — edit LLM_BASE_URL / LLM_API_KEY / TTS_PROVIDER as needed."
fi

BACKEND_PORT="${BACKEND_PORT:-$(grep -E '^BACKEND_PORT=' "$ROOT_DIR/.env" | cut -d= -f2- || echo 8010)}"
BACKEND_PORT="${BACKEND_PORT:-8010}"
export BACKEND_PORT

cleanup() {
  echo ""
  echo "Stopping KoriFlow..."
  [[ -n "${BACK_PID:-}" ]] && kill "$BACK_PID" 2>/dev/null || true
  [[ -n "${FRONT_PID:-}" ]] && kill "$FRONT_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting FastAPI backend on http://127.0.0.1:${BACKEND_PORT} ..."
(
  cd "$ROOT_DIR/backend"
  exec .venv/bin/uvicorn main:app --host 127.0.0.1 --port "$BACKEND_PORT" --reload
) &
BACK_PID=$!

echo "Starting Vite frontend on http://localhost:5173 ..."
(
  cd "$ROOT_DIR/frontend"
  exec npm run dev
) &
FRONT_PID=$!

wait "$BACK_PID" "$FRONT_PID"
