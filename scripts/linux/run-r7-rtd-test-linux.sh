#!/usr/bin/env bash

set -uo pipefail

PACKAGE_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
SERVICE_ROOT="$PACKAGE_ROOT/service"
TEST_FILE="$PACKAGE_ROOT/r7-rtd-test-1000x100.xlsx"
NODE="$SERVICE_ROOT/runtime/node"
HOST="127.0.0.1"
PORT="8765"
HEALTH_URL="http://$HOST:$PORT/health"
LOG_DIR="$PACKAGE_ROOT/logs"
TIMESTAMP="$(date '+%Y%m%d-%H%M%S')"
MAIN_LOG="$LOG_DIR/run-$TIMESTAMP.log"
SERVICE_OUT_LOG="$LOG_DIR/service-$TIMESTAMP.out.log"
SERVICE_ERR_LOG="$LOG_DIR/service-$TIMESTAMP.err.log"
SERVICE_PID=""

mkdir -p "$LOG_DIR"

log() {
  local level="$1"
  shift
  local message="$*"
  printf '[%s] [%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$level" "$message" >> "$MAIN_LOG"
  printf '%s\n' "$message"
}

title() {
  printf '\n============================================================\n'
  printf '  %s\n' "$1"
  printf '============================================================\n\n'
}

show_service_error_tail() {
  if [[ -s "$SERVICE_ERR_LOG" ]]; then
    log "ОШИБКА" "Последние строки лога ошибок сервиса:"
    while IFS= read -r line; do
      log "ОШИБКА" "  $line"
    done < <(tail -n 20 "$SERVICE_ERR_LOG")
  fi
}

cleanup() {
  if [[ -n "$SERVICE_PID" ]] && kill -0 "$SERVICE_PID" 2>/dev/null; then
    kill -TERM "$SERVICE_PID" 2>/dev/null || true
    wait "$SERVICE_PID" 2>/dev/null || true
  fi
}

trap cleanup EXIT INT TERM

find_r7_pids() {
  ps -u "$(id -u)" -o pid=,comm=,args= 2>/dev/null | awk '
    $2 ~ /^(DesktopEditors|desktopeditors|editors|editors_helper)$/ ||
    $0 ~ /\/opt\/r7-office\/.*[Dd]esktop[Ee]ditors/ { print $1 }
  ' | sort -u
}

stop_r7_if_needed() {
  local pids
  pids="$(find_r7_pids)"

  if [[ -z "$pids" ]]; then
    log "ИНФО" "Открытые процессы редактора Р7 не найдены. Закрывать нечего."
  else
    title "ВНИМАНИЕ: РЕДАКТОР Р7 БУДЕТ ПЕРЕЗАПУЩЕН"
    log "ВНИМАНИЕ" "Сохраните все нужные документы в Р7 и закройте ненужные файлы."
    log "ВНИМАНИЕ" "После настройки Р7 будет открыт заново с тестовой таблицей."
    log "ИНФО" "Найдены процессы Р7: $(printf '%s' "$pids" | tr '\n' ' ')"
    printf '\n'
    read -r -p "Когда документы сохранены, нажмите ENTER. Для отмены закройте терминал. " _

    while IFS= read -r pid; do
      [[ -n "$pid" ]] && kill -TERM "$pid" 2>/dev/null || true
    done <<< "$pids"

    for _ in {1..10}; do
      [[ -z "$(find_r7_pids)" ]] && break
      sleep 1
    done

    pids="$(find_r7_pids)"
    if [[ -n "$pids" ]]; then
      log "ВНИМАНИЕ" "Р7 не завершился за 10 секунд. Выполняется принудительное закрытие."
      while IFS= read -r pid; do
        [[ -n "$pid" ]] && kill -KILL "$pid" 2>/dev/null || true
      done <<< "$pids"
    fi
  fi

  local proxy_pids
  proxy_pids="$(ps -u "$(id -u)" -o pid=,comm= 2>/dev/null | awk '$2 == "R7RTDServer" { print $1 }')"
  if [[ -n "$proxy_pids" ]]; then
    log "ИНФО" "Закрывается старый процесс R7RTDServer."
    while IFS= read -r pid; do
      [[ -n "$pid" ]] && kill -TERM "$pid" 2>/dev/null || true
    done <<< "$proxy_pids"
  fi
}

find_r7_executable() {
  local candidate
  for candidate in r7-office-desktopeditors r7-office desktopeditors DesktopEditors; do
    if command -v "$candidate" >/dev/null 2>&1; then
      command -v "$candidate"
      return 0
    fi
  done

  for candidate in \
    /opt/r7-office/desktopeditors/DesktopEditors \
    /opt/r7-office/desktopeditors/desktopeditors \
    /opt/r7-office/editors/DesktopEditors; do
    if [[ -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done

  return 1
}

title "Р7 RTD WebSocket: тест для Linux x86_64"
log "ИНФО" "Файл подробного лога: $MAIN_LOG"
log "ИНФО" "Лог вывода сервиса: $SERVICE_OUT_LOG"
log "ИНФО" "Лог ошибок сервиса: $SERVICE_ERR_LOG"
log "ИНФО" "Папка пакета: $PACKAGE_ROOT"
log "ИНФО" "Тестовая таблица: $TEST_FILE"

case "$(uname -m)" in
  x86_64|amd64)
    log "ИНФО" "Архитектура Linux поддерживается: $(uname -m)"
    ;;
  *)
    log "ОШИБКА" "Этот пакет предназначен для Linux x86_64. Обнаружена архитектура: $(uname -m)"
    exit 1
    ;;
esac

