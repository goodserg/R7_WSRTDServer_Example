#!/usr/bin/env bash

set -euo pipefail

REPO_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
TEST_ROOT="${1:-${TMPDIR:-/tmp}/r7-rtd-status-smoke}"
SERVER_PID=""
PROBE_PID=""
GRPC_PID=""

cleanup() {
  if [[ -n "$PROBE_PID" ]] && kill -0 "$PROBE_PID" 2>/dev/null; then
    kill -TERM "$PROBE_PID" 2>/dev/null || true
    wait "$PROBE_PID" 2>/dev/null || true
  fi
  if [[ -n "$GRPC_PID" ]] && kill -0 "$GRPC_PID" 2>/dev/null; then
    kill -TERM "$GRPC_PID" 2>/dev/null || true
    wait "$GRPC_PID" 2>/dev/null || true
  fi
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill -TERM "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}

trap cleanup EXIT INT TERM

mkdir -p "$TEST_ROOT"
cd "$REPO_ROOT"
export NODE_PATH="$REPO_ROOT/vendor"

node src/server.js --config config.rtd.json \
  > "$TEST_ROOT/server.out.log" \
  2> "$TEST_ROOT/server.err.log" &
SERVER_PID=$!

READY=0
for _ in {1..20}; do
  if node scripts/linux/health-check.js 127.0.0.1 8765; then
    READY=1
    break
  fi
  sleep 0.25
done

if [[ $READY -ne 1 ]]; then
  printf 'Ошибка: сервис не ответил на /health.\n' >&2
  exit 1
fi

set +e
node scripts/linux/wait-for-r7-client.js 127.0.0.1 8765 1
NO_CLIENT_STATUS=$?
set -e
if [[ $NO_CLIENT_STATUS -ne 20 ]]; then
  printf 'Ошибка: без клиента ожидался код 20, получен %s.\n' "$NO_CLIENT_STATUS" >&2
  exit 1
fi

node scripts/linux/test-grpc-rtd.js 127.0.0.1 8765 \
  > "$TEST_ROOT/grpc.out.log" \
  2> "$TEST_ROOT/grpc.err.log" &
GRPC_PID=$!

node scripts/linux/wait-for-r7-client.js 127.0.0.1 8765 10
wait "$GRPC_PID"
GRPC_PID=""

set +e
timeout 7s node scripts/probe.js \
  > "$TEST_ROOT/probe.out.log" \
  2> "$TEST_ROOT/probe.err.log" &
PROBE_PID=$!
set -e

node scripts/linux/wait-for-r7-client.js 127.0.0.1 8765 10

set +e
wait "$PROBE_PID"
PROBE_STATUS=$?
set -e
PROBE_PID=""

if [[ $PROBE_STATUS -ne 0 && $PROBE_STATUS -ne 124 ]]; then
  printf 'Ошибка: probe завершился с кодом %s.\n' "$PROBE_STATUS" >&2
  exit 1
fi

grep -Fq 'addVariables' "$TEST_ROOT/server.out.log"
grep -Fq 'Получен запрос WebSocket Upgrade' "$TEST_ROOT/server.out.log"
grep -Fq 'Подключен внешний gRPC-клиент Р7' "$TEST_ROOT/server.out.log"
grep -Fq 'Проверка gRPC h2c-протокола Р7 завершена успешно' "$TEST_ROOT/grpc.out.log"
grep -Fq '"hash"' "$TEST_ROOT/probe.out.log"
grep -Fq '"value"' "$TEST_ROOT/probe.out.log"
test ! -s "$TEST_ROOT/server.err.log"
test ! -s "$TEST_ROOT/probe.err.log"
test ! -s "$TEST_ROOT/grpc.err.log"

printf 'Проверка /status и ожидания клиента завершена успешно.\n'
