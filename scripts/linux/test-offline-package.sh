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
unzip -q "$ZIP_PATH" -d "$TEST_ROOT"
cd "$TEST_ROOT"

printf 'Папка проверки: %s\n' "$TEST_ROOT"
printf 'Права сценария запуска: %s\n' "$(stat -c '%a' RUN_R7_RTD_TEST.sh)"
printf 'Права встроенного Node.js: %s\n' "$(stat -c '%a' service/runtime/node)"
printf 'Версия встроенного Node.js: %s\n' "$(service/runtime/node --version)"

HOME="$TEST_ROOT/home" R7_RTD_NO_EDITOR=1 R7_RTD_AUTO_STOP=1 bash ./RUN_R7_RTD_TEST.sh

test -f "$TEST_ROOT/home/.config/R7/editor/R7RTD_settings.json"
test -f "$TEST_ROOT/home/.local/share/r7-office/editors/data/R7RTD_settings.json"
grep -Fq '"listenPort": 8766' "$TEST_ROOT/home/.config/R7/editor/R7RTD_settings.json"
grep -Fq '"ReadTime_ms": 2000' "$TEST_ROOT/home/.config/R7/editor/R7RTD_settings.json"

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
timeout 7s ./runtime/node scripts/probe.js \
  > "$TEST_ROOT/probe.out.log" \
  2> "$TEST_ROOT/probe.err.log"
PROBE_STATUS=$?
set -e

if [[ $PROBE_STATUS -ne 0 && $PROBE_STATUS -ne 124 ]]; then
  printf 'Ошибка: проверочный клиент завершился с кодом %s.\n' "$PROBE_STATUS" >&2
  exit 1
fi

grep -Fq 'Подключение к ws://127.0.0.1:8765 выполнено' "$TEST_ROOT/probe.out.log"
grep -Fq '"hash"' "$TEST_ROOT/probe.out.log"
grep -Fq '"value"' "$TEST_ROOT/probe.out.log"
test ! -s "$TEST_ROOT/probe.err.log"

cleanup
SERVICE_PID=""

printf 'Проверка Linux-пакета завершена успешно.\n'
printf 'Результаты сохранены: %s\n' "$TEST_ROOT"