if [[ ! -f "$NODE" ]]; then
  log "ОШИБКА" "Встроенный Node.js не найден: $NODE"
  exit 1
fi

if [[ ! -x "$NODE" ]]; then
  chmod u+x "$NODE" 2>/dev/null || true
fi

if [[ ! -x "$NODE" ]]; then
  log "ОШИБКА" "Нет права на запуск встроенного Node.js: $NODE"
  log "ОШИБКА" "Выполните: chmod +x \"$NODE\""
  exit 1
fi

log "ИНФО" "Встроенный Node.js: $($NODE --version 2>&1)"

"$NODE" "$SERVICE_ROOT/scripts/port-check.js" "$HOST" "$PORT" >/dev/null 2>&1
PORT_STATUS=$?
if [[ $PORT_STATUS -eq 10 ]]; then
  log "ОШИБКА" "Порт $PORT уже занят до запуска тестового сервиса."
  log "ОШИБКА" "Закройте прошлое окно теста или завершите программу, занимающую порт $PORT."
  exit 1
elif [[ $PORT_STATUS -ne 0 ]]; then
  log "ОШИБКА" "Не удалось проверить доступность порта $PORT."
  exit 1
else
  log "ИНФО" "Порт $PORT свободен перед запуском сервиса."
fi

if [[ "${R7_RTD_NO_EDITOR:-0}" == "1" ]]; then
  log "ИНФО" "Проверочный режим: процессы Р7 не закрываются."
else
  stop_r7_if_needed
fi

log "ИНФО" "Настраиваются параметры RTD для Р7..."
CONFIG_OUTPUT="$($NODE "$SERVICE_ROOT/scripts/configure-r7-rtd-linux.js" 2>&1)"
CONFIG_STATUS=$?
while IFS= read -r line; do
  [[ -n "$line" ]] && log "ИНФО" "$line"
done <<< "$CONFIG_OUTPUT"
if [[ $CONFIG_STATUS -ne 0 ]]; then
  log "ОШИБКА" "Не удалось настроить параметры RTD для Р7. Таблица не будет открыта."
  exit 1
fi

log "ИНФО" "Запускается тестовый Node.js-сервис..."
(
  cd "$SERVICE_ROOT" || exit 1
  exec "$NODE" src/server.js --config config.rtd.json
) >"$SERVICE_OUT_LOG" 2>"$SERVICE_ERR_LOG" &
SERVICE_PID=$!
log "ИНФО" "Процесс сервиса запущен. PID: $SERVICE_PID"
log "ИНФО" "Ожидаем ответ от $HEALTH_URL"

SERVICE_READY=0
for attempt in {1..20}; do
  if ! kill -0 "$SERVICE_PID" 2>/dev/null; then
    wait "$SERVICE_PID" 2>/dev/null
    SERVICE_EXIT=$?
    log "ОШИБКА" "Процесс сервиса завершился до ответа. Код завершения: $SERVICE_EXIT"
    show_service_error_tail
    exit 1
  fi

  if "$NODE" "$SERVICE_ROOT/scripts/health-check.js" "$HOST" "$PORT"; then
    SERVICE_READY=1
    log "ИНФО" "Сервис запущен и отвечает: $HEALTH_URL"
    break
  fi

  log "ОЖИДАНИЕ" "Сервис пока не отвечает: попытка $attempt из 20."
  sleep 1
done

if [[ $SERVICE_READY -ne 1 ]]; then
  log "ОШИБКА" "Сервис не ответил за отведённое время. Таблица не будет открыта."
  log "ОШИБКА" "Проверьте: $SERVICE_OUT_LOG"
  log "ОШИБКА" "Проверьте: $SERVICE_ERR_LOG"
  show_service_error_tail
  exit 1
fi

if [[ ! -f "$TEST_FILE" ]]; then
  log "ОШИБКА" "Тестовая таблица не найдена: $TEST_FILE"
  exit 1
fi

if [[ "${R7_RTD_NO_EDITOR:-0}" == "1" ]]; then
  log "ИНФО" "Проверка сервиса успешна. Проверочный режим: таблица не открывается."
else
  log "ИНФО" "Проверка сервиса успешна. Открывается тестовая таблица."
  R7_EXECUTABLE="$(find_r7_executable || true)"
  if [[ -n "$R7_EXECUTABLE" ]]; then
    log "ИНФО" "Найден исполняемый файл Р7: $R7_EXECUTABLE"
    "$R7_EXECUTABLE" "$TEST_FILE" >/dev/null 2>&1 &
  elif command -v xdg-open >/dev/null 2>&1; then
    log "ВНИМАНИЕ" "Исполняемый файл Р7 не найден по стандартным путям. Используется системная ассоциация XLSX."
    xdg-open "$TEST_FILE" >/dev/null 2>&1 &
  else
    log "ОШИБКА" "Не найден Р7 и отсутствует команда xdg-open."
    log "ОШИБКА" "Откройте файл вручную в Р7: $TEST_FILE"
  fi
fi

printf '\n'
log "ГОТОВО" "Тестовый сервис работает. Данные в большой таблице могут появляться примерно через 2 минуты."
if [[ "${R7_RTD_AUTO_STOP:-0}" == "1" ]]; then
  log "ИНФО" "Автоматическая проверка завершена. Сервис останавливается."
  cleanup
  SERVICE_PID=""
  exit 0
fi
log "ИНФО" "Не закрывайте этот терминал, пока проверяете таблицу."
printf '\n'
read -r -p "Когда закончите проверку, вернитесь сюда и нажмите ENTER для остановки сервиса. " _
cleanup
SERVICE_PID=""
log "ГОТОВО" "Тестовый сервис остановлен."
