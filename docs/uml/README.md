# UML-диаграммы Р7 RTD

В каталоге находятся две UML-диаграммы последовательности:

- `r7-rtd-windows-sequence.puml` и отрисованные `SVG`/`PNG`;
- `r7-rtd-linux-sequence.puml` и отрисованные `SVG`/`PNG`.

## Ключевые различия

| Платформа | Локальный канал JS | Внешний канал нативного RTD | Порты тестового пакета |
|---|---|---|---|
| Windows, обычный режим | WebSocket JSON к `R7RTDServer.exe` | WebSocket/WSS JSON к Node.js | прокси `1234`, Node.js `8765` |
| Windows, direct-режим | WebSocket JSON напрямую к Node.js | отдельный прокси не участвует в данных | Node.js `8765` |
| Linux | WebSocket JSON к нативному `R7RTDServer` | gRPC h2c, Protocol Buffers, двунаправленный поток | прокси `8766`, Node.js `8765` |

## Общие элементы

- `execRtd()` вызывает `AscDesktopEditor.execCommand("R7ModuleLoader", "R7RTD", ...)` и получает JSON-строку с результатом нативного модуля.
- `listenHost` и `listenPort` задают адрес, к которому подключается JS-часть редактора.
- `RTDserverHost` и `RTDserverPort` задают внешний RTD-сервис для нативного процесса.
- `ReadTime_ms = 2000` задаёт интервал опроса редактором.
- `updateMs = 2000` задаёт интервал генерации тестовых значений Node.js-сервисом.
- `r7.test.random` в формуле является логическим идентификатором `url`, а не сетевым адресом.

## Подтверждённый Linux gRPC-контракт

- транспорт: HTTP/2 без TLS, то есть h2c;
- адрес: `127.0.0.1:8765`;
- RPC: `/EventService/UniExchange`;
- режим: двунаправленный поток;
- формат: Protocol Buffers из `src/events.proto`;
- добавление переменной: `VariableControlRequest`, `cmd = 1`;
- удаление переменной: `VariableControlRequest`, `cmd = 2`;
- новое значение: `EventResponse`.

Файлы `.puml` можно повторно отрисовать PlantUML. SVG предназначен для документации и масштабирования, PNG удобен для отправки и вставки в документы.
