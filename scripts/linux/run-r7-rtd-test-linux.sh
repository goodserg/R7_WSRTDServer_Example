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
EDITOR_OUT_LOG="$LOG_DIR/editor-$TIMESTAMP.out.log"
EDITOR_ERR_LOG="$LOG_DIR/editor-$TIMESTAMP.err.log"
CLIENT_WAIT_SECONDS="${R7_RTD_CLIENT_WAIT_SECONDS:-120}"
SERVICE_PID=""
R7_EXECUTABLE=""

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
    $0 ~ /r7-office-desktopeditors/ ||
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
  proxy_pids="$(ps -u "$(id -u)" -o pid=,comm=,args= 2>/dev/null | awk 'tolower($0) ~ /r7rtdserver/ { print $1 }')"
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

launch_r7() {
  R7_EXECUTABLE="$(find_r7_executable || true)"
  if [[ -n "$R7_EXECUTABLE" ]]; then
    log "ИНФО" "Найден исполняемый файл Р7: $R7_EXECUTABLE"
    "$R7_EXECUTABLE" "$TEST_FILE" >"$EDITOR_OUT_LOG" 2>"$EDITOR_ERR_LOG" &
    log "ИНФО" "Команда запуска Р7 отправлена. PID запускающего процесса: $!"
    return 0
  fi

  if command -v xdg-open >/dev/null 2>&1; then
    log "ВНИМАНИЕ" "Исполняемый файл Р7 не найден по стандартным путям. Используется системная ассоциация XLSX."
    xdg-open "$TEST_FILE" >"$EDITOR_OUT_LOG" 2>"$EDITOR_ERR_LOG" &
    log "ИНФО" "Команда xdg-open отправлена. PID запускающего процесса: $!"
    return 0
  fi

  log "ОШИБКА" "Не найден Р7 и отсутствует команда xdg-open."
  log "ОШИБКА" "Откройте файл вручную в Р7: $TEST_FILE"
  return 1
}

stop_test_r7_for_reconfiguration() {
  local pids
  pids="$(find_r7_pids)"
  if [[ -z "$pids" ]]; then
    return 0
  fi

  log "ИНФО" "После первого запуска найден новый файл настроек. Р7 автоматически перезапускается один раз."
  while IFS= read -r pid; do
    [[ -n "$pid" ]] && kill -TERM "$pid" 2>/dev/null || true
  done <<< "$pids"

  for _ in {1..10}; do
    [[ -z "$(find_r7_pids)" ]] && return 0
    sleep 1
  done

  pids="$(find_r7_pids)"
  while IFS= read -r pid; do
    [[ -n "$pid" ]] && kill -KILL "$pid" 2>/dev/null || true
  done <<< "$pids"
}

log_file_tail() {
  local label="$1"
  local file_path="$2"

  if [[ -s "$file_path" ]]; then
    log "ДИАГНОСТИКА" "$label: $file_path"
    while IFS= read -r line; do
      log "ДИАГНОСТИКА" "  $line"
    done < <(tail -n 30 "$file_path")
  else
    log "ДИАГНОСТИКА" "$label пуст или не создан: $file_path"
  fi
}

loaded_r7_settings_files() {
  grep -hEo 'Read config file [^[:space:]]*R7RTD_settings\.json' \
    "$EDITOR_OUT_LOG" "$EDITOR_ERR_LOG" 2>/dev/null \
    | sed 's/^Read config file //' \
    | sort -u
}

r7_proxy_crash_marker() {
  grep -hm1 -E 'corrupted double-linked list|double free|malloc\(\):|free\(\):|Segmentation fault|Aborted' \
    "$EDITOR_OUT_LOG" "$EDITOR_ERR_LOG" 2>/dev/null || true
}

local_add_variables_count() {
  grep -hc 'cmd:  addVariables' "$EDITOR_OUT_LOG" "$EDITOR_ERR_LOG" 2>/dev/null \
    | awk '{ total += $1 } END { print total + 0 }'
}

