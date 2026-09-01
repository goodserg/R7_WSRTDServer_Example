#!/usr/bin/env bash

set -euo pipefail

ZIP_PATH="${1:?Укажите путь к ZIP-пакету.}"
TEST_ROOT="${2:-$HOME/r7-rtd-package-test-$(date +%Y%m%d-%H%M%S)}"
SERVICE_PID=""

cleanup() {
  if [[ -n "$SERVICE_PID" ]] && kill -0 "$SERVICE_PID" 2>/dev/null; then
    kill -TERM "$SERVICE_PID" 2>/dev/null || true
    wait "$SERVICE_PID" 2>/dev/null || true
  fi
}

trap cleanup EXIT INT TERM

mkdir -p "$TEST_ROOT/home"
mkdir -p "$TEST_ROOT/home/.R7/editor"
cat > "$TEST_ROOT/home/.R7/editor/R7RTD_settings.json" <<'JSON'
{
  "RTDserverHost": "localhost",
  "RTDserverPort": 50251,
  "ReadTime_ms": 3000,
  "listenHost": "localhost",
  "listenPort": 1234,
  "useJSONtoRTD": false
}
JSON
unzip -q "$ZIP_PATH" -d "$TEST_ROOT"
cd "$TEST_ROOT"

printf 'Папка проверки: %s\n' "$TEST_ROOT"
printf 'Права сценария запуска: %s\n' "$(stat -c '%a' RUN_R7_RTD_TEST.sh)"
printf 'Права встроенного Node.js: %s\n' "$(stat -c '%a' service/runtime/node)"
printf 'Версия встроенного Node.js: %s\n' "$(service/runtime/node --version)"

HOME="$TEST_ROOT/home" R7_RTD_NO_EDITOR=1 R7_RTD_AUTO_STOP=1 bash ./RUN_R7_RTD_TEST.sh

test -f "$TEST_ROOT/home/.R7/editor/R7RTD_settings.json"
grep -Fq '"RTDserverHost": "127.0.0.1"' "$TEST_ROOT/home/.R7/editor/R7RTD_settings.json"
grep -Fq '"RTDserverPort": 8765' "$TEST_ROOT/home/.R7/editor/R7RTD_settings.json"
grep -Fq '"listenPort": 8766' "$TEST_ROOT/home/.R7/editor/R7RTD_settings.json"
grep -Fq '"ReadTime_ms": 2000' "$TEST_ROOT/home/.R7/editor/R7RTD_settings.json"
grep -Fq '"useJSONtoRTD": true' "$TEST_ROOT/home/.R7/editor/R7RTD_settings.json"
find "$TEST_ROOT/home/.R7/editor" -maxdepth 1 -type f -name 'R7RTD_settings.json.bak-linux-*' | grep -q .

cd service
./runtime/node src/server.js --config config.rtd.json \
  > "$TEST_ROOT/protocol-service.out.log" \
  2> "$TEST_ROOT/protocol-service.err.log" &
SERVICE_PID=$!

READY=0
for _ in {1..20}; do
  if ./runtime/node scripts/health-check.js 127.0.0.1 8765; then
    READY=1
    break
  fi
  sleep 0.25
done

if [[ $READY -ne 1 ]]; then
  printf 'Ошибка: сервис не ответил на проверку /health.\n' >&2
  exit 1
fi

set +e
./runtime/node scripts/wait-for-r7-client.js 127.0.0.1 8765 1 \
  > "$TEST_ROOT/no-editor-status.out.log" \
  2> "$TEST_ROOT/no-editor-status.err.log"
NO_EDITOR_STATUS=$?
set -e

if [[ $NO_EDITOR_STATUS -ne 20 ]]; then
  printf 'Ошибка: до запуска probe ожидался код отсутствия клиента 20, получен %s.\n' "$NO_EDITOR_STATUS" >&2
  exit 1
fi

set +e
timeout 7s ./runtime/node scripts/probe.js \
  > "$TEST_ROOT/probe.out.log" \
  2> "$TEST_ROOT/probe.err.log" &
PROBE_PID=$!

./runtime/node scripts/wait-for-r7-client.js 127.0.0.1 8765 10 \
  > "$TEST_ROOT/r7-client-status.out.log" \
  2> "$TEST_ROOT/r7-client-status.err.log"
R7_CLIENT_STATUS=$?

wait "$PROBE_PID"
PROBE_STATUS=$?
set -e

if [[ $R7_CLIENT_STATUS -ne 0 ]]; then
  printf 'Ошибка: контрольный WebSocket-клиент не подтверждён, код %s.\n' "$R7_CLIENT_STATUS" >&2
  exit 1
fi

if [[ $PROBE_STATUS -ne 0 && $PROBE_STATUS -ne 124 ]]; then
  printf 'Ошибка: проверочный клиент завершился с кодом %s.\n' "$PROBE_STATUS" >&2
  exit 1
fi

grep -Fq 'Подключение к ws://127.0.0.1:8765 выполнено' "$TEST_ROOT/probe.out.log"
grep -Fq 'Получен запрос WebSocket Upgrade' "$TEST_ROOT/protocol-service.out.log"
grep -Fq '"hash"' "$TEST_ROOT/probe.out.log"
grep -Fq '"value"' "$TEST_ROOT/probe.out.log"
grep -Fq 'Р7 подключился: соединений' "$TEST_ROOT/r7-client-status.out.log"
test ! -s "$TEST_ROOT/probe.err.log"

cleanup
SERVICE_PID=""

printf 'Проверка Linux-пакета завершена успешно.\n'
printf 'Результаты сохранены: %s\n' "$TEST_ROOT"
