# Тестовый сервис Р7 RTD

Автономный Node.js-сервис для проверки функции RTD/ДРВ в табличном редакторе Р7-Офис. Случайные числовые значения обновляются каждые 2 секунды, период настраивается в `config.rtd.json`.

## UML-диаграммы

- [Windows: последовательность взаимодействия](docs/uml/r7-rtd-windows-sequence.svg), [исходник PlantUML](docs/uml/r7-rtd-windows-sequence.puml).
- [Linux: последовательность взаимодействия](docs/uml/r7-rtd-linux-sequence.svg), [исходник PlantUML](docs/uml/r7-rtd-linux-sequence.puml).
- [Пояснения и таблица различий](docs/uml/README.md).

## Фактическая схема Linux

В Linux используются два разных канала:

1. JS редактора подключается к локальному WebSocket-прокси Р7 на `ws://127.0.0.1:8766`.
2. Нативный процесс `R7RTDServer` подключается к внешнему сервису на `127.0.0.1:8765` по gRPC поверх HTTP/2 без TLS, то есть h2c.

Внешний gRPC-контракт извлечён из Linux-модуля Р7 и сохранён в [`src/events.proto`](src/events.proto). Используется двунаправленный поток:

```proto
service EventService {
  rpc UniExchange(stream Request) returns (stream Response);
}
```

Путь gRPC-метода: `/EventService/UniExchange`.

- `VariableControlRequest` с `cmd = 1` регистрирует переменную.
- `VariableControlRequest` с `cmd = 2` удаляет переменную.
- `VariableControlResponse` подтверждает операцию.
- `EventResponse` передаёт новое значение по 64-битному `hash_summ`.
- `GetStateMessage` проверяет состояние потока.
- `GetNewValuesMessage` запрашивает немедленную отправку текущих значений.

JSON-команды `addVariables`, `removeVariables` и `getNewValues` используются между JS редактора и локальным прокси Р7. Они не являются внешним Linux-протоколом на порту `8765`.

## Готовые пакеты

- Windows x64 запускается файлом `RUN_R7_RTD_TEST.cmd`.
- Linux x86_64 запускается файлом `RUN_R7_RTD_TEST.sh`.

Linux ZIP содержит исполняемый Node.js и библиотеку `ws`. На тестовом компьютере не требуются интернет, `npm install`, `sudo` или права администратора. Исходный код, `events.proto`, сценарии сборки и русское руководство разработчика входят в архив.

Установленная Linux-сборка Р7 должна содержать нативный модуль RTD/ДРВ. Пакет не добавляет отсутствующий модуль в редактор.

## Запуск из исходного проекта

```powershell
npm install
npm start
```

Настройки по умолчанию:

```json
{
  "host": "127.0.0.1",
  "port": 8765,
  "updateMs": 2000,
  "maxVariables": 100000,
  "logLevel": "debug"
}
```

Публичный порт одновременно принимает:

- gRPC h2c от Linux-модуля Р7;
- HTTP `/health` и `/status` для лаунчера;
- тестовый HTTP/1.1 WebSocket для `probe.js` и совместимости ранних стендов.

## Настройка Р7 в Linux

Лаунчер создаёт или обновляет пользовательские варианты `R7RTD_settings.json`, включая подтверждённый путь `~/.R7/editor/R7RTD_settings.json`:

```json
{
  "RTDserverHost": "127.0.0.1",
  "RTDserverPort": 8765,
  "ReadTime_ms": 2000,
  "listenHost": "127.0.0.1",
  "listenPort": 8766,
  "logLevel": "info",
  "useJSONtoRTD": true
}
```

Несмотря на имя `useJSONtoRTD`, подтверждённый внешний канал сборки Р7 `2026.3.1-3086` использует gRPC h2c. JSON остаётся на локальном WebSocket-участке между редактором и прокси.

## Формулы и тестовая сетка

В русской локали функция может отображаться как `ДРВ`, а в XLSX хранится инвариантное имя `RTD`:

```text
=ДРВ("r7.test.random";;$A3;B$2)
=RTD("r7.test.random";;$A3;B$2)
```

`r7.test.random` становится `progID`. Значения из `$A3` и `B$2` передаются как повторяемые строки `data`. Каждая ячейка имеет отдельный 64-битный `hash_summ`, поэтому ответы разных формул не смешиваются.

Книга содержит 1000 строк и 100 параметров, но при открытии активны 500 формул в диапазоне `B3:K52`. Ограничение стартового блока связано с зафиксированным падением нативного `R7RTDServer` примерно на 2247 формулах в сборке `2026.3.1-3086`. После успешного теста диапазон следует расширять небольшими блоками.

## Проверки

Проверка внешнего gRPC-контракта при уже запущенном сервисе:

```powershell
npm run test-grpc
```

Проверка тестового WebSocket:

```powershell
npm run probe
```

Состояние интеграции:

```text
http://127.0.0.1:8765/status
```

Для успешного Linux-подключения должны увеличиваться `grpcConnectionsTotal`, `grpcAddedVariablesTotal`, `grpcTrackedVariables` и `grpcValuesSentTotal`.

## Сборка Linux-пакета

Документы и изображения:

```powershell
python scripts/build-linux-docs.py --delivery delivery --images D:\codex\tmp\r7-rtd-linux-doc-images
```

ZIP с официальным Node.js Linux x64:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-linux-package.ps1 `
  -NodeArchivePath D:\codex\tmp\node-v24.14.0-linux-x64.tar.xz `
  -PythonPath python `
  -VersionDate 2026-09-01-r4
```

Пользовательская инструкция, техническая документация, исходный код и контрольные суммы помещаются внутрь итогового архива автоматически.