write_r7_diagnostics() {
  title "ДИАГНОСТИКА: Р7 НЕ ПОДКЛЮЧИЛСЯ К RTD-СЕРВИСУ"
  log "ДИАГНОСТИКА" "Система: $(uname -a)"
  if [[ -r /etc/os-release ]]; then
    log "ДИАГНОСТИКА" "ОС: $(tr '\n' ' ' < /etc/os-release)"
  fi

  log "ДИАГНОСТИКА" "Исполняемый файл Р7: ${R7_EXECUTABLE:-не определён}"
  if command -v dpkg-query >/dev/null 2>&1 && [[ -n "$R7_EXECUTABLE" ]]; then
    local package_name
    package_name="$(dpkg-query -S "$R7_EXECUTABLE" 2>/dev/null | head -n 1 | cut -d: -f1 || true)"
    if [[ -n "$package_name" ]]; then
      log "ДИАГНОСТИКА" "Пакет Р7: $(dpkg-query -W -f='${Package} ${Version} ${Architecture}' "$package_name" 2>/dev/null || printf '%s' "$package_name")"
    fi
  fi

  log "ДИАГНОСТИКА" "Процессы редактора и RTD:"
  while IFS= read -r line; do
    [[ -n "$line" ]] && log "ДИАГНОСТИКА" "  $line"
  done < <(ps -u "$(id -u)" -o pid=,comm=,args= 2>/dev/null | awk 'tolower($0) ~ /desktopeditors|r7-office|r7rtd/ { print }')

  if command -v ss >/dev/null 2>&1; then
    log "ДИАГНОСТИКА" "TCP-соединения и слушающие порты RTD 1234/50251/8765/8766:"
    while IFS= read -r line; do
      [[ -n "$line" ]] && log "ДИАГНОСТИКА" "  $line"
    done < <(ss -tanp 2>/dev/null | awk 'NR == 1 || /:1234|:50251|:8765|:8766/')
  fi

  log "ДИАГНОСТИКА" "Найденные пользовательские файлы R7RTD_settings.json:"
  local found_settings=0
  while IFS= read -r settings_file; do
    [[ -z "$settings_file" ]] && continue
    found_settings=1
    log "ДИАГНОСТИКА" "  $settings_file"
    while IFS= read -r line; do
      log "ДИАГНОСТИКА" "    $line"
    done < "$settings_file"
  done < <(find "$HOME/.R7" "$HOME/.config" "$HOME/.local/share" -maxdepth 8 -type f -iname 'R7RTD_settings.json' -print 2>/dev/null | sort -u)
  if [[ $found_settings -eq 0 ]]; then
    log "ДИАГНОСТИКА" "  Файлы не найдены."
  fi

  log "ДИАГНОСТИКА" "Файлы настроек, фактически прочитанные модулем Р7:"
  local found_loaded_settings=0
  while IFS= read -r loaded_settings_file; do
    [[ -z "$loaded_settings_file" ]] && continue
    found_loaded_settings=1
    log "ДИАГНОСТИКА" "  $loaded_settings_file"
  done < <(loaded_r7_settings_files)
  if [[ $found_loaded_settings -eq 0 ]]; then
    log "ДИАГНОСТИКА" "  Путь не найден в журнале запуска редактора."
  fi

  local crash_marker
  crash_marker="$(r7_proxy_crash_marker)"
  log "ДИАГНОСТИКА" "Команд addVariables, принятых локальным прокси Р7: $(local_add_variables_count)"
  if [[ -n "$crash_marker" ]]; then
    log "ДИАГНОСТИКА" "Обнаружен признак аварии R7RTDServer: $crash_marker"
  fi

  log "ДИАГНОСТИКА" "Файлы установленного Р7, в имени которых есть RTD:"
  local found_rtd_files=0
  while IFS= read -r rtd_file; do
    [[ -z "$rtd_file" ]] && continue
    found_rtd_files=1
    log "ДИАГНОСТИКА" "  $rtd_file"
  done < <(find /opt/r7-office /usr/lib/r7-office /usr/share/r7-office -maxdepth 8 -type f -iname '*rtd*' -print 2>/dev/null | sort -u)
  if [[ $found_rtd_files -eq 0 ]]; then
    log "ДИАГНОСТИКА" "  Файлы RTD в стандартных каталогах установки не найдены."
  fi

  log_file_tail "Последние строки лога Node-сервиса" "$SERVICE_OUT_LOG"
  log_file_tail "Лог ошибок Node-сервиса" "$SERVICE_ERR_LOG"
  log_file_tail "Вывод запуска редактора" "$EDITOR_OUT_LOG"
  log_file_tail "Ошибки запуска редактора" "$EDITOR_ERR_LOG"
  log "ДИАГНОСТИКА" "Полный основной лог: $MAIN_LOG"
}

title "Р7 RTD WebSocket: тест для Linux x86_64"
log "ИНФО" "Файл подробного лога: $MAIN_LOG"
log "ИНФО" "Лог вывода сервиса: $SERVICE_OUT_LOG"
log "ИНФО" "Лог ошибок сервиса: $SERVICE_ERR_LOG"
log "ИНФО" "Лог вывода редактора: $EDITOR_OUT_LOG"
log "ИНФО" "Лог ошибок редактора: $EDITOR_ERR_LOG"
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
CONFIG_TARGETS="$(printf '%s\n' "$CONFIG_OUTPUT" | awk -F= '/^R7_RTD_TARGET=/{print $2}' | sort -u)"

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
  log "ИНФО" "Node-сервис исправен. Открывается тестовая таблица для проверки подключения Р7."
  if ! launch_r7; then
    write_r7_diagnostics
    exit 1
  fi

  log "ИНФО" "Через 5 секунд повторно проверяются файлы настроек, созданные самим Р7."
  sleep 5
  POST_CONFIG_OUTPUT="$($NODE "$SERVICE_ROOT/scripts/configure-r7-rtd-linux.js" 2>&1)"
  POST_CONFIG_STATUS=$?
  while IFS= read -r line; do
    [[ -n "$line" ]] && log "ИНФО" "$line"
  done <<< "$POST_CONFIG_OUTPUT"
  if [[ $POST_CONFIG_STATUS -ne 0 ]]; then
    log "ОШИБКА" "Не удалось повторно проверить настройки RTD после запуска Р7."
    write_r7_diagnostics
    exit 1
  fi

  POST_CONFIG_TARGETS="$(printf '%s\n' "$POST_CONFIG_OUTPUT" | awk -F= '/^R7_RTD_TARGET=/{print $2}' | sort -u)"
  NEW_CONFIG_TARGETS="$(comm -13 <(printf '%s\n' "$CONFIG_TARGETS") <(printf '%s\n' "$POST_CONFIG_TARGETS"))"
  if [[ -n "$NEW_CONFIG_TARGETS" ]]; then
    log "ИНФО" "Р7 создал дополнительные файлы настроек: $(printf '%s' "$NEW_CONFIG_TARGETS" | tr '\n' ' ')"
    stop_test_r7_for_reconfiguration
    if ! launch_r7; then
      write_r7_diagnostics
      exit 1
    fi
  fi

  "$NODE" "$SERVICE_ROOT/scripts/wait-for-r7-client.js" "$HOST" "$PORT" "$CLIENT_WAIT_SECONDS" 2>&1 | tee -a "$MAIN_LOG"
  CLIENT_STATUS=${PIPESTATUS[0]}

  if [[ $CLIENT_STATUS -ne 0 ]]; then
    CRASH_MARKER="$(r7_proxy_crash_marker)"
    if [[ -n "$CRASH_MARKER" ]]; then
      log "ОШИБКА" "Нативный R7RTDServer аварийно завершился во время регистрации формул."
      log "ОШИБКА" "Перед аварией локальный прокси принял команд addVariables: $(local_add_variables_count)."
      log "ОШИБКА" "Сообщение модуля: $CRASH_MARKER"
      log "ОШИБКА" "Используйте тестовую книгу с ограниченным стартовым диапазоном и расширяйте его постепенно."
    elif [[ $CLIENT_STATUS -eq 20 ]]; then
      log "ОШИБКА" "Node-сервис работает, но редактор Р7 не подключился к нему по WebSocket."
      if ps -u "$(id -u)" -o comm=,args= 2>/dev/null | grep -qi 'R7RTDServer'; then
        log "ОШИБКА" "Процесс R7RTDServer запущен, поэтому нативный модуль найден."
        log "ОШИБКА" "Проверьте ниже, какой R7RTD_settings.json модуль фактически прочитал и какие параметры указаны в командной строке R7RTDServer."
      else
        log "ОШИБКА" "Процесс R7RTDServer не найден. Возможны неподдерживаемая сборка Р7 или ошибка запуска нативного модуля."
      fi
    elif [[ $CLIENT_STATUS -eq 21 ]]; then
      log "ОШИБКА" "Редактор открыл WebSocket, но не зарегистрировал формулы командой addVariables."
      log "ОШИБКА" "Проверьте поддержку функции RTD/ДРВ и пересчёт формул в этой сборке Р7."
    else
      log "ОШИБКА" "Не удалось проверить RTD-подключение редактора. Код проверки: $CLIENT_STATUS"
    fi

    write_r7_diagnostics
    if [[ "${R7_RTD_AUTO_STOP:-0}" != "1" ]]; then
      printf '\n'
      read -r -p "Нажмите ENTER, чтобы остановить тестовый сервис и закрыть это сообщение. " _
    fi
    exit "$CLIENT_STATUS"
  fi
fi

printf '\n'
if [[ "${R7_RTD_NO_EDITOR:-0}" == "1" ]]; then
  log "ГОТОВО" "Автономная проверка Node-сервиса выполнена. Подключение редактора в этом режиме не проверялось."
else
  log "ГОТОВО" "Р7 подключился к RTD-сервису и зарегистрировал тестовые формулы. Первые значения могут появляться примерно 2 минуты."
fi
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
